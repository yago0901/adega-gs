import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { Sidebar } from "@/components/layout/sidebar";
import { auth } from "@/lib/auth";
import {
  getDashboardCurrentUser,
  getDashboardSummary,
  listDashboardLowStock,
  listDashboardPendingDeliveries,
  listDashboardTodaySales,
} from "@/modules/dashboard/queries";
import { DashboardClient } from "./dashboard-client";
import SignOutButton from "./sign-out-button";

export const metadata = {
  title: "Dashboard | Adega GS",
};

const menu = [
  { label: "Dashboard", href: "/dashboard", icon: "⌂", active: true },
  { label: "Frente de caixa", href: "/dashboard/pos", icon: "▣" },
  { label: "Produtos", href: "/dashboard/products", icon: "▤" },
  { label: "Clientes", href: "/dashboard/clients", icon: "♧" },
  { label: "Estoque", href: "/dashboard/stock", icon: "▦" },
  { label: "Funcionários", href: "/dashboard/employees", icon: "♙" },
  { label: "Fiados", href: "/dashboard/fiados", icon: "▧" },
  { label: "Financeiro", href: "/dashboard/finance", icon: "＄" },
  { label: "Motoboys", href: "/dashboard/motoboys", icon: "🏍️" },
  { label: "Histórico", href: "/dashboard/history", icon: "◷" },
];

async function DashboardContent() {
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

  const moduleByHref: Record<string, string> = {
    "/dashboard/pos": "POS",
    "/dashboard/products": "PRODUCTS",
    "/dashboard/clients": "CUSTOMERS",
    "/dashboard/stock": "STOCK",
    "/dashboard/employees": "EMPLOYEES",
    "/dashboard/fiados": "FIADOS",
    "/dashboard/finance": "FINANCE",
    "/dashboard/motoboys": "MOTOBOYS",
    "/dashboard/history": "HISTORY",
  };

  const visibleMenu = menu.filter((item) => {
    if (currentUser.role === "ADMIN") return true;

    if (item.href === "/dashboard") {
      return currentUser.accesses.length > 1;
    }

    const requiredModule = moduleByHref[item.href];
    return currentUser.accesses.some(
      (access) => access.module === requiredModule,
    );
  });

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
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <Sidebar menu={visibleMenu} />

      <div className="lg:pl-64">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-5 py-4 backdrop-blur md:px-8">
          <div>
            <p className="text-sm text-slate-500">Painel de controle</p>
            <h1 className="text-xl font-bold">Dashboard</h1>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-sm font-semibold">{session.user.name}</p>
              <p className="text-xs text-slate-500">{session.user.email}</p>
            </div>
            <SignOutButton />
          </div>
        </header>

        <main className="p-5 md:p-8">
          <div className="mx-auto max-w-7xl">
            <DashboardClient
              userName={session.user.name}
              isAdmin={isAdmin}
              modules={modules}
              summary={summary}
              initialLowStock={initialLowStock}
              initialDeliveries={initialDeliveries}
              initialSales={initialSales}
              menu={visibleMenu}
            />
          </div>
        </main>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-100 p-8 text-sm text-slate-500">
          Carregando painel...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
