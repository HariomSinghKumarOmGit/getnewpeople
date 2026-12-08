export async function exchangeGoogleOAuthCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google OAuth exchange failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  return (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    scope?: string;
  };
}

export async function refreshGoogleAccessToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: params.refreshToken,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      grant_type: "refresh_token",
    }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Google token refresh failed (${res.status})`);
  }
  return (await res.json()) as { access_token: string; expires_in: number };
}

export async function fetchGoogleUserEmail(accessToken: string): Promise<string | null> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { email?: string };
  return data.email || null;
}

export async function fetchGoogleFreeBusy(params: {
  accessToken: string;
  calendarId: string;
  timeMin: string;
  timeMax: string;
  timeZone: string;
}): Promise<Array<{ start: string; end: string }>> {
  const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      timeMin: params.timeMin,
      timeMax: params.timeMax,
      timeZone: params.timeZone,
      items: [{ id: params.calendarId || "primary" }],
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Google Calendar freeBusy failed (${res.status})`);
  }
  const data = (await res.json()) as {
    calendars?: Record<string, { busy?: Array<{ start: string; end: string }> }>;
  };
  return data.calendars?.[params.calendarId || "primary"]?.busy || [];
}

export async function createGoogleCalendarEvent(params: {
  accessToken: string;
  calendarId: string;
  summary: string;
  description: string;
  startTime: string;
  endTime: string;
  timeZone: string;
  attendeeEmail?: string | null;
}): Promise<{ id: string; htmlLink: string | null }> {
  const attendees = params.attendeeEmail ? [{ email: params.attendeeEmail }] : [];
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      params.calendarId || "primary"
    )}/events?sendUpdates=all`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: params.summary,
        description: params.description,
        start: { dateTime: params.startTime, timeZone: params.timeZone },
        end: { dateTime: params.endTime, timeZone: params.timeZone },
        attendees,
      }),
      signal: AbortSignal.timeout(12000),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Calendar event create failed (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as { id: string; htmlLink?: string };
  return { id: data.id, htmlLink: data.htmlLink || null };
}

export async function deleteGoogleCalendarEvent(params: {
  accessToken: string;
  calendarId: string;
  eventId: string;
}): Promise<void> {
  await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(
      params.calendarId || "primary"
    )}/events/${encodeURIComponent(params.eventId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${params.accessToken}` },
      signal: AbortSignal.timeout(10000),
    }
  );
}
