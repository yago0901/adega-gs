import { Suspense } from "react";
import SignOutButton from "@/app/dashboard/sign-out-button";
import { connection } from "next/server";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireModuleAccess } from "@/lib/permissions";
import { getFinanceOverview } from "@/modules/finance/queries";
import { listHistoryCashRegisters } from "@/modules/history/list";
import { CashRegistersSection } from "./cash-registers-section";
import { PaymentFeesModal } from "./payment-fees-modal";

export const metadata = {
  title: "Financeiro | Adega GS",
};

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const paymentLabels: Record<string, string> = {
  CASH: "Dinheiro",
  PIX: "Pix",
  CREDIT_CARD: "Crédito",
  DEBIT_CARD: "Débito",
};

export default function FinancePage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando financeiro...
        </div>
      }
    >
      <FinanceContent />
    </Suspense>
  );
}

async function FinanceContent() {
  await connection();
  await requireModuleAccess("FINANCE");

  const [data, cashRegisters] = await Promise.all([
    getFinanceOverview(),
    listHistoryCashRegisters({ page: 1, pageSize: 10 }),
  ]);

  const cashMovementHint =
    data.cashMovements.source === "OPEN_REGISTER"
      ? (data.cashMovements.openRegisterCount ?? 1) > 1
        ? `${data.cashMovements.openRegisterCount} caixas abertos (sessões atuais)`
        : "Caixa aberto (sessão atual)"
      : "Totais do dia";

  return (
    <main className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Financeiro</h1>

            <p className="mt-1 text-sm text-slate-500">
              Resumo do dia, taxas da maquininha e líquido estimado.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <PaymentFeesModal initialFees={data.paymentFees} />
            <SignOutButton />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Vendas concluídas hoje</p>
            <p className="mt-2 text-2xl font-bold text-emerald-600">
              {currency.format(data.completedSalesTotal)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data.completedSalesCount}{" "}
              {data.completedSalesCount === 1 ? "venda" : "vendas"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Taxas estimadas hoje</p>
            <p className="mt-2 text-2xl font-bold text-amber-700">
              {currency.format(data.feesTotal)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Com base nas % da maquininha
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Líquido após taxas</p>
            <p className="mt-2 text-2xl font-bold text-emerald-700">
              {currency.format(data.netReceivedTotal)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Vendas + fiados recebidos − taxas
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Recebimentos de fiado hoje</p>
            <p className="mt-2 text-2xl font-bold">
              {currency.format(data.fiadoReceiptsTotal)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {data.fiadoReceiptsCount}{" "}
              {data.fiadoReceiptsCount === 1
                ? "recebimento"
                : "recebimentos"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Suprimentos</p>
            <p className="mt-2 text-2xl font-bold">
              {currency.format(data.cashMovements.supplyTotal)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{cashMovementHint}</p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Sangrias</p>
            <p className="mt-2 text-2xl font-bold">
              {currency.format(data.cashMovements.withdrawalTotal)}
            </p>
            <p className="mt-1 text-xs text-slate-500">{cashMovementHint}</p>
          </div>
        </div>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="font-semibold">Recebimentos de hoje por forma</h2>
            <p className="mt-1 text-sm text-slate-500">
              Bruto, taxa estimada e líquido por forma de pagamento.
            </p>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Forma</TableHead>
                <TableHead className="text-right">Vendas</TableHead>
                <TableHead className="text-right">Fiado</TableHead>
                <TableHead className="text-right">Bruto</TableHead>
                <TableHead className="text-right">Taxa %</TableHead>
                <TableHead className="text-right">Taxa R$</TableHead>
                <TableHead className="text-right">Líquido</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.paymentBreakdown.map((row) => (
                <TableRow key={row.method}>
                  <TableCell className="font-medium">
                    {paymentLabels[row.method] ?? row.method}
                  </TableCell>
                  <TableCell className="text-right">
                    {currency.format(row.salesAmount)}
                  </TableCell>
                  <TableCell className="text-right">
                    {currency.format(row.fiadoReceiptAmount)}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {currency.format(row.total)}
                  </TableCell>
                  <TableCell className="text-right text-slate-600">
                    {String(row.feePercent).replace(".", ",")}%
                  </TableCell>
                  <TableCell className="text-right text-amber-700">
                    {currency.format(row.feeAmount)}
                  </TableCell>
                  <TableCell className="text-right font-semibold text-emerald-700">
                    {currency.format(row.netTotal)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>

        <CashRegistersSection initialData={cashRegisters} />
    </main>
  );
}
