import type { AppointmentRecord, CalendarSettings } from "@/types/agencyos";

export interface AvailableSlot {
  startIso: string;
  endIso: string;
  labelAgencyTz: string;
  labelProspectTz: string;
}

function parseHmToMinutes(hm: string): number {
  const [h, m] = hm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function formatInTz(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return new Date(iso).toUTCString();
  }
}

function getTzParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    weekdayShort: map.weekday,
    hour: Number(map.hour),
    minute: Number(map.minute),
  };
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function computeAvailableSlots(
  settings: CalendarSettings,
  existingAppointments: AppointmentRecord[],
  options?: {
    daysAhead?: number;
    prospectTimezone?: string;
    now?: Date;
    busyRanges?: Array<{ start: string; end: string }>;
  }
): AvailableSlot[] {
  const now = options?.now ?? new Date();
  const daysAhead = options?.daysAhead ?? 5;
  const prospectTz = options?.prospectTimezone || settings.timezone;
  const duration = Math.max(15, settings.meetingDurationMinutes);
  const buffer = Math.max(0, settings.bufferMinutes);
  const stepMs = (duration + buffer) * 60_000;
  const minNoticeMs = Math.max(0, settings.minNoticeHours) * 3_600_000;

  const activeAppointments = existingAppointments.filter(
    (a) => a.status === "confirmed" || a.status === "awaiting_confirmation"
  );

  // Count bookings per agency-timezone day
  const bookingsPerDay = new Map<string, number>();
  for (const appt of activeAppointments) {
    const key = getTzParts(new Date(appt.startTime), settings.timezone).dateKey;
    bookingsPerDay.set(key, (bookingsPerDay.get(key) || 0) + 1);
  }

  const startMins = parseHmToMinutes(settings.workingHoursStart);
  const endMins = parseHmToMinutes(settings.workingHoursEnd);

  const slots: AvailableSlot[] = [];

  // Scan next N days in 15-minute increments or slot steps anchored to UTC midnight
  for (let dayOffset = 0; dayOffset <= daysAhead; dayOffset++) {
    const probeDate = new Date(now.getTime() + dayOffset * 86_400_000);
    const dayParts = getTzParts(probeDate, settings.timezone);
    const weekdayNum = WEEKDAY_MAP[dayParts.weekdayShort] ?? 1;

    if (!settings.workingDays.includes(weekdayNum)) continue;
    if ((bookingsPerDay.get(dayParts.dateKey) || 0) >= settings.maxBookingsPerDay) {
      continue;
    }

    // Approximate local start of day in UTC using current TZ offset at probeDate
    const utcStr = probeDate.toLocaleString("en-US", { timeZone: "UTC" });
    const tzStr = probeDate.toLocaleString("en-US", { timeZone: settings.timezone });
    const tzOffsetMs = new Date(tzStr).getTime() - new Date(utcStr).getTime();

    const localMidnightUtc =
      Date.UTC(
        Number(dayParts.dateKey.slice(0, 4)),
        Number(dayParts.dateKey.slice(5, 7)) - 1,
        Number(dayParts.dateKey.slice(8, 10)),
        0,
        0,
        0
      ) - tzOffsetMs;

    for (
      let mins = startMins;
      mins + duration <= endMins;
      mins += Math.max(15, Math.round(stepMs / 60_000))
    ) {
      const slotStartMs = localMidnightUtc + mins * 60_000;
      const slotEndMs = slotStartMs + duration * 60_000;

      if (slotStartMs < now.getTime() + minNoticeMs) continue;

      // Check break windows
      const overlapsBreak = settings.breakWindows.some((b) => {
        const bStart = parseHmToMinutes(b.start);
        const bEnd = parseHmToMinutes(b.end);
        return mins < bEnd && mins + duration > bStart;
      });
      if (overlapsBreak) continue;

      // Check existing appointments (with buffer)
      const overlapsAppt = activeAppointments.some((appt) => {
        const aStart = new Date(appt.startTime).getTime() - buffer * 60_000;
        const aEnd = new Date(appt.endTime).getTime() + buffer * 60_000;
        return slotStartMs < aEnd && slotEndMs > aStart;
      });
      if (overlapsAppt) continue;

      // Check Google FreeBusy ranges if synced
      const overlapsExternal = (options?.busyRanges || []).some((b) => {
        const bStart = new Date(b.start).getTime();
        const bEnd = new Date(b.end).getTime();
        return slotStartMs < bEnd && slotEndMs > bStart;
      });
      if (overlapsExternal) continue;

      const startIso = new Date(slotStartMs).toISOString();
      const endIso = new Date(slotEndMs).toISOString();

      slots.push({
        startIso,
        endIso,
        labelAgencyTz: formatInTz(startIso, settings.timezone),
        labelProspectTz: formatInTz(startIso, prospectTz),
      });
    }
  }

  return slots.slice(0, 24);
}

export function buildGoogleOAuthUrl(clientId: string, redirectUri: string, state: string): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set(
    "scope",
    [
      "https://www.googleapis.com/auth/calendar",
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/userinfo.email",
    ].join(" ")
  );
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", state);
  return url.toString();
}

export function generateIcsInvite(appt: {
  id: string;
  summary: string;
  description: string;
  startTime: string;
  endTime: string;
  organizerEmail: string;
  attendeeEmail?: string | null;
}): string {
  const fmt = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AgencyOS//Sales Scheduler//EN",
    "METHOD:REQUEST",
    "BEGIN:VEVENT",
    `UID:${appt.id}@agencyos.local`,
    `DTSTAMP:${fmt(new Date().toISOString())}`,
    `DTSTART:${fmt(appt.startTime)}`,
    `DTEND:${fmt(appt.endTime)}`,
    `SUMMARY:${appt.summary.replace(/\r?\n/g, " ")}`,
    `DESCRIPTION:${appt.description.replace(/\r?\n/g, "\\n")}`,
    `ORGANIZER:mailto:${appt.organizerEmail}`,
  ];
  if (appt.attendeeEmail) {
    lines.push(`ATTENDEE;RSVP=TRUE:mailto:${appt.attendeeEmail}`);
  }
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n");
}
