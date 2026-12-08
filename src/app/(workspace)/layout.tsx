import React, { Suspense } from "react";
import { AuthenticatedShell } from "@/components/shell/AuthenticatedShell";
import { WorkspaceSkeleton } from "@/components/ui/primitives";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<WorkspaceSkeleton />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}
