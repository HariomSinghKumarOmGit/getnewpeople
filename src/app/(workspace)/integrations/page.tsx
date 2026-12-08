import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { checkOllamaHealth } from "@/lib/ai/provider";
import { IntegrationsClient } from "@/components/integrations/IntegrationsClient";

export default async function IntegrationsPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  const ollama = await checkOllamaHealth(
    repo.getDecryptedProviderConfig("ollama").OLLAMA_BASE_URL
  );
  return (
    <IntegrationsClient
      initialIntegrations={repo.listIntegrations()}
      initialOllama={ollama}
    />
  );
}
