import { Suspense, type ReactNode } from "react";

import { DashboardShell } from "@/components/layout/dashboard-shell";

function ShellFallback() {
  return (
    <div className="min-h-screen bg-slate-100 p-8 text-sm text-zinc-500">
      Carregando...
    </div>
  );
}

export default function DashboardAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <DashboardShell>{children}</DashboardShell>
    </Suspense>
  );
}
