import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { ReactNode } from "react";

import { Sidebar } from "@/components/layout/sidebar";
import { filterDashboardMenu } from "@/components/layout/dashboard-menu";
import { auth } from "@/lib/auth";
import { getDashboardCurrentUser } from "@/modules/dashboard/queries";

export async function getVisibleDashboardMenu() {
  await connection();

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/");
  }

  const currentUser = await getDashboardCurrentUser(session.user.id);

  if (!currentUser || !currentUser.active) {
    redirect("/");
  }

  if (currentUser.role !== "ADMIN" && currentUser.accesses.length === 0) {
    redirect("/");
  }

  return {
    session,
    currentUser,
    menu: filterDashboardMenu(currentUser),
  };
}

export async function DashboardShell({ children }: { children: ReactNode }) {
  const { menu } = await getVisibleDashboardMenu();

  return (
    <div className="min-h-screen bg-slate-100 text-zinc-900">
      <Sidebar menu={menu} />
      <div className="lg:pl-64">
        <div className="px-4 py-4 pt-14 lg:px-5 lg:py-5 lg:pt-5">
          {children}
        </div>
      </div>
    </div>
  );
}
