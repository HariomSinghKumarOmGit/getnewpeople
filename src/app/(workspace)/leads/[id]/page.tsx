import React from "react";
import { notFound } from "next/navigation";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { LeadDetailClient } from "@/components/leads/LeadDetailClient";

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageSession();
  const { id } = await params;
  const repo = getRepo(user.organizationId);
  const detail = repo.getLeadDetail(id);
  if (!detail) notFound();

  return <LeadDetailClient initialDetail={detail} />;
}
