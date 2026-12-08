import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { SettingsClient } from "@/components/settings/SettingsClient";

export default async function SettingsPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  return (
    <SettingsClient
      initialOrg={repo.getOrganization()}
      initialSuppression={repo.listSuppressionList()}
      initialAuditLogs={repo.listAuditLogs(40)}
    />
  );
}
