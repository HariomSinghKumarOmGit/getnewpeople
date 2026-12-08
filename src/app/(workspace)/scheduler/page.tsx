import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { computeAvailableSlots } from "@/lib/services/calendar";
import { SchedulerClient } from "@/components/scheduler/SchedulerClient";

export default async function SchedulerPage({
  searchParams,
}: {
  searchParams: Promise<{ leadId?: string }>;
}) {
  const user = await requirePageSession();
  const { leadId } = await searchParams;
  const repo = getRepo(user.organizationId);
  const settings = repo.getCalendarSettings();
  const appointments = repo.listAppointments();
  const leads = repo.listLeads();
  const selectedLead = leads.find((l) => l.id === leadId);
  const slots = computeAvailableSlots(settings, appointments, {
    daysAhead: 6,
    prospectTimezone: selectedLead?.timezone || settings.timezone,
  });

  return (
    <SchedulerClient
      initialAppointments={appointments}
      initialSlots={slots}
      leads={leads}
      dailyTargets={repo.getOrganization().dailyTargets}
      defaultLeadId={leadId}
      serverNowIso={new Date().toISOString()}
    />
  );
}
