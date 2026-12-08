import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { AnalyticsClient } from "@/components/analytics/AnalyticsClient";

export default async function AnalyticsPage() {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  return <AnalyticsClient initialData={repo.getAnalyticsSummary(30)} />;
}
