"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { DateRangeFilter } from "@/components/data-table/date-range-filter";
import { ListPagination } from "@/components/data-table/list-pagination";
import { SortableHeader } from "@/components/data-table/sortable-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { SortDirection } from "@/lib/list-query";
import type {
  HistoryCashRegisterItem,
  HistoryCreditItem,
  HistorySaleItem,
} from "@/modules/history/list";
import type { PaginatedResult } from "@/lib/list-query";
import { getSaleCode } from "@/lib/sale-code";
import { printRegisteredSale } from "@/lib/print-sale";
import {
  getCashRegisterDetailsAction,
  getHistoryMotoboySummaryAction,
  listHistoryCashRegistersAction,
  listHistoryCreditsAction,
  listHistorySalesAction,
} from "./actions";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const paymentLabels: Record<string, string> = {
  CASH: "Dinheiro",
  PIX: "Pix Maquininha",
  PIX_DIRECT: "Pix Direto",
  CREDIT_CARD: "Crédito",
  DEBIT_CARD: "Débito",
  DISCOUNT: "Desconto",
};

type HistoryClientProps = {
  initialSales: PaginatedResult<HistorySaleItem>;
  initialCredits: PaginatedResult<HistoryCreditItem>;
  initialCashRegisters: PaginatedResult<HistoryCashRegisterItem>;
  motoboys: { id: string; name: string }[];
};

const deliveryStatusLabels: Record<string, string> = {
  PENDING: "Aguardando saída",
  OUT_FOR_DELIVERY: "Em rota",
  COMPLETED: "Entregue",
  CANCELLED: "Cancelada",
};

function getSalePayments(sale: HistorySaleItem) {
  return sale.payments.length > 0 ? sale.payments : sale.deliveryPayments;
}

function paymentLabel(sale: HistorySaleItem) {
  const labels = getSalePayments(sale).map(
    (item) => paymentLabels[item.paymentMethod] ?? item.paymentMethod,
  );
  if (sale.accountAmount > 0) labels.push("Fiado");
  return labels.length > 0 ? labels.join(", ") : "Não informado";
}

function paymentDetailsLabel(sale: HistorySaleItem) {
  const labels = getSalePayments(sale).map(
    (item) =>
      `${paymentLabels[item.paymentMethod] ?? item.paymentMethod} (${currency.format(item.amount)})`,
  );
  if (sale.accountAmount > 0) {
    labels.push(`Fiado (${currency.format(sale.accountAmount)})`);
  }
  return labels.length > 0 ? labels.join(", ") : "Não informado";
}

export function HistoryClient({
  initialSales,
  initialCredits,
  initialCashRegisters,
  motoboys,
}: HistoryClientProps) {
  const [tab, setTab] = useState<"SALES" | "CREDITS" | "CASH_REGISTERS">(
    "SALES",
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [payment, setPayment] = useState("ALL");
  const [motoboyId, setMotoboyId] = useState("ALL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [singleDay, setSingleDay] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(20);
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortDir, setSortDir] = useState<SortDirection>("desc");
  const [selectedSale, setSelectedSale] = useState<HistorySaleItem | null>(
    null,
  );
  const [printingSale, setPrintingSale] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [selectedCredit, setSelectedCredit] =
    useState<HistoryCreditItem | null>(null);
  const [selectedCashRegisterId, setSelectedCashRegisterId] = useState<
    string | null
  >(null);

  const debouncedSearch = useDebouncedValue(search, 250);

  const filters = useMemo(
    () => ({
      search: debouncedSearch,
      status,
      payment,
      motoboyId: tab === "SALES" ? motoboyId : "ALL",
      startDate,
      endDate,
      page,
      pageSize,
      sortBy,
      sortDir,
    }),
    [
      debouncedSearch,
      status,
      payment,
      motoboyId,
      tab,
      startDate,
      endDate,
      page,
      pageSize,
      sortBy,
      sortDir,
    ],
  );

  function resetPageAnd(updater: () => void) {
    updater();
    setPage(1);
  }

  function setPageSize(next: number) {
    setPageSizeState(next);
    setPage(1);
  }

  function toggleSort(column: string) {
    if (sortBy === column) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(column);
      setSortDir(column === "createdAt" || column === "openedAt" ? "desc" : "asc");
    }
    setPage(1);
  }

  const salesQuery = useQuery({
    queryKey: ["history-sales", filters],
    queryFn: () => listHistorySalesAction(filters),
    enabled: tab === "SALES",
    initialData:
      tab === "SALES" &&
      page === 1 &&
      !debouncedSearch &&
      status === "ALL" &&
      payment === "ALL" &&
      motoboyId === "ALL" &&
      !startDate &&
      !endDate &&
      sortBy === "createdAt" &&
      sortDir === "desc"
        ? initialSales
        : undefined,
    placeholderData: keepPreviousData,
  });

  const showMotoboySummary =
    tab === "SALES" && (status === "DELIVERY" || motoboyId !== "ALL");

  const motoboySummaryQuery = useQuery({
    queryKey: [
      "history-motoboy-summary",
      {
        search: filters.search,
        status: filters.status,
        payment: filters.payment,
        motoboyId: filters.motoboyId,
        startDate: filters.startDate,
        endDate: filters.endDate,
      },
    ],
    queryFn: () =>
      getHistoryMotoboySummaryAction({
        search: filters.search,
        status: filters.status,
        payment: filters.payment,
        motoboyId: filters.motoboyId,
        startDate: filters.startDate,
        endDate: filters.endDate,
      }),
    enabled: showMotoboySummary,
    placeholderData: keepPreviousData,
  });

  const creditsQuery = useQuery({
    queryKey: ["history-credits", filters],
    queryFn: () => listHistoryCreditsAction(filters),
    enabled: tab === "CREDITS",
    initialData:
      tab === "CREDITS" &&
      page === 1 &&
      !debouncedSearch &&
      status === "ALL" &&
      payment === "ALL" &&
      !startDate &&
      !endDate &&
      sortBy === "createdAt" &&
      sortDir === "desc"
        ? initialCredits
        : undefined,
    placeholderData: keepPreviousData,
  });

  const cashRegistersQuery = useQuery({
    queryKey: ["history-cash-registers", filters],
    queryFn: () => listHistoryCashRegistersAction(filters),
    enabled: tab === "CASH_REGISTERS",
    initialData:
      tab === "CASH_REGISTERS" &&
      page === 1 &&
      !debouncedSearch &&
      !startDate &&
      !endDate &&
      sortBy === "openedAt" &&
      sortDir === "desc"
        ? initialCashRegisters
        : undefined,
    placeholderData: keepPreviousData,
  });

  const cashRegisterDetailsQuery = useQuery({
    queryKey: ["history-cash-register", selectedCashRegisterId],
    queryFn: () => getCashRegisterDetailsAction(selectedCashRegisterId!),
    enabled: Boolean(selectedCashRegisterId),
  });

  const activeResult =
    tab === "SALES"
      ? salesQuery.data
      : tab === "CREDITS"
        ? creditsQuery.data
        : cashRegistersQuery.data;

  const isFetching =
    tab === "SALES"
      ? salesQuery.isFetching
      : tab === "CREDITS"
        ? creditsQuery.isFetching
        : cashRegistersQuery.isFetching;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["SALES", "Vendas"],
            ["CREDITS", "Créditos / Fiados"],
            ["CASH_REGISTERS", "Caixas"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            type="button"
            variant={tab === value ? "default" : "outline"}
            onClick={() => {
              setTab(value);
              setPage(1);
              setSortBy(value === "CASH_REGISTERS" ? "openedAt" : "createdAt");
              setSortDir("desc");
              setStatus("ALL");
              setPayment("ALL");
              setMotoboyId("ALL");
            }}
          >
            {label}
          </Button>
        ))}
      </div>

      <section className="space-y-4 rounded-xl border bg-card p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="min-w-0 flex-1 sm:min-w-[14rem]">
            <Input
              value={search}
              onChange={(event) =>
                resetPageAnd(() => setSearch(event.target.value))
              }
              placeholder={
                tab === "SALES"
                  ? "Buscar por código (#...), cliente ou funcionário..."
                  : "Buscar..."
              }
            />
          </div>

          <DateRangeFilter
            startDate={startDate}
            endDate={endDate}
            singleDay={singleDay}
            onSingleDayChange={(value) =>
              resetPageAnd(() => setSingleDay(value))
            }
            onStartDateChange={(value) =>
              resetPageAnd(() => setStartDate(value))
            }
            onEndDateChange={(value) => resetPageAnd(() => setEndDate(value))}
          />
        </div>

        {tab !== "CASH_REGISTERS" && (
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap">
            <Select
              value={status}
              onValueChange={(value) =>
                resetPageAnd(() => setStatus(value ?? "ALL"))
              }
            >
              <SelectTrigger className="w-full sm:w-[14rem]">
                <SelectValue placeholder="Situação" />
              </SelectTrigger>
              <SelectContent>
                {tab === "SALES" ? (
                  <>
                    <SelectItem value="ALL">Todas as situações</SelectItem>
                    <SelectItem value="COMPLETED">Concluídas</SelectItem>
                    <SelectItem value="CANCELLED">Canceladas</SelectItem>
                    <SelectItem value="PENDING_DELIVERY">
                      Aguardando entrega
                    </SelectItem>
                    <SelectItem value="DELIVERY">Todas as entregas</SelectItem>
                  </>
                ) : (
                  <>
                    <SelectItem value="ALL">Todos os créditos</SelectItem>
                    <SelectItem value="DEBT_RECEIPT">
                      Recebimento de fiado
                    </SelectItem>
                    <SelectItem value="CANCELLATION_CREDIT">
                      Crédito por cancelamento
                    </SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>

            <Select
              value={payment}
              onValueChange={(value) =>
                resetPageAnd(() => setPayment(value ?? "ALL"))
              }
            >
              <SelectTrigger className="w-full sm:w-[14rem]">
                <SelectValue placeholder="Pagamento" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todas as formas</SelectItem>
                <SelectItem value="CASH">Dinheiro</SelectItem>
                <SelectItem value="PIX">Pix Maquininha</SelectItem>
                <SelectItem value="PIX_DIRECT">Pix Direto</SelectItem>
                <SelectItem value="CREDIT_CARD">Crédito</SelectItem>
                <SelectItem value="DEBIT_CARD">Débito</SelectItem>
                <SelectItem value="DISCOUNT">Desconto</SelectItem>
                {tab === "SALES" && (
                  <SelectItem value="FIADO">Fiado</SelectItem>
                )}
              </SelectContent>
            </Select>

            {tab === "SALES" && (
              <Select
                value={motoboyId}
                onValueChange={(value) =>
                  resetPageAnd(() => setMotoboyId(value ?? "ALL"))
                }
              >
                <SelectTrigger className="w-full sm:w-[14rem]">
                  <SelectValue placeholder="Motoboy" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos os motoboys</SelectItem>
                  <SelectItem value="NONE">Entregas sem motoboy</SelectItem>
                  {motoboys.map((motoboy) => (
                    <SelectItem key={motoboy.id} value={motoboy.id}>
                      {motoboy.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )}
      </section>

      {showMotoboySummary && (
        <section className="rounded-xl border bg-card p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Entregas por motoboy</h2>
            <p className="text-xs text-muted-foreground">
              Considera os filtros e o período selecionados. Entregas
              canceladas não entram no total de taxas.
            </p>
          </div>

          {(motoboySummaryQuery.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {motoboySummaryQuery.isFetching
                ? "Carregando resumo..."
                : "Nenhuma entrega no período."}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {(motoboySummaryQuery.data ?? []).map((item) => (
                <div
                  key={item.motoboyId ?? "NONE"}
                  className="rounded-lg border p-4"
                >
                  <p className="font-semibold">{item.motoboyName}</p>
                  <p className="mt-1 text-2xl font-bold">
                    {item.deliveries}{" "}
                    <span className="text-sm font-medium text-muted-foreground">
                      {item.deliveries === 1 ? "entrega" : "entregas"}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {item.completed} entregue(s)
                    {item.deliveries > item.completed
                      ? ` · ${item.deliveries - item.completed} em andamento`
                      : ""}
                    {item.cancelled > 0
                      ? ` · ${item.cancelled} cancelada(s)`
                      : ""}
                  </p>
                  <p className="mt-2 text-sm">
                    Taxas:{" "}
                    <strong>{currency.format(item.feeTotal)}</strong>
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {isFetching && (
        <p className="text-xs text-muted-foreground">Atualizando lista...</p>
      )}

      <section className="overflow-hidden rounded-xl border bg-card">
        {tab === "SALES" && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[7.5rem]">Código</TableHead>
                <TableHead>
                  <SortableHeader
                    label="Data"
                    column="createdAt"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Funcionário"
                    column="employee"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Entrega / Motoboy"
                    column="motoboy"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>Pagamento</TableHead>
                <TableHead>
                  <SortableHeader
                    label="Total"
                    column="total"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Status"
                    column="status"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(salesQuery.data?.items ?? []).map((sale) => (
                <TableRow key={sale.id}>
                  <TableCell className="font-mono text-sm font-semibold tracking-wide">
                    #{getSaleCode(sale.id)}
                  </TableCell>
                  <TableCell>
                    {new Date(sale.createdAt).toLocaleString("pt-BR")}
                  </TableCell>
                  <TableCell>
                    <div>
                      <p>{sale.employee}</p>
                      {sale.customer && (
                        <p className="text-xs text-muted-foreground">
                          {sale.customer.name}
                        </p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {sale.delivery ? (
                      <div>
                        <p className="font-medium">
                          {sale.delivery.motoboyName ?? "Sem motoboy"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {deliveryStatusLabels[sale.delivery.status] ??
                            sale.delivery.status}
                          {" · Taxa "}
                          {currency.format(sale.delivery.fee)}
                        </p>
                      </div>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        Balcão
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{paymentLabel(sale)}</TableCell>
                  <TableCell className="font-semibold">
                    {currency.format(sale.total)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        sale.status === "COMPLETED"
                          ? "default"
                          : sale.status === "CANCELLED"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {sale.status === "COMPLETED"
                        ? "Concluída"
                        : sale.status === "CANCELLED"
                          ? "Cancelada"
                          : "Aguardando entrega"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="link"
                      onClick={() => setSelectedSale(sale)}
                    >
                      Detalhes
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {tab === "CREDITS" && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <SortableHeader
                    label="Data"
                    column="createdAt"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Funcionário"
                    column="employee"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>
                  <SortableHeader
                    label="Valor"
                    column="amount"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(creditsQuery.data?.items ?? []).map((credit) => (
                <TableRow key={credit.id}>
                  <TableCell>
                    {new Date(credit.createdAt).toLocaleString("pt-BR")}
                  </TableCell>
                  <TableCell>
                    <div>
                      <p>{credit.customer.name}</p>
                      <p className="text-xs text-muted-foreground">
                        por {credit.employee}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    {credit.kind === "CANCELLATION_CREDIT"
                      ? "Crédito por cancelamento"
                      : "Recebimento de fiado"}
                  </TableCell>
                  <TableCell className="font-semibold">
                    {currency.format(credit.amount)}
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="link"
                      onClick={() => setSelectedCredit(credit)}
                    >
                      Detalhes
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {tab === "CASH_REGISTERS" && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <SortableHeader
                    label="Abertura"
                    column="openedAt"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>Caixa</TableHead>
                <TableHead>Aberto por</TableHead>
                <TableHead>
                  <SortableHeader
                    label="Abertura R$"
                    column="openingAmount"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Status"
                    column="status"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {(cashRegistersQuery.data?.items ?? []).map((register) => (
                <TableRow key={register.id}>
                  <TableCell>
                    {new Date(register.openedAt).toLocaleString("pt-BR")}
                  </TableCell>
                  <TableCell className="font-medium">{register.name}</TableCell>
                  <TableCell>{register.openedBy}</TableCell>
                  <TableCell>
                    {currency.format(register.openingAmount)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        register.status === "OPEN" ? "secondary" : "default"
                      }
                    >
                      {register.status === "OPEN" ? "Aberto" : "Fechado"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Button
                      type="button"
                      variant="link"
                      onClick={() => setSelectedCashRegisterId(register.id)}
                    >
                      Detalhes
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <div className="border-t px-4">
          <ListPagination
            page={activeResult?.page ?? page}
            pageCount={activeResult?.pageCount ?? 1}
            total={activeResult?.total ?? 0}
            pageSize={activeResult?.pageSize ?? pageSize}
            isLoading={isFetching}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      </section>

      {selectedSale && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => {
            setSelectedSale(null);
            setPrintFeedback(null);
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-background p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-lg font-bold tracking-wide text-primary">
                  #{getSaleCode(selectedSale.id)}
                </p>
                <h2 className="text-xl font-bold">Detalhes da venda</h2>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSelectedSale(null)}
              >
                ×
              </Button>
            </div>
            <div className="mt-4 space-y-2 text-sm">
              <p>
                <strong>Data:</strong>{" "}
                {new Date(selectedSale.createdAt).toLocaleString("pt-BR")}
              </p>
              <p>
                <strong>Funcionário:</strong> {selectedSale.employee}
              </p>
              <p>
                <strong>Status:</strong> {selectedSale.status}
              </p>
              <p>
                <strong>Pagamento:</strong> {paymentDetailsLabel(selectedSale)}
              </p>
              {selectedSale.delivery && (
                <div className="rounded-lg border p-3">
                  <p>
                    <strong>Motoboy:</strong>{" "}
                    {selectedSale.delivery.motoboyName ?? "Sem motoboy"}
                  </p>
                  <p>
                    <strong>Entrega:</strong>{" "}
                    {deliveryStatusLabels[selectedSale.delivery.status] ??
                      selectedSale.delivery.status}
                    {" · Taxa "}
                    {currency.format(selectedSale.delivery.fee)}
                  </p>
                  {selectedSale.delivery.address && (
                    <p>
                      <strong>Endereço:</strong>{" "}
                      {selectedSale.delivery.address}
                    </p>
                  )}
                  {selectedSale.delivery.dispatchedAt && (
                    <p>
                      <strong>Saída:</strong>{" "}
                      {new Date(
                        selectedSale.delivery.dispatchedAt,
                      ).toLocaleString("pt-BR")}
                    </p>
                  )}
                  {selectedSale.delivery.returnedAt && (
                    <p>
                      <strong>Retorno:</strong>{" "}
                      {new Date(
                        selectedSale.delivery.returnedAt,
                      ).toLocaleString("pt-BR")}
                    </p>
                  )}
                </div>
              )}
              <div>
                <strong>Itens:</strong>
                <ul className="mt-1 list-disc pl-5">
                  {selectedSale.items.map((item) => (
                    <li key={item.id}>
                      {item.productName} × {item.quantity} —{" "}
                      {currency.format(item.total)}
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-lg font-bold">
                Total: {currency.format(selectedSale.total)}
              </p>

              {printFeedback && (
                <p
                  role="status"
                  className={`rounded-lg px-3 py-2 text-xs font-medium ${
                    printFeedback.type === "error"
                      ? "bg-red-50 text-red-700"
                      : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {printFeedback.text}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={printingSale}
                  onClick={async () => {
                    setPrintingSale(true);
                    setPrintFeedback(null);
                    try {
                      await printRegisteredSale({
                        saleId: selectedSale.id,
                        createdAt: selectedSale.createdAt,
                        customerName:
                          selectedSale.customer?.name ?? "Consumidor",
                        customerPhone: selectedSale.customer?.phone ?? null,
                        items: selectedSale.items.map((item) => ({
                          name: item.productName,
                          qty: item.quantity,
                          unitPrice: item.unitPrice,
                        })),
                        total: selectedSale.total,
                        counterPayments: selectedSale.payments.map((p) => ({
                          method: p.paymentMethod,
                          amount: p.amount,
                        })),
                        deliveryPayments: selectedSale.deliveryPayments.map(
                          (p) => ({
                            type: p.deliveryType ?? "TO_COLLECT",
                            method: p.paymentMethod,
                            amount: p.amount,
                          }),
                        ),
                        cashReceived: selectedSale.cashReceived,
                        changeAmount: selectedSale.changeAmount,
                        accountAmount: selectedSale.accountAmount,
                        deliveryFee: selectedSale.deliveryFee,
                        address: selectedSale.delivery?.address
                          ? {
                              street: selectedSale.delivery.address,
                              number: "",
                              neighborhood: "",
                              city: "",
                              state: "",
                            }
                          : null,
                        motoboyName: selectedSale.delivery?.motoboyName ?? null,
                        isDelivery: selectedSale.isDelivery,
                      });

                      setPrintFeedback({
                        type: "success",
                        text: "Enviado para a impressora.",
                      });
                    } catch (error) {
                      setPrintFeedback({
                        type: "error",
                        text:
                          error instanceof Error
                            ? error.message
                            : "Não foi possível enviar para a impressora.",
                      });
                    } finally {
                      setPrintingSale(false);
                    }
                  }}
                >
                  {printingSale ? "Imprimindo..." : "Imprimir"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedCredit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedCredit(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-background p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <h2 className="text-xl font-bold">
                {selectedCredit.kind === "CANCELLATION_CREDIT"
                  ? "Crédito por cancelamento"
                  : "Recebimento de fiado"}
              </h2>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSelectedCredit(null)}
              >
                ×
              </Button>
            </div>
            <div className="mt-4 space-y-2 text-sm">
              <p>
                <strong>Cliente:</strong> {selectedCredit.customer.name}
              </p>
              <p>
                <strong>Funcionário:</strong> {selectedCredit.employee}
              </p>
              {selectedCredit.description && (
                <p>
                  <strong>Descrição:</strong> {selectedCredit.description}
                </p>
              )}
              <p className="text-lg font-bold">
                {currency.format(selectedCredit.amount)}
              </p>
            </div>
          </div>
        </div>
      )}

      {selectedCashRegisterId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setSelectedCashRegisterId(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-background p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-xl font-bold">Detalhes do caixa</h2>
              <div className="flex items-center gap-2">
                {cashRegisterDetailsQuery.data && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const data = cashRegisterDetailsQuery.data;
                      if (!data) return;
                      const methods = [
                        {
                          label: "Dinheiro",
                          expected: data.expectedByMethod.cash,
                          counted: data.countedByMethod.cash,
                        },
                        {
                          label: "PIX",
                          expected: data.expectedByMethod.pix,
                          counted: data.countedByMethod.pix,
                        },
                        {
                          label: "Cartão de Crédito",
                          expected: data.expectedByMethod.creditCard,
                          counted: data.countedByMethod.creditCard,
                        },
                        {
                          label: "Cartão de Débito",
                          expected: data.expectedByMethod.debitCard,
                          counted: data.countedByMethod.debitCard,
                        },
                      ];

                      const rowsHtml = methods
                        .map((m) => {
                          const diff =
                            m.counted !== null ? m.counted - m.expected : null;
                          return `
                            <div class="row-box">
                              <div class="method-title">${m.label}</div>
                              <div class="line"><span>Esperado:</span><strong>${currency.format(m.expected)}</strong></div>
                              <div class="line"><span>Fechamento:</span><strong>${m.counted !== null ? currency.format(m.counted) : "—"}</strong></div>
                              ${diff !== null ? `<div class="line"><span>Diferença:</span><strong>${diff > 0 ? "+" : ""}${currency.format(diff)}</strong></div>` : ""}
                            </div>
                          `;
                        })
                        .join("");

                      const win = window.open("", "_blank", "width=420,height=700");
                      if (!win) return;
                      win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Fechamento - ${data.name}</title>
  <style>
    body { font-family: monospace; width: 76mm; margin: 0 auto; padding: 8px; color: #000; font-size: 13px; font-weight: 700; }
    h1 { font-size: 18px; text-align: center; margin: 0 0 4px; }
    h2 { font-size: 14px; text-align: center; margin: 0 0 10px; }
    hr { border: none; border-top: 1px dashed #000; margin: 10px 0; }
    .line { display: flex; justify-content: space-between; margin: 3px 0; }
    .row-box { border: 1px solid #000; padding: 6px; margin: 6px 0; }
    .method-title { font-size: 14px; margin-bottom: 4px; border-bottom: 1px dashed #000; padding-bottom: 2px; }
  </style>
</head>
<body>
  <h1>ADEGA GS</h1>
  <h2>FECHAMENTO DE CAIXA</h2>
  <hr />
  <div class="line"><span>Caixa:</span><span>${data.name}</span></div>
  <div class="line"><span>Status:</span><span>${data.status === "OPEN" ? "Aberto" : "Fechado"}</span></div>
  <div class="line"><span>Aberto por:</span><span>${data.openedBy}</span></div>
  <div class="line"><span>Abertura:</span><span>${new Date(data.openedAt).toLocaleString("pt-BR")}</span></div>
  ${data.closedBy ? `<div class="line"><span>Fechado por:</span><span>${data.closedBy}</span></div>` : ""}
  ${data.closedAt ? `<div class="line"><span>Fechamento:</span><span>${new Date(data.closedAt).toLocaleString("pt-BR")}</span></div>` : ""}
  <div class="line"><span>Valor inicial:</span><span>${currency.format(data.openingAmount)}</span></div>
  <div class="line"><span>Vendas concluídas:</span><span>${data.completedSalesCount}</span></div>
  <div class="line"><span>Total vendido:</span><span>${currency.format(data.salesTotal)}</span></div>
  <hr />
  ${rowsHtml}
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
                      win.document.close();
                    }}
                  >
                    Imprimir
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setSelectedCashRegisterId(null)}
                >
                  ×
                </Button>
              </div>
            </div>
            {cashRegisterDetailsQuery.isLoading && (
              <p className="mt-4 text-sm text-muted-foreground">Carregando...</p>
            )}
            {cashRegisterDetailsQuery.data && (
              <div className="mt-4 space-y-6 text-sm">
                <div className="grid gap-3 sm:grid-cols-2">
                  <p>
                    <strong>Caixa:</strong>{" "}
                    {cashRegisterDetailsQuery.data.name}
                  </p>
                  <p>
                    <strong>Status:</strong>{" "}
                    {cashRegisterDetailsQuery.data.status === "OPEN"
                      ? "Aberto"
                      : "Fechado"}
                  </p>
                  <p>
                    <strong>Aberto por:</strong>{" "}
                    {cashRegisterDetailsQuery.data.openedBy}
                  </p>
                  <p>
                    <strong>Abertura:</strong>{" "}
                    {new Date(
                      cashRegisterDetailsQuery.data.openedAt,
                    ).toLocaleString("pt-BR")}
                  </p>
                  {cashRegisterDetailsQuery.data.closedBy && (
                    <p>
                      <strong>Fechado por:</strong>{" "}
                      {cashRegisterDetailsQuery.data.closedBy}
                    </p>
                  )}
                  {cashRegisterDetailsQuery.data.closedAt && (
                    <p>
                      <strong>Fechamento:</strong>{" "}
                      {new Date(
                        cashRegisterDetailsQuery.data.closedAt,
                      ).toLocaleString("pt-BR")}
                    </p>
                  )}
                  <p>
                    <strong>Valor de abertura:</strong>{" "}
                    {currency.format(
                      cashRegisterDetailsQuery.data.openingAmount,
                    )}
                  </p>
                  {cashRegisterDetailsQuery.data.expectedAmount !== null && (
                    <p>
                      <strong>Esperado:</strong>{" "}
                      {currency.format(
                        cashRegisterDetailsQuery.data.expectedAmount,
                      )}
                    </p>
                  )}
                  {cashRegisterDetailsQuery.data.countedAmount !== null && (
                    <p>
                      <strong>Dinheiro contado:</strong>{" "}
                      {currency.format(
                        cashRegisterDetailsQuery.data.countedAmount,
                      )}
                    </p>
                  )}
                  {cashRegisterDetailsQuery.data.difference !== null && (
                    <p>
                      <strong>Diferença (dinheiro):</strong>{" "}
                      {currency.format(
                        cashRegisterDetailsQuery.data.difference,
                      )}
                    </p>
                  )}
                  <p>
                    <strong>Vendas:</strong>{" "}
                    {cashRegisterDetailsQuery.data.completedSalesCount}
                    {cashRegisterDetailsQuery.data.salesCount >
                    cashRegisterDetailsQuery.data.completedSalesCount
                      ? ` (${cashRegisterDetailsQuery.data.salesCount - cashRegisterDetailsQuery.data.completedSalesCount} cancelada(s))`
                      : ""}
                  </p>
                  <p>
                    <strong>Total vendido:</strong>{" "}
                    {currency.format(cashRegisterDetailsQuery.data.salesTotal)}
                  </p>
                </div>

                <section>
                  <h3 className="mb-3 text-base font-bold">
                    Conferência por forma de pagamento
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {[
                      {
                        label: "Dinheiro",
                        expected:
                          cashRegisterDetailsQuery.data.expectedByMethod.cash,
                        counted:
                          cashRegisterDetailsQuery.data.countedByMethod.cash,
                      },
                      {
                        label: "PIX",
                        expected:
                          cashRegisterDetailsQuery.data.expectedByMethod.pix,
                        counted:
                          cashRegisterDetailsQuery.data.countedByMethod.pix,
                      },
                      {
                        label: "Cartão de Crédito",
                        expected:
                          cashRegisterDetailsQuery.data.expectedByMethod
                            .creditCard,
                        counted:
                          cashRegisterDetailsQuery.data.countedByMethod
                            .creditCard,
                      },
                      {
                        label: "Cartão de Débito",
                        expected:
                          cashRegisterDetailsQuery.data.expectedByMethod
                            .debitCard,
                        counted:
                          cashRegisterDetailsQuery.data.countedByMethod
                            .debitCard,
                      },
                    ].map((method) => {
                      const diff =
                        method.counted !== null
                          ? method.counted - method.expected
                          : null;

                      return (
                        <div
                          key={method.label}
                          className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                        >
                          <p className="font-semibold text-slate-900">
                            {method.label}
                          </p>
                          <div className="mt-2 space-y-1">
                            <div className="flex justify-between">
                              <span className="text-slate-600">
                                Era para ter:
                              </span>
                              <span className="font-medium text-slate-900">
                                {currency.format(method.expected)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-600">
                                No fechamento:
                              </span>
                              <span className="font-medium text-slate-900">
                                {method.counted !== null
                                  ? currency.format(method.counted)
                                  : "Caixa aberto"}
                              </span>
                            </div>
                            {diff !== null && (
                              <div className="flex justify-between border-t border-slate-200 pt-1">
                                <span className="text-slate-600">
                                  Diferença:
                                </span>
                                <span
                                  className={`font-semibold ${
                                    Math.abs(diff) < 0.005
                                      ? "text-emerald-700"
                                      : diff > 0
                                        ? "text-blue-700"
                                        : "text-red-600"
                                  }`}
                                >
                                  {diff > 0 ? "+" : ""}
                                  {currency.format(diff)}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section>
                  <h3 className="mb-3 text-base font-bold">
                    Vendas do caixa
                  </h3>
                  {cashRegisterDetailsQuery.data.sales.length === 0 ? (
                    <p className="text-muted-foreground">
                      Nenhuma venda nesta sessão.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                      {cashRegisterDetailsQuery.data.sales.map((sale) => {
                        const paymentText = [
                          ...sale.payments.map(
                            (payment) =>
                              `${paymentLabels[payment.paymentMethod] ?? payment.paymentMethod} (${currency.format(payment.amount)})`,
                          ),
                          ...(sale.accountAmount > 0
                            ? [
                                `Fiado (${currency.format(sale.accountAmount)})`,
                              ]
                            : []),
                        ].join(", ");

                        return (
                          <div
                            key={sale.id}
                            className="rounded-lg border border-slate-200 p-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="font-mono text-sm font-bold tracking-wide text-primary">
                                  #{getSaleCode(sale.id)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {new Date(sale.createdAt).toLocaleString(
                                    "pt-BR",
                                  )}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <Badge
                                  variant={
                                    sale.status === "CANCELLED"
                                      ? "destructive"
                                      : "default"
                                  }
                                >
                                  {sale.status === "CANCELLED"
                                    ? "Cancelada"
                                    : sale.status === "PENDING_DELIVERY"
                                      ? "Entrega pendente"
                                      : "Concluída"}
                                </Badge>
                                <Badge variant="outline">
                                  {sale.isDelivery ? "Entrega" : "Balcão"}
                                </Badge>
                              </div>
                            </div>

                            <div className="mt-3 grid gap-1 sm:grid-cols-2">
                              <p>
                                <strong>Funcionário:</strong> {sale.employee}
                              </p>
                              <p>
                                <strong>Cliente:</strong>{" "}
                                {sale.customer?.name ?? "Consumidor final"}
                              </p>
                              <p className="sm:col-span-2">
                                <strong>Pagamento:</strong>{" "}
                                {paymentText || "Não informado"}
                              </p>
                              {sale.cashReceived > 0 && (
                                <p>
                                  <strong>Recebido em dinheiro:</strong>{" "}
                                  {currency.format(sale.cashReceived)}
                                </p>
                              )}
                              {sale.changeAmount > 0 && (
                                <p>
                                  <strong>Troco:</strong>{" "}
                                  {currency.format(sale.changeAmount)}
                                </p>
                              )}
                            </div>

                            <div className="mt-3">
                              <p className="font-medium">Itens</p>
                              <ul className="mt-1 space-y-1 text-muted-foreground">
                                {sale.items.map((item) => (
                                  <li key={item.id}>
                                    {item.productName} × {item.quantity} —{" "}
                                    {currency.format(item.total)}
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <p className="mt-3 text-right text-base font-bold">
                              Total: {currency.format(sale.total)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {cashRegisterDetailsQuery.data.movements.length > 0 && (
                  <section>
                    <h3 className="mb-3 text-base font-bold">
                      Movimentações manuais
                    </h3>
                    <div className="space-y-2">
                      {cashRegisterDetailsQuery.data.movements.map(
                        (movement) => (
                          <div
                            key={movement.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2"
                          >
                            <div>
                              <p className="font-medium">
                                {movement.type === "SUPPLY"
                                  ? "Suprimento"
                                  : movement.type === "WITHDRAWAL"
                                    ? "Sangria"
                                    : movement.type}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {new Date(movement.createdAt).toLocaleString(
                                  "pt-BR",
                                )}{" "}
                                · {movement.employee}
                                {movement.description
                                  ? ` · ${movement.description}`
                                  : ""}
                              </p>
                            </div>
                            <p className="font-semibold">
                              {currency.format(movement.amount)}
                            </p>
                          </div>
                        ),
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
