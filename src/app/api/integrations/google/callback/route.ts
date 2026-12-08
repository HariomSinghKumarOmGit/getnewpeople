import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import {
  exchangeGoogleOAuthCode,
  fetchGoogleUserEmail,
} from "@/lib/services/google-calendar-api";

export async function GET(req: Request) {
  const user = await requireApiSession();
  if (!user) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const error = searchParams.get("error");

  if (error || !code) {
    return NextResponse.redirect(
      new URL(`/integrations?google_error=${encodeURIComponent(error || "missing_code")}`, req.url)
    );
  }

  const repo = getRepo(user.organizationId);
  const gConfig = repo.getDecryptedProviderConfig("google_calendar");
  const clientId = gConfig.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  const clientSecret = gConfig.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    gConfig.GOOGLE_REDIRECT_URI ||
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/integrations/google/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(
      new URL("/integrations?google_error=missing_client_credentials", req.url)
    );
  }

  try {
    const tokens = await exchangeGoogleOAuthCode({
      code,
      clientId,
      clientSecret,
      redirectUri,
    });
    const email = await fetchGoogleUserEmail(tokens.access_token);

    repo.updateCalendarSettings(
      {
        provider: "google_calendar",
        status: "connected",
        accountEmail: email,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
      },
      user.id
    );

    repo.saveIntegrationSecret(
      "google_calendar",
      {
        GOOGLE_CLIENT_ID: clientId,
        GOOGLE_CLIENT_SECRET: clientSecret,
        GOOGLE_REDIRECT_URI: redirectUri,
        GOOGLE_ACCOUNT_EMAIL: email || "connected",
      },
      user.id
    );

    return NextResponse.redirect(new URL("/calendar?connected=1", req.url));
  } catch (err) {
    return NextResponse.redirect(
      new URL(
        `/integrations?google_error=${encodeURIComponent(err instanceof Error ? err.message : "oauth_failed")}`,
        req.url
      )
    );
  }
}
