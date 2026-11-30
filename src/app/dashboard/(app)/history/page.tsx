import { Suspense } from "react";
import { connection } from "next/server";
import { requireModuleAccess } from "@/lib/permissions";
import {
  listHistoryCashRegisters,
  listHistoryCredits,
  listHistorySales,
} from "@/modules/history/list";
import { HistoryClient } from "./history-client";

export default function HistoryPage() {
  return (
    <Suspense fallback={<div className="p-8">Carregando histórico...</div>}>
      <HistoryContent />
    </Suspense>
  );
}

async function HistoryContent() {
  await connection();
  await requireModuleAccess("HISTORY");

  const [sales, credits, cashRegisters] = await Promise.all([
    listHistorySales({ page: 1, pageSize: 20 }),
    listHistoryCredits({ page: 1, pageSize: 20 }),
    listHistoryCashRegisters({ page: 1, pageSize: 20 }),
  ]);

  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Histórico</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Vendas, créditos e sessões de caixa com filtros e paginação.
        </p>
      </div>

      <HistoryClient
        initialSales={sales}
        initialCredits={credits}
        initialCashRegisters={cashRegisters}
      />
    </main>
  );
}
