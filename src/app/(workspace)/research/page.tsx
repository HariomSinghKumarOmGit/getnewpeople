import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { checkOllamaHealth } from "@/lib/ai/provider";
import { ResearchClient } from "@/components/research/ResearchClient";

export default async function ResearchPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  const leads = repo.listLeads();
  const ollama = await checkOllamaHealth(
    repo.getDecryptedProviderConfig("ollama").OLLAMA_BASE_URL
  );

  return (
    <ResearchClient
      initialLeads={leads}
      ollamaReachable={ollama.reachable}
      ollamaModels={ollama.models}
    />
  );
}
