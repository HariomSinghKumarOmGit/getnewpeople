import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { DiscoveryClient } from "@/components/discovery/DiscoveryClient";

export default async function DiscoveryPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  const runs = repo.listDiscoveryRuns();
  const gPlaces = repo.getDecryptedProviderConfig("google_places");
  const googlePlacesConfigured = Boolean(
    gPlaces.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_PLACES_API_KEY
  );

  return (
    <DiscoveryClient
      initialRuns={runs}
      googlePlacesConfigured={googlePlacesConfigured}
    />
  );
}
