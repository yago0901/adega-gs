"use client";

import Link from "next/link";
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
      className={`rounded-2xl border bg-white p-4 shadow-sm transition ${tones[tone]}`}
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
    <Link href={href} className="block">
      {content}
    </Link>
  );
}

function LowStockPanel({
  initial,
}: {
  initial: PaginatedResult<DashboardLowStockItem>;
}) {
  const { search, page, filters, setPage, onSearchChange } =
    usePaginatedListState({
      sortBy: "quantity",
      sortDir: "asc",
      pageSize: 8,
    });

  const query = useQuery({
    queryKey: ["dashboard-low-stock", filters],
    queryFn: () => listDashboardLowStockAction(filters),
    initialData:
      page === 1 && !filters.search ? initial : undefined,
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
          pageSize={result?.pageSize ?? 8}
          isLoading={query.isFetching}
          onPageChange={setPage}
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
  const { search, page, filters, setPage, onSearchChange } =
    usePaginatedListState({
      sortBy: "createdAt",
      sortDir: "desc",
      pageSize: 8,
    });

  const query = useQuery({
    queryKey: ["dashboard-deliveries", filters],
    queryFn: () => listDashboardPendingDeliveriesAction(filters),
    initialData:
      page === 1 && !filters.search ? initial : undefined,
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
          pageSize={result?.pageSize ?? 8}
          isLoading={query.isFetching}
          onPageChange={setPage}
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
  const { search, page, filters, setPage, onSearchChange } =
    usePaginatedListState({
      sortBy: "createdAt",
      sortDir: "desc",
      pageSize: 8,
    });

  const query = useQuery({
    queryKey: ["dashboard-today-sales", filters],
    queryFn: () => listDashboardTodaySalesAction(filters),
    initialData:
      page === 1 && !filters.search ? initial : undefined,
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
          pageSize={result?.pageSize ?? 8}
          isLoading={query.isFetching}
          onPageChange={setPage}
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
  menu,
}: DashboardClientProps) {
  const canPos = hasModule(modules, "POS", isAdmin);
  const canStock = hasModule(modules, "STOCK", isAdmin);
  const canProducts = hasModule(modules, "PRODUCTS", isAdmin);
  const canFiados = hasModule(modules, "FIADOS", isAdmin);
  const canHistory = hasModule(modules, "HISTORY", isAdmin);
  const canFinance = hasModule(modules, "FINANCE", isAdmin);

  const showOps = isAdmin || canPos || canStock || canProducts || canFiados || canHistory || canFinance;

  const firstName = userName.split(" ")[0] || userName;

  const primaryActions = [
    canPos
      ? {
          href: "/dashboard/pos",
          title: "Frente de caixa",
          description: "Vender, receber e gerenciar entregas",
          accent: "bg-emerald-600 text-white hover:bg-emerald-700",
        }
      : null,
    canProducts && summary.draftProducts > 0
      ? {
          href: "/dashboard/products",
          title: "Aprovar produtos",
          description: `${summary.draftProducts} rascunho(s) aguardando revisão`,
          accent:
            "border border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100",
        }
      : null,
    canStock && summary.lowStockCount > 0
      ? {
          href: "/dashboard/stock",
          title: "Revisar estoque",
          description: `${summary.lowStockCount} item(ns) abaixo do mínimo`,
          accent:
            "border border-red-200 bg-red-50 text-red-900 hover:bg-red-100",
        }
      : null,
    canFiados && summary.customersWithDebt > 0
      ? {
          href: "/dashboard/fiados",
          title: "Fiados em aberto",
          description: `${summary.customersWithDebt} cliente(s) · ${currency.format(summary.openDebtTotal)}`,
          accent:
            "border border-slate-200 bg-white text-slate-900 hover:bg-slate-50",
        }
      : null,
  ].filter(Boolean) as Array<{
    href: string;
    title: string;
    description: string;
    accent: string;
  }>;

  return (
    <div className="space-y-8">
      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-900 p-6 text-white shadow-sm md:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-emerald-200/90">Operação do dia</p>
            <h2 className="mt-1 text-3xl font-bold tracking-tight">
              Olá, {firstName}
            </h2>
            <p className="mt-2 max-w-xl text-sm text-slate-300">
              Acompanhe o que precisa de atenção agora: caixa, entregas,
              estoque, fiados e aprovações.
            </p>
          </div>

          <div className="rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm backdrop-blur">
            Caixa{" "}
            <span className="font-semibold">
              {summary.openCashRegister ? "aberto" : "fechado"}
            </span>
          </div>
        </div>

        {primaryActions.length > 0 ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {primaryActions.map((action) => (
              <Link
                key={action.href + action.title}
                href={action.href}
                className={`rounded-2xl px-4 py-4 transition ${action.accent}`}
              >
                <p className="text-sm font-semibold">{action.title}</p>
                <p className="mt-1 text-xs opacity-80">{action.description}</p>
              </Link>
            ))}
          </div>
        ) : null}
      </section>

      {showOps ? (
        <section>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                Indicadores
              </h3>
              <p className="text-sm text-slate-500">
                Números do dia e alertas principais.
              </p>
            </div>
            {(isAdmin || canFinance) && (
              <p className="text-sm text-slate-500">
                Estoque estimado:{" "}
                <span className="font-semibold text-slate-800">
                  {currency.format(summary.inventoryCost)}
                </span>
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            {(isAdmin || canPos || canHistory || canFinance) && (
              <MetricCard
                label="Faturamento hoje"
                value={currency.format(summary.salesTodayRevenue)}
                hint={`${summary.salesTodayCount} venda(s) concluída(s)`}
                href={canHistory ? "/dashboard/history" : undefined}
                tone="ok"
              />
            )}

            {(isAdmin || canPos) && (
              <MetricCard
                label="Entregas abertas"
                value={String(summary.pendingDeliveries)}
                hint="Pendentes ou em rota"
                href="/dashboard/pos"
                tone={summary.pendingDeliveries > 0 ? "warn" : "default"}
              />
            )}

            {(isAdmin || canStock) && (
              <MetricCard
                label="Estoque baixo"
                value={String(summary.lowStockCount)}
                hint="No mínimo ou abaixo"
                href="/dashboard/stock"
                tone={summary.lowStockCount > 0 ? "danger" : "default"}
              />
            )}

            {(isAdmin || canFiados) && (
              <MetricCard
                label="Fiado em aberto"
                value={currency.format(summary.openDebtTotal)}
                hint={`${summary.customersWithDebt} cliente(s)`}
                href="/dashboard/fiados"
                tone={summary.openDebtTotal > 0 ? "warn" : "default"}
              />
            )}

            {(isAdmin || canProducts) && (
              <MetricCard
                label="Catálogo"
                value={String(summary.catalogProducts)}
                hint="Produtos liberados para venda"
                href="/dashboard/products"
              />
            )}

            {(isAdmin || canProducts) && (
              <MetricCard
                label="Rascunhos"
                value={String(summary.draftProducts)}
                hint="Aguardando aprovação"
                href="/dashboard/products"
                tone={summary.draftProducts > 0 ? "warn" : "default"}
              />
            )}
          </div>
        </section>
      ) : null}

      <section className="grid gap-6 xl:grid-cols-2">
        {(isAdmin || canStock) && <LowStockPanel initial={initialLowStock} />}
        {(isAdmin || canPos) && <DeliveriesPanel initial={initialDeliveries} />}
        {(isAdmin || canHistory || canFinance) && (
          <div
            className={
              (isAdmin || canStock) && (isAdmin || canPos)
                ? "xl:col-span-2"
                : undefined
            }
          >
            <SalesPanel initial={initialSales} />
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="font-semibold text-slate-900">Módulos</h3>
        <p className="mt-1 text-sm text-slate-500">
          Acesso rápido às áreas liberadas para você.
        </p>

        <div className="mt-4 grid gap-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          {menu
            .filter((item) => item.href !== "/dashboard")
            .map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-3 text-sm font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50"
              >
                <span className="text-lg">{item.icon}</span>
                {item.label}
              </Link>
            ))}
          <Link
            href="/dashboard/settings"
            className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-3 text-sm font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50"
          >
            <span className="text-lg">⚙</span>
            Preferências
          </Link>
        </div>
      </section>
    </div>
  );
}
