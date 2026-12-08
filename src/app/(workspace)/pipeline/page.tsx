import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { PipelineClient } from "@/components/pipeline/PipelineClient";

export default async function PipelinePage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  return (
    <PipelineClient
      initialLeads={repo.listLeads()}
      initialProposals={repo.listProposals()}
    />
  );
}
