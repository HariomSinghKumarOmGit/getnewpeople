import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { OverviewClient } from "@/components/dashboard/OverviewClient";

export default async function OverviewPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  const analytics = repo.getAnalyticsSummary(30);
  const leads = repo
    .listLeads()
    .filter((l) => l.consentStatus !== "opted_out" && l.consentStatus !== "dnd_blocked")
    .sort((a, b) => (b.latestScore?.totalScore ?? 0) - (a.latestScore?.totalScore ?? 0));
  const appointments = repo
    .listAppointments()
    .filter((a) => a.status !== "cancelled")
    .sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());

  return (
    <OverviewClient
      analytics={analytics}
      priorityLeads={leads}
      upcomingAppointments={appointments}
    />
  );
}
