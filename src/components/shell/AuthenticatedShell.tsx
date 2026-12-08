import React from "react";
import { requirePageSession } from "@/lib/auth/session";
import { getRepo } from "@/lib/db/repository";
import { AppShell } from "@/components/shell/AppShell";

export async function AuthenticatedShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requirePageSession();
  const repo = getRepo(user.organizationId);
  const org = repo.getOrganization();
  const demoCount = repo.listLeads().filter((l) => l.isDemo).length;

  return (
    <AppShell
      user={user}
      orgName={org.name}
      primaryMarket={org.primaryMarket}
      demoCount={demoCount}
    >
      {children}
    </AppShell>
  );
}
