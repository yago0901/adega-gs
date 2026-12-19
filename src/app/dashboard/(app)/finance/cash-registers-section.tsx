"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { ListPagination } from "@/components/data-table/list-pagination";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PaginatedResult } from "@/lib/list-query";
import type { HistoryCashRegisterItem } from "@/modules/history/list";

import { listFinanceCashRegistersAction } from "./actions";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

const INITIAL_PAGE_SIZE = 10;

export function CashRegistersSection({
  initialData,
}: {
  initialData: PaginatedResult<HistoryCashRegisterItem>;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(INITIAL_PAGE_SIZE);

  const query = useQuery({
    queryKey: ["finance-cash-registers", page, pageSize],
    queryFn: () => listFinanceCashRegistersAction({ page, pageSize }),
    initialData:
      page === 1 && pageSize === INITIAL_PAGE_SIZE ? initialData : undefined,
    placeholderData: keepPreviousData,
  });

  const registers = query.data?.items ?? [];

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-5 py-4">
        <h2 className="font-semibold">Sessões recentes de caixa</h2>
        <p className="mt-1 text-sm text-slate-500">
          Últimas aberturas e fechamentos registrados.
        </p>
      </div>

      {registers.length === 0 ? (
        <div className="p-12 text-center text-sm text-slate-500">
          Nenhuma sessão de caixa registrada ainda.
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Abertura</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Responsável</TableHead>
              <TableHead className="text-right">Troco inicial</TableHead>
              <TableHead className="text-right">Esperado</TableHead>
              <TableHead className="text-right">Contado</TableHead>
              <TableHead className="text-right">Diferença</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {registers.map((register) => (
              <TableRow key={register.id}>
                <TableCell className="text-sm">
                  <p className="font-medium text-slate-900">{register.name}</p>
                  {formatDateTime(register.openedAt)}
                  {register.closedAt ? (
                    <p className="mt-0.5 text-xs text-slate-500">
                      Fechado {formatDateTime(register.closedAt)}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      register.status === "OPEN" ? "default" : "secondary"
                    }
                  >
                    {register.status === "OPEN" ? "Aberto" : "Fechado"}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm">
                  {register.openedBy}
                  {register.closedBy ? (
                    <p className="mt-0.5 text-xs text-slate-500">
                      Fechou: {register.closedBy}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell className="text-right">
                  {currency.format(register.openingAmount)}
                </TableCell>
                <TableCell className="text-right">
                  {register.expectedAmount != null
                    ? currency.format(register.expectedAmount)
                    : "—"}
                </TableCell>
                <TableCell className="text-right">
                  {register.countedAmount != null
                    ? currency.format(register.countedAmount)
                    : "—"}
                </TableCell>
                <TableCell className="text-right">
                  {register.difference != null
                    ? currency.format(register.difference)
                    : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <div className="border-t border-slate-100 px-5">
        <ListPagination
          page={query.data?.page ?? page}
          pageCount={query.data?.pageCount ?? 1}
          total={query.data?.total ?? 0}
          pageSize={query.data?.pageSize ?? pageSize}
          isLoading={query.isFetching}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>
    </section>
  );
}
