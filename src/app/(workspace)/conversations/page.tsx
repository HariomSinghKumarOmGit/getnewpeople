import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { ConversationsClient } from "@/components/conversations/ConversationsClient";

export default async function ConversationsPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  return (
    <ConversationsClient
      initialMessages={repo.listConversations()}
      leads={repo.listLeads()}
    />
  );
}
