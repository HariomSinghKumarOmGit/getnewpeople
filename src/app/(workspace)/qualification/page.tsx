import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { QualificationClient } from "@/components/qualification/QualificationClient";

export default async function QualificationPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  return (
    <QualificationClient
      initialQualifications={repo.listQualifications()}
      leads={repo.listLeads()}
      agencyName={repo.getOrganization().name}
    />
  );
}
