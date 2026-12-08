import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { LeadsClient } from "@/components/leads/LeadsClient";

export default async function LeadsPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  const leads = repo.listLeads();
  return <LeadsClient initialLeads={leads} />;
}
