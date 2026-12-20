"use client";

import { useState } from "react";
import Link from "next/link";
import SignOutButton from "./sign-out-button";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ListPagination } from "@/components/data-table/list-pagination";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { usePaginatedListState } from "@/hooks/use-paginated-list";
import type { PaginatedResult } from "@/lib/list-query";
import type {
  DashboardDeliveryItem,
  DashboardLowStockItem,
  DashboardSaleItem,
  DashboardSummary,
} from "@/modules/dashboard/queries";
import {
  listDashboardLowStockAction,
  listDashboardPendingDeliveriesAction,
  listDashboardTodaySalesAction,
} from "./actions";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const timeFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

type MenuItem = {
  href: string;
  label: string;
  icon: string;
};

type DashboardClientProps = {
  userName: string;
  isAdmin: boolean;
  modules: string[];
  summary: DashboardSummary;
  initialLowStock: PaginatedResult<DashboardLowStockItem>;
  initialDeliveries: PaginatedResult<DashboardDeliveryItem>;
  initialSales: PaginatedResult<DashboardSaleItem>;
  menu: MenuItem[];
};

function hasModule(modules: string[], moduleName: string, isAdmin: boolean) {
  return isAdmin || modules.includes(moduleName);
}

function MetricCard({
  label,
  value,
  hint,
  href,
  tone = "default",
}: {
  label: string;
  value: string;
  hint: string;
  href?: string;
  tone?: "default" | "warn" | "ok" | "danger";
}) {
  const tones = {
    default: "border-slate-200 hover:border-emerald-400",
    warn: "border-amber-200 bg-amber-50/40 hover:border-amber-400",
    ok: "border-emerald-200 bg-emerald-50/40 hover:border-emerald-400",
    danger: "border-red-200 bg-red-50/40 hover:border-red-400",
  };

  const content = (
    <div
      className={`flex h-full flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition ${tones[tone]}`}
    >
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </div>
  );

  if (!href) return content;

  return (
    <Link href={href} className="block h-full">
      {content}
    </Link>
  );
}

function ShortcutButton({
  href,
  icon,
  title,
  tone = "default",
}: {
  href: string;
  icon: string;
  title: string;
  tone?: "default" | "warn" | "danger" | "accent";
}) {
  const tones = {
    default:
      "border-slate-200 bg-white text-zinc-700 hover:border-emerald-500 hover:text-emerald-700",
    accent:
      "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700",
    warn: "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100",
    danger: "border-red-200 bg-red-50 text-red-800 hover:bg-red-100",
  };

  return (
    <Link
      href={href}
      aria-label={title}
      className={`group relative flex h-10 w-10 items-center justify-center rounded-2xl border text-sm shadow-sm transition ${tones[tone]}`}
    >
      <span aria-hidden>{icon}</span>
      <span className="pointer-events-none absolute right-0 top-full z-20 mt-2 whitespace-nowrap rounded-lg bg-[#191a1f] px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition group-hover:opacity-100">
        {title}
      </span>
    </Link>
  );
}

function LowStockPanel({
  initial,
}: {
  initial: PaginatedResult<DashboardLowStockItem>;
}) {
  const { search, page, pageSize, filters, setPage, setPageSize, onSearchChange } =
    usePaginatedListState({
      sortBy: "quantity",
      sortDir: "asc",
      pageSize: 8,
    });

  const query = useQuery({
    queryKey: ["dashboard-low-stock", filters],
    queryFn: () => listDashboardLowStockAction(filters),
    initialData:
      page === 1 && pageSize === 8 && !filters.search ? initial : undefined,
    placeholderData: keepPreviousData,
  });

  const result = query.data;
  const items = result?.items ?? [];

  return (
    <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
        <div>
          <h3 className="font-semibold text-slate-900">Estoque baixo</h3>
          <p className="mt-1 text-sm text-slate-500">
            Itens no mínimo ou abaixo — reposição prioritária.
          </p>
        </div>
        <Link
          href="/dashboard/stock"
          className="text-sm font-semibold text-emerald-700 hover:underline"
        >
          Abrir estoque
        </Link>
      </div>

      <div className="border-b border-slate-100 px-5 py-3">
        <Input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Buscar item..."
          className="max-w-sm"
        />
      </div>

      <div className="flex-1">
        {items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              Nenhum alerta de estoque
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Quando o saldo cair ao mínimo, o item aparece aqui.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {item.name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Mínimo {item.minStock} {item.unit}
                  </p>
                </div>
                <Badge variant="destructive">
                  {item.quantity} {item.unit}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-100 px-5">
        <ListPagination
          page={result?.page ?? page}
          pageCount={result?.pageCount ?? 1}
          total={result?.total ?? 0}
          pageSize={result?.pageSize ?? pageSize}
          isLoading={query.isFetching}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[5, 8, 10, 20]}
        />
      </div>
    </section>
  );
}

function DeliveriesPanel({
  initial,
}: {
  initial: PaginatedResult<DashboardDeliveryItem>;
}) {
  const { search, page, pageSize, filters, setPage, setPageSize, onSearchChange } =
    usePaginatedListState({
      sortBy: "createdAt",
      sortDir: "desc",
      pageSize: 8,
    });

  const query = useQuery({
    queryKey: ["dashboard-deliveries", filters],
    queryFn: () => listDashboardPendingDeliveriesAction(filters),
    initialData:
      page === 1 && pageSize === 8 && !filters.search ? initial : undefined,
    placeholderData: keepPreviousData,
  });

  const result = query.data;
  const items = result?.items ?? [];

  return (
    <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
        <div>
          <h3 className="font-semibold text-slate-900">Entregas em aberto</h3>
          <p className="mt-1 text-sm text-slate-500">
            Pedidos aguardando saída ou em rota.
          </p>
        </div>
        <Link
          href="/dashboard/pos"
          className="text-sm font-semibold text-emerald-700 hover:underline"
        >
          Ir ao PDV
        </Link>
      </div>

      <div className="border-b border-slate-100 px-5 py-3">
        <Input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Buscar cliente, bairro ou código..."
          className="max-w-sm"
        />
      </div>

      <div className="flex-1">
        {items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              Nenhuma entrega pendente
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Novas entregas do PDV aparecem nesta fila.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li key={item.id} className="px-5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {item.customerName ?? "Cliente não informado"}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      #{item.saleCode}
                      {item.neighborhood ? ` · ${item.neighborhood}` : ""}
                      {item.motoboyName ? ` · ${item.motoboyName}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <Badge
                      variant={
                        item.status === "OUT_FOR_DELIVERY"
                          ? "default"
                          : "secondary"
                      }
                    >
                      {item.status === "OUT_FOR_DELIVERY"
                        ? "Em rota"
                        : "Pendente"}
                    </Badge>
                      <p className="mt-1 text-sm font-semibold">
                      {currency.format(item.total)}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-100 px-5">
        <ListPagination
          page={result?.page ?? page}
          pageCount={result?.pageCount ?? 1}
          total={result?.total ?? 0}
          pageSize={result?.pageSize ?? pageSize}
          isLoading={query.isFetching}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[5, 8, 10, 20]}
        />
      </div>
    </section>
  );
}

function SalesPanel({
  initial,
}: {
  initial: PaginatedResult<DashboardSaleItem>;
}) {
  const { search, page, pageSize, filters, setPage, setPageSize, onSearchChange } =
    usePaginatedListState({
      sortBy: "createdAt",
      sortDir: "desc",
      pageSize: 8,
    });

  const query = useQuery({
    queryKey: ["dashboard-today-sales", filters],
    queryFn: () => listDashboardTodaySalesAction(filters),
    initialData:
      page === 1 && pageSize === 8 && !filters.search ? initial : undefined,
    placeholderData: keepPreviousData,
  });

  const result = query.data;
  const items = result?.items ?? [];

  return (
    <section className="flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
        <div>
          <h3 className="font-semibold text-slate-900">Vendas de hoje</h3>
          <p className="mt-1 text-sm text-slate-500">
            Últimas vendas concluídas no dia.
          </p>
        </div>
        <Link
          href="/dashboard/history"
          className="text-sm font-semibold text-emerald-700 hover:underline"
        >
          Ver histórico
        </Link>
      </div>

      <div className="border-b border-slate-100 px-5 py-3">
        <Input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Buscar cliente ou código..."
          className="max-w-sm"
        />
      </div>

      <div className="flex-1">
        {items.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              Nenhuma venda concluída hoje
            </p>
            <p className="mt-1 text-xs text-slate-500">
              As vendas do PDV vão aparecer aqui ao longo do dia.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {item.customerName ?? "Consumidor"}
                  </p>
                  <p className="text-xs text-slate-500">
                    #{item.code} · {timeFmt.format(new Date(item.createdAt))}
                    {item.isDelivery ? " · Entrega" : " · Balcão"}
                  </p>
                </div>
                <p className="text-sm font-semibold">
                  {currency.format(item.total)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-100 px-5">
        <ListPagination
          page={result?.page ?? page}
          pageCount={result?.pageCount ?? 1}
          total={result?.total ?? 0}
          pageSize={result?.pageSize ?? pageSize}
          isLoading={query.isFetching}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[5, 8, 10, 20]}
        />
      </div>
    </section>
  );
}

export function DashboardClient({
  userName,
  isAdmin,
  modules,
  summary,
  initialLowStock,
  initialDeliveries,
  initialSales,
}: DashboardClientProps) {
  const [alertModal, setAlertModal] = useState<
    "LOW_STOCK" | "DELIVERIES" | null
  >(null);
  const canPos = hasModule(modules, "POS", isAdmin);
  const canStock = hasModule(modules, "STOCK", isAdmin);
  const canProducts = hasModule(modules, "PRODUCTS", isAdmin);
  const canFiados = hasModule(modules, "FIADOS", isAdmin);
  const canHistory = hasModule(modules, "HISTORY", isAdmin);
  const canFinance = hasModule(modules, "FINANCE", isAdmin);

  const showOps =
    isAdmin ||
    canPos ||
    canStock ||
    canProducts ||
    canFiados ||
    canHistory ||
    canFinance;

  const shortcuts = [
    canPos
      ? {
          href: "/dashboard/pos",
          title: "Frente de caixa",
          icon: "▣",
          tone: "accent" as const,
        }
      : null,
    canProducts && summary.draftProducts > 0
      ? {
          href: "/dashboard/products",
          title: "Aprovar produtos",
          icon: "✓",
          tone: "warn" as const,
        }
      : null,
    canStock && summary.lowStockCount > 0
      ? {
          href: "/dashboard/stock",
          title: "Revisar estoque",
          icon: "!",
          tone: "danger" as const,
        }
      : null,
    canFiados && summary.customersWithDebt > 0
      ? {
          href: "/dashboard/fiados",
          title: "Fiados em aberto",
          icon: "▧",
          tone: "default" as const,
        }
      : null,
  ].filter(Boolean) as Array<{
    href: string;
    title: string;
    icon: string;
    tone: "default" | "warn" | "danger" | "accent";
  }>;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 pl-12 lg:pl-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Bem-vindo,{" "}
            <span className="font-medium text-slate-800">{userName}</span>
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {summary.openCashRegisterCount === 0
              ? "Nenhum caixa aberto"
              : summary.openCashRegisterCount === 1
                ? "1 caixa aberto"
                : `${summary.openCashRegisterCount} caixas abertos`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {(isAdmin || canStock) && (
            <button
              type="button"
              onClick={() => setAlertModal("LOW_STOCK")}
              title={`Estoque baixo (${summary.lowStockCount})`}
              aria-label={`Estoque baixo (${summary.lowStockCount})`}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-5 w-5"
              >
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5" />
                <path d="M12 22V12" />
              </svg>
              {summary.lowStockCount > 0 && (
                <span className="absolute -bottom-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white shadow">
                  {summary.lowStockCount}
                </span>
              )}
            </button>
          )}

          {(isAdmin || canPos) && (
            <button
              type="button"
              onClick={() => setAlertModal("DELIVERIES")}
              title={`Entregas abertas (${summary.pendingDeliveries})`}
              aria-label={`Entregas abertas (${summary.pendingDeliveries})`}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-5 w-5"
              >
                <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
                <path d="M15 18H9" />
                <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
                <circle cx="17" cy="18" r="2" />
                <circle cx="7" cy="18" r="2" />
              </svg>
              {summary.pendingDeliveries > 0 && (
                <span className="absolute -bottom-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white shadow">
                  {summary.pendingDeliveries}
                </span>
              )}
            </button>
          )}

          {shortcuts.map((item) => (
            <ShortcutButton
              key={item.href + item.title}
              href={item.href}
              icon={item.icon}
              title={item.title}
              tone={item.tone}
            />
          ))}
          <SignOutButton />
        </div>
      </header>

      {(isAdmin || canPos || canHistory || canFinance) && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Vendas da noite"
            value={currency.format(summary.salesTodayRevenue)}
            hint={`${summary.salesTodayCount} venda(s) no expediente`}
            href={canHistory ? "/dashboard/history" : undefined}
            tone="ok"
          />

          <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Ticket médio da noite
            </p>
            <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
              {currency.format(summary.averageTicket)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Média por venda ({summary.salesTodayCount}{" "}
              {summary.salesTodayCount === 1 ? "venda" : "vendas"})
            </p>
          </div>

          <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                À vista vs. Fiado
              </p>
              <span className="text-xs font-semibold text-slate-700">
                {summary.avistaPercent.toFixed(0)}% /{" "}
                {summary.fiadoPercent.toFixed(0)}%
              </span>
            </div>
            <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">
              <div
                className="bg-emerald-500"
                style={{ width: `${summary.avistaPercent}%` }}
              />
              <div
                className="bg-amber-500"
                style={{ width: `${summary.fiadoPercent}%` }}
              />
            </div>
            <div className="mt-3 flex justify-between gap-2 text-xs text-slate-600">
              <span>
                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />
                À vista: <strong>{currency.format(summary.avistaTotal)}</strong>
              </span>
              <span>
                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500" />
                Fiado: <strong>{currency.format(summary.fiadoTotal)}</strong>
              </span>
            </div>
          </div>

          <div className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Entrega vs. Balcão
              </p>
              <span className="text-xs font-semibold text-slate-700">
                {summary.deliveryPercent.toFixed(0)}% /{" "}
                {summary.counterPercent.toFixed(0)}%
              </span>
            </div>
            <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">
              <div
                className="bg-blue-500"
                style={{ width: `${summary.deliveryPercent}%` }}
              />
              <div
                className="bg-slate-600"
                style={{ width: `${summary.counterPercent}%` }}
              />
            </div>
            <div className="mt-3 flex justify-between gap-2 text-xs text-slate-600">
              <span>
                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-blue-500" />
                Entrega: <strong>{summary.deliverySalesCount}</strong> (
                {currency.format(summary.deliverySalesRevenue)})
              </span>
              <span>
                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-slate-600" />
                Balcão: <strong>{summary.counterSalesCount}</strong> (
                {currency.format(summary.counterSalesRevenue)})
              </span>
            </div>
          </div>
        </section>
      )}

      {(isAdmin || canPos || canHistory || canFinance) && (
        <section className="grid gap-6 xl:grid-cols-[minmax(300px,2fr)_3fr]">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900">
                  Top 10 produtos da noite
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Mais vendidos no expediente atual
                </p>
              </div>
            </div>

            {summary.topProducts.length === 0 ? (
              <p className="mt-6 text-center text-sm text-slate-500">
                Nenhuma venda concluída neste expediente.
              </p>
            ) : (
              <ol className="mt-4 divide-y divide-slate-100">
                {summary.topProducts.map((product, index) => (
                  <li
                    key={`${product.productId}-${index}`}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                        {index + 1}
                      </span>
                      <span className="truncate font-medium text-slate-800">
                        {product.name}
                      </span>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="font-semibold text-slate-900">
                        {product.quantity} un
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        {currency.format(product.revenue)}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-slate-900">
                  Horários de pico
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Volume de vendas por dia e horário nos últimos 30 dias (para
                  dimensionar equipe)
                </p>
              </div>
              {summary.peakHoursHeatmap.peakLabel && (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Pico: {summary.peakHoursHeatmap.peakLabel}
                </span>
              )}
            </div>

            <div className="mt-5 flex flex-1 flex-col justify-between overflow-x-auto pb-1">
              <div className="min-w-[540px] flex-1 flex flex-col justify-between gap-2">
                <div className="grid grid-cols-[2.25rem_repeat(19,minmax(0,1fr))] items-center gap-1.5">
                  <div />
                  {summary.peakHoursHeatmap.hours.map((hour) => (
                    <div
                      key={hour}
                      className="text-center text-xs font-medium text-slate-400"
                    >
                      {String(hour).padStart(2, "0")}
                    </div>
                  ))}
                </div>

                <div className="flex flex-1 flex-col justify-between gap-1.5">
                  {summary.peakHoursHeatmap.days.map((dayLabel, dayIndex) => (
                    <div
                      key={dayLabel}
                      className="grid flex-1 grid-cols-[2.25rem_repeat(19,minmax(0,1fr))] items-center gap-1.5"
                    >
                      <span className="text-xs font-medium text-slate-500">
                        {dayLabel}
                      </span>
                      {summary.peakHoursHeatmap.hours.map((hour) => {
                        const cell = summary.peakHoursHeatmap.cells.find(
                          (item) =>
                            item.dayIndex === dayIndex && item.hour === hour,
                        );
                        const count = cell?.count ?? 0;
                        const revenue = cell?.revenue ?? 0;
                        const ratio =
                          summary.peakHoursHeatmap.maxCount > 0
                            ? count / summary.peakHoursHeatmap.maxCount
                            : 0;
                        const colorClass =
                          count === 0
                            ? "bg-slate-100"
                            : ratio <= 0.25
                              ? "bg-emerald-200"
                              : ratio <= 0.5
                                ? "bg-emerald-400"
                                : ratio <= 0.75
                                  ? "bg-emerald-600"
                                  : "bg-emerald-800";

                        return (
                          <div
                            key={`${dayIndex}-${hour}`}
                            title={`${dayLabel} · ${String(hour).padStart(2, "0")}h: ${count} ${count === 1 ? "venda" : "vendas"} (${currency.format(revenue)})`}
                            className={`h-full min-h-7 w-full rounded-md transition hover:ring-2 hover:ring-slate-400 ${colorClass}`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>

                <div className="mt-2 flex items-center justify-end gap-1.5 text-xs text-slate-500">
                  <span>Menos</span>
                  <span className="h-4 w-4 rounded-[4px] bg-slate-100" />
                  <span className="h-4 w-4 rounded-[4px] bg-emerald-200" />
                  <span className="h-4 w-4 rounded-[4px] bg-emerald-400" />
                  <span className="h-4 w-4 rounded-[4px] bg-emerald-600" />
                  <span className="h-4 w-4 rounded-[4px] bg-emerald-800" />
                  <span>Mais</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {(isAdmin || canHistory || canFinance) && (
        <SalesPanel initial={initialSales} />
      )}

      {alertModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setAlertModal(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-slate-50 p-4 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex justify-end">
              <button
                type="button"
                onClick={() => setAlertModal(null)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100"
              >
                Fechar ×
              </button>
            </div>
            {alertModal === "LOW_STOCK" ? (
              <LowStockPanel initial={initialLowStock} />
            ) : (
              <DeliveriesPanel initial={initialDeliveries} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
