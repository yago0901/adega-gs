import { Suspense } from "react";

import { getVisibleDashboardMenu } from "@/components/layout/dashboard-shell";
import {
  getDashboardSummary,
  listDashboardLowStock,
  listDashboardPendingDeliveries,
  listDashboardTodaySales,
} from "@/modules/dashboard/queries";
import { DashboardClient } from "../dashboard-client";
import SignOutButton from "../sign-out-button";

export const metadata = {
  title: "Dashboard | Adega GS",
};

async function DashboardContent() {
  const { session, currentUser, menu } = await getVisibleDashboardMenu();

  const isAdmin = currentUser.role === "ADMIN";
  const modules = currentUser.accesses.map((access) => access.module);

  const [summary, initialLowStock, initialDeliveries, initialSales] =
    await Promise.all([
      getDashboardSummary(),
      listDashboardLowStock({ page: 1, pageSize: 8 }),
      listDashboardPendingDeliveries({ page: 1, pageSize: 8 }),
      listDashboardTodaySales({ page: 1, pageSize: 8 }),
    ]);

  return (
    <DashboardClient
      userName={session.user.name}
      isAdmin={isAdmin}
      modules={modules}
      summary={summary}
      initialLowStock={initialLowStock}
      initialDeliveries={initialDeliveries}
      initialSales={initialSales}
      menu={menu}
      signOutSlot={<SignOutButton />}
    />
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-zinc-500">Carregando painel...</div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
