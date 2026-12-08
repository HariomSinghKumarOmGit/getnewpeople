import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { OutreachClient } from "@/components/outreach/OutreachClient";

export default async function OutreachPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  return (
    <OutreachClient
      initialCampaigns={repo.listCampaigns()}
      initialMessages={repo.listOutreachMessages()}
      leads={repo.listLeads()}
      suppressionCount={repo.listSuppressionList().length}
    />
  );
}
