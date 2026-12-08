import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import {
  buildGoogleOAuthUrl,
  computeAvailableSlots,
  generateIcsInvite,
} from "@/lib/services/calendar";
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  fetchGoogleFreeBusy,
  refreshGoogleAccessToken,
} from "@/lib/services/google-calendar-api";

const BookSchema = z.object({
  leadId: z.string(),
  qualificationId: z.string().optional().nullable(),
  prospectName: z.string().min(1),
  prospectEmail: z.string().email().optional().nullable().or(z.literal("")),
  prospectPhone: z.string().optional().nullable(),
  meetingType: z.string().default("Discovery Consultation"),
  startTime: z.string(),
  endTime: z.string(),
  prospectTimezone: z.string().default("Asia/Kolkata"),
  prospectAgreed: z.boolean(),
  status: z
    .enum(["confirmed", "awaiting_confirmation"])
    .default("confirmed"),
  notes: z.string().optional().nullable(),
});

const PatchCalendarSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_settings"),
    workingDays: z.array(z.number().int().min(0).max(6)).optional(),
    workingHoursStart: z.string().optional(),
    workingHoursEnd: z.string().optional(),
    meetingDurationMinutes: z.number().int().min(15).max(120).optional(),
    bufferMinutes: z.number().int().min(0).max(60).optional(),
    minNoticeHours: z.number().int().min(0).max(72).optional(),
    maxBookingsPerDay: z.number().int().min(1).max(20).optional(),
    timezone: z.string().optional(),
    breakWindows: z.array(z.object({ start: z.string(), end: z.string() })).optional(),
  }),
  z.object({
    action: z.literal("update_appointment"),
    appointmentId: z.string(),
    status: z.enum([
      "confirmed",
      "awaiting_confirmation",
      "completed",
      "cancelled",
      "no_response",
      "reschedule_requested",
      "no_show",
    ]),
    startTime: z.string().optional(),
    endTime: z.string().optional(),
  }),
]);

async function getValidGoogleToken(repo: ReturnType<typeof getRepo>) {
  const cal = repo.getCalendarSettings();
  if (!cal.accessToken) return null;
  const gConfig = repo.getDecryptedProviderConfig("google_calendar");
  const clientId = gConfig.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  const clientSecret = gConfig.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET;

  if (cal.refreshToken && clientId && clientSecret) {
    try {
      const refreshed = await refreshGoogleAccessToken({
        refreshToken: cal.refreshToken,
        clientId,
        clientSecret,
      });
      repo.updateCalendarSettings({ accessToken: refreshed.access_token });
      return refreshed.access_token;
    } catch {
      return cal.accessToken;
    }
  }
  return cal.accessToken;
}

export async function GET(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const repo = getRepo(user.organizationId);

  const icsApptId = searchParams.get("icsAppointmentId");
  if (icsApptId) {
    const appt = repo.listAppointments().find((a) => a.id === icsApptId);
    if (!appt) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const ics = generateIcsInvite({
      id: appt.id,
      summary: `${appt.meetingType} — ${appt.businessName || appt.prospectName}`,
      description: appt.notes || "AgencyOS Consultation",
      startTime: appt.startTime,
      endTime: appt.endTime,
      organizerEmail: repo.getCalendarSettings().accountEmail || user.email,
      attendeeEmail: appt.prospectEmail,
    });
    return new NextResponse(ics, {
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="consultation-${appt.id.slice(0, 8)}.ics"`,
      },
    });
  }

  const settings = repo.getCalendarSettings();
  const appointments = repo.listAppointments();
  const prospectTz = searchParams.get("prospectTz") || settings.timezone;

  let busyRanges: Array<{ start: string; end: string }> = [];
  const accessToken = await getValidGoogleToken(repo);
  if (accessToken && settings.provider === "google_calendar") {
    try {
      busyRanges = await fetchGoogleFreeBusy({
        accessToken,
        calendarId: settings.calendarId,
        timeMin: new Date().toISOString(),
        timeMax: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        timeZone: settings.timezone,
      });
    } catch {
      busyRanges = [];
    }
  }

  const availableSlots = computeAvailableSlots(settings, appointments, {
    daysAhead: 6,
    prospectTimezone: prospectTz,
    busyRanges,
  });

  const gConfig = repo.getDecryptedProviderConfig("google_calendar");
  const clientId = gConfig.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  const redirectUri =
    gConfig.GOOGLE_REDIRECT_URI ||
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/integrations/google/callback`;

  const oauthUrl = clientId ? buildGoogleOAuthUrl(clientId, redirectUri, user.organizationId) : null;

  return NextResponse.json({
    settings: {
      ...settings,
      accessToken: undefined,
      refreshToken: undefined,
    },
    appointments,
    availableSlots,
    oauthUrl,
  });
}

export async function POST(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = BookSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid appointment payload" }, { status: 400 });
    }

    const repo = getRepo(user.organizationId);
    const d = parsed.data;
    const cal = repo.getCalendarSettings();
    const detail = repo.getLeadDetail(d.leadId);
    if (!detail) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

    let googleEventId: string | null = null;
    let meetingLink: string | null = null;
    const accessToken = d.prospectAgreed ? await getValidGoogleToken(repo) : null;

    if (accessToken && cal.provider === "google_calendar" && d.prospectAgreed) {
      try {
        const gEvent = await createGoogleCalendarEvent({
          accessToken,
          calendarId: cal.calendarId,
          summary: `${d.meetingType} — ${detail.lead.businessName}`,
          description: [
            `Business: ${detail.lead.businessName}`,
            `Prospect: ${d.prospectName}`,
            d.prospectEmail ? `Email: ${d.prospectEmail}` : null,
            d.prospectPhone ? `Phone: ${d.prospectPhone}` : null,
            d.notes ? `Qualification Notes: ${d.notes}` : null,
          ]
            .filter(Boolean)
            .join("\n"),
          startTime: d.startTime,
          endTime: d.endTime,
          timeZone: cal.timezone,
          attendeeEmail: d.prospectEmail || null,
        });
        googleEventId = gEvent.id;
        meetingLink = gEvent.htmlLink;
        repo.incrementIntegrationUsage("google_calendar", 1);
      } catch {
        // Still allow local booking if Google token expired, and surface warning
      }
    }

    const result = repo.bookAppointment({
      leadId: d.leadId,
      qualificationId: d.qualificationId ?? null,
      prospectName: d.prospectName,
      prospectEmail: d.prospectEmail || null,
      prospectPhone: d.prospectPhone || null,
      meetingType: d.meetingType,
      startTime: d.startTime,
      endTime: d.endTime,
      prospectTimezone: d.prospectTimezone,
      prospectAgreed: d.prospectAgreed,
      status: d.status,
      googleEventId,
      meetingLink,
      notes: d.notes ?? null,
      actorUserId: user.id,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ appointment: result.appointment }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to book appointment" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  const user = await requireApiSession();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const body = await req.json();
    const parsed = PatchCalendarSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid calendar update" }, { status: 400 });
    }
    const repo = getRepo(user.organizationId);
    const d = parsed.data;

    if (d.action === "update_settings") {
      const updated = repo.updateCalendarSettings(d, user.id);
      return NextResponse.json({
        settings: { ...updated, accessToken: undefined, refreshToken: undefined },
      });
    }

    if (d.status === "cancelled") {
      const appt = repo.listAppointments().find((a) => a.id === d.appointmentId);
      const token = await getValidGoogleToken(repo);
      if (appt?.googleEventId && token) {
        await deleteGoogleCalendarEvent({
          accessToken: token,
          calendarId: repo.getCalendarSettings().calendarId,
          eventId: appt.googleEventId,
        }).catch(() => undefined);
      }
    }

    repo.updateAppointmentStatus(
      d.appointmentId,
      d.status,
      user.id,
      d.startTime && d.endTime ? { startTime: d.startTime, endTime: d.endTime } : undefined
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Calendar update failed" },
      { status: 500 }
    );
  }
}
