import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { buildGoogleOAuthUrl, computeAvailableSlots } from "@/lib/services/calendar";
import { CalendarClient } from "@/components/calendar/CalendarClient";

export default async function CalendarPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  const settings = repo.getCalendarSettings();
  const slots = computeAvailableSlots(settings, repo.listAppointments(), {
    daysAhead: 6,
    prospectTimezone: "America/New_York",
  });

  const gConfig = repo.getDecryptedProviderConfig("google_calendar");
  const clientId = gConfig.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  const redirectUri =
    gConfig.GOOGLE_REDIRECT_URI ||
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/integrations/google/callback`;
  const oauthUrl = clientId ? buildGoogleOAuthUrl(clientId, redirectUri, user.organizationId) : null;

  return (
    <CalendarClient
      initialSettings={{
        ...settings,
      }}
      initialSlots={slots}
      oauthUrl={oauthUrl}
    />
  );
}
