import Link from "next/link";
import { Suspense } from "react";
import SignOutButton from "@/app/dashboard/sign-out-button";
import { connection } from "next/server";

import { requireModuleAccess } from "@/lib/permissions";
import { listStockMovements } from "@/modules/stock/list";
import { MovementsListClient } from "./movements-list-client";

export const metadata = {
  title: "Movimentações | Adega GS",
};

export default function StockMovementsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando movimentações...
        </div>
      }
    >
      <MovementsContent />
    </Suspense>
  );
}

async function MovementsContent() {
  await connection();
  await requireModuleAccess("STOCK");

  const initial = await listStockMovements({
    page: 1,
    pageSize: 20,
  });

  return (
    <main className="space-y-5">
      <div>
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/dashboard/stock"
            className="text-sm text-emerald-700 hover:underline"
          >
            ← Voltar para estoque
          </Link>
          <SignOutButton />
        </div>

        <h1 className="mt-2 text-2xl font-bold">
          Histórico de movimentações
        </h1>

        <p className="mt-1 text-sm text-slate-500">
          Consulte entradas, saídas, perdas e demais movimentações com busca e
          filtros.
        </p>
      </div>

      <MovementsListClient initial={initial} />
    </main>
  );
}