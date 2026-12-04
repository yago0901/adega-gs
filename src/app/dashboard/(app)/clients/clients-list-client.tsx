"use client";

import { useMemo, useState, useTransition } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ListPagination } from "@/components/data-table/list-pagination";
import { SortableHeader } from "@/components/data-table/sortable-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pushPosToast } from "@/app/dashboard/pos/pos-toast";
import SignOutButton from "@/app/dashboard/sign-out-button";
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
import { usePaginatedListState } from "@/hooks/use-paginated-list";
import type { PaginatedResult } from "@/lib/list-query";
import type {
  CustomerListItem,
  CustomerStatusFilter,
} from "@/modules/customers/list";
import { BulkDeliveryFeeModal } from "./bulk-delivery-fee-modal";
import { CustomerFormModal } from "./customer-form-modal";
import {
  deactivateCustomer,
  listCustomersAction,
  reactivateCustomer,
} from "./actions";

type DeliveryFeeFilter = "ALL" | "ZERO";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

type ClientsListClientProps = {
  initial: PaginatedResult<CustomerListItem>;
};

export function ClientsListClient({ initial }: ClientsListClientProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(
    null,
  );

  function openCreateModal() {
    setEditingCustomerId(null);
    setModalOpen(true);
  }

  function openEditModal(customerId: string) {
    setEditingCustomerId(customerId);
    setModalOpen(true);
  }

  const [deliveryFeeFilter, setDeliveryFeeFilter] =
    useState<DeliveryFeeFilter>("ALL");
  const [statusFilter, setStatusFilter] =
    useState<CustomerStatusFilter>("ALL");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [togglingCustomerId, setTogglingCustomerId] = useState<string | null>(
    null,
  );
  const [toggleError, setToggleError] = useState("");
  const [, startToggleTransition] = useTransition();
  const queryClient = useQueryClient();

  function handleToggleActive(customer: CustomerListItem) {
    setToggleError("");
    setTogglingCustomerId(customer.id);

    startToggleTransition(async () => {
      const result = customer.active
        ? await deactivateCustomer(customer.id)
        : await reactivateCustomer(customer.id);

      if (!result.success) {
        setToggleError(result.error);
        setTogglingCustomerId(null);
        return;
      }

      setSelectedIds((current) => {
        if (!current.has(customer.id)) return current;

        const next = new Set(current);
        next.delete(customer.id);
        return next;
      });

      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      setTogglingCustomerId(null);
    });
  }

  const {
    search,
    page,
    pageSize,
    sortBy,
    sortDir,
    debouncedSearch,
    setPage,
    setPageSize,
    toggleSort,
    onSearchChange,
    resetPageAnd,
  } = usePaginatedListState({
    sortBy: "address",
    sortDir: "asc",
    pageSize: 20,
  });

  const filters = useMemo(
    () => ({
      search: debouncedSearch,
      page,
      pageSize,
      sortBy,
      sortDir,
      deliveryFeeFilter,
      status: statusFilter,
    }),
    [
      debouncedSearch,
      page,
      pageSize,
      sortBy,
      sortDir,
      deliveryFeeFilter,
      statusFilter,
    ],
  );

  const query = useQuery({
    queryKey: ["customers", filters],
    queryFn: () => listCustomersAction(filters),
    initialData:
      page === 1 &&
      pageSize === 20 &&
      !debouncedSearch &&
      deliveryFeeFilter === "ALL" &&
      statusFilter === "ALL" &&
      sortBy === "address" &&
      sortDir === "asc"
        ? initial
        : undefined,
    placeholderData: keepPreviousData,
  });

  const result = query.data;
  const items = result?.items ?? [];

  const selectableIds = items
    .filter((customer) => customer.active && customer.defaultAddress)
    .map((customer) => customer.id);
  const selectedOnPage = selectableIds.filter((id) => selectedIds.has(id));
  const allOnPageSelected =
    selectableIds.length > 0 && selectedOnPage.length === selectableIds.length;
  const someOnPageSelected = selectedOnPage.length > 0 && !allOnPageSelected;

  function toggleCustomer(customerId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);

      if (next.has(customerId)) {
        next.delete(customerId);
      } else {
        next.add(customerId);
      }

      return next;
    });
  }

  function togglePage(checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);

      for (const id of selectableIds) {
        if (checked) {
          next.add(id);
        } else {
          next.delete(id);
        }
      }

      return next;
    });
  }

  function handleFeesUpdated(update: {
    updatedCount: number;
    skippedCount: number;
  }) {
    setSelectedIds(new Set());
    void queryClient.invalidateQueries({ queryKey: ["customers"] });

    const updated =
      update.updatedCount === 1
        ? "Taxa atualizada para 1 cliente."
        : `Taxa atualizada para ${update.updatedCount} clientes.`;

    pushPosToast(
      update.skippedCount > 0
        ? `${updated} ${update.skippedCount} ignorado(s) por não terem endereço.`
        : updated,
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Clientes</h1>
          <p className="mt-1 text-sm text-slate-500">
            Cadastro e consulta dos clientes da adega.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            className="rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            + Novo cliente
          </button>
          <SignOutButton />
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Buscar por nome, telefone ou endereço..."
          className="max-w-md"
        />

        <Select
          value={statusFilter}
          onValueChange={(value) =>
            resetPageAnd(() =>
              setStatusFilter((value ?? "ALL") as CustomerStatusFilter),
            )
          }
        >
          <SelectTrigger className="w-[200px]" aria-label="Situação do cliente">
            <SelectValue placeholder="Situação" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Ativos e desativados</SelectItem>
            <SelectItem value="ACTIVE">Ativos</SelectItem>
            <SelectItem value="INACTIVE">Desativados</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={deliveryFeeFilter}
          onValueChange={(value) =>
            resetPageAnd(() =>
              setDeliveryFeeFilter((value ?? "ALL") as DeliveryFeeFilter),
            )
          }
        >
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Taxa de entrega" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">Todas as taxas</SelectItem>
            <SelectItem value="ZERO">Taxa R$ 0,00</SelectItem>
          </SelectContent>
        </Select>

        {selectedIds.size > 0 && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              className="bg-emerald-600 hover:bg-emerald-700"
              onClick={() => setBulkModalOpen(true)}
            >
              Definir taxa ({selectedIds.size})
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setSelectedIds(new Set())}
            >
              Limpar seleção
            </Button>
          </div>
        )}
      </div>

      {toggleError ? (
        <p role="alert" className="text-sm text-destructive">
          {toggleError}
        </p>
      ) : null}

      {query.isFetching && (
        <p className="text-xs text-muted-foreground">Atualizando lista...</p>
      )}

      <section className="overflow-hidden rounded-xl border bg-card">
        {items.length === 0 ? (
          <div className="p-12 text-center">
            <h2 className="font-semibold">Nenhum cliente encontrado</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {search || statusFilter !== "ALL"
                ? "Tente outros filtros ou termo de busca."
                : "Comece cadastrando o primeiro cliente da adega."}
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <input
                    type="checkbox"
                    aria-label="Selecionar todos os clientes da página"
                    className="size-4 accent-emerald-600"
                    checked={allOnPageSelected}
                    disabled={selectableIds.length === 0}
                    ref={(element) => {
                      if (element) {
                        element.indeterminate = someOnPageSelected;
                      }
                    }}
                    onChange={(event) => togglePage(event.target.checked)}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Cliente"
                    column="name"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Telefone"
                    column="phone"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Endereço padrão"
                    column="address"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>Taxa</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((customer) => {
                const addr = customer.defaultAddress;

                return (
                  <TableRow
                    key={customer.id}
                    className={
                      !customer.active
                        ? "opacity-60"
                        : selectedIds.has(customer.id)
                          ? "bg-emerald-50"
                          : undefined
                    }
                  >
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`Selecionar ${customer.name}`}
                        className="size-4 accent-emerald-600"
                        checked={selectedIds.has(customer.id)}
                        disabled={!customer.active || !customer.defaultAddress}
                        onChange={() => toggleCustomer(customer.id)}
                      />
                    </TableCell>
                    <TableCell>
                      <p className="flex items-center gap-2 font-semibold">
                        {customer.name}
                        {customer.active ? null : (
                          <Badge variant="secondary">Desativado</Badge>
                        )}
                      </p>
                      {customer.addressesCount > 1 && (
                        <p className="text-xs text-muted-foreground">
                          {customer.addressesCount} endereços
                        </p>
                      )}
                    </TableCell>
                    <TableCell>{customer.phone}</TableCell>
                    <TableCell>
                      {addr ? (
                        <>
                          <p>
                            {addr.city} - {addr.state}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {addr.street}, {addr.number} · {addr.neighborhood}
                          </p>
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          Sem endereço
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {addr ? currency.format(addr.deliveryFee) : "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {customer.active ? (
                          <Button
                            type="button"
                            variant="link"
                            className="h-auto p-0"
                            onClick={() => openEditModal(customer.id)}
                          >
                            Editar
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="link"
                          disabled={togglingCustomerId === customer.id}
                          className={
                            customer.active
                              ? "h-auto p-0 text-destructive"
                              : "h-auto p-0 text-emerald-700"
                          }
                          onClick={() => handleToggleActive(customer)}
                        >
                          {togglingCustomerId === customer.id
                            ? "Aguarde..."
                            : customer.active
                              ? "Desativar"
                              : "Ativar"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        <div className="border-t px-4">
          <ListPagination
            page={result?.page ?? page}
            pageCount={result?.pageCount ?? 1}
            total={result?.total ?? 0}
            pageSize={result?.pageSize ?? pageSize}
            isLoading={query.isFetching}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      </section>

      {bulkModalOpen && (
        <BulkDeliveryFeeModal
          open
          onOpenChange={setBulkModalOpen}
          customerIds={Array.from(selectedIds)}
          onUpdated={handleFeesUpdated}
        />
      )}

      {modalOpen && (
        <CustomerFormModal
          open
          customerId={editingCustomerId}
          onOpenChange={setModalOpen}
        />
      )}
    </div>
  );
}