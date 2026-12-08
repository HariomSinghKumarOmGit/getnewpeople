import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { AutomationsClient } from "@/components/automations/AutomationsClient";

export default async function AutomationsPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  return (
    <AutomationsClient
      initialWorkflows={repo.listWorkflows()}
      initialJobs={repo.listJobs()}
    />
  );
}
