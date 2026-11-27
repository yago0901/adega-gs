"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ListPagination } from "@/components/data-table/list-pagination";
import { SortableHeader } from "@/components/data-table/sortable-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import type { ProductListItem } from "@/modules/products/list";
import { ProductApprovalsClient } from "./product-approvals-client";
import { ProductFormModal } from "./product-form-modal";
import {
  countDraftProductsAction,
  deactivateProduct,
  listProductsAction,
} from "./actions";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

type ProductsView = "CATALOG" | "APPROVALS";

type ProductsListClientProps = {
  initial: PaginatedResult<ProductListItem>;
  initialDraftCount?: number;
};

export function ProductsListClient({
  initial,
  initialDraftCount = 0,
}: ProductsListClientProps) {
  const [activeView, setActiveView] = useState<ProductsView>("CATALOG");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);

  function openCreateModal() {
    setEditingProductId(null);
    setModalOpen(true);
  }

  function openEditModal(productId: string) {
    setEditingProductId(productId);
    setModalOpen(true);
  }

  const draftCountQuery = useQuery({
    queryKey: ["product-drafts-count"],
    queryFn: () => countDraftProductsAction(),
    initialData: initialDraftCount,
  });

  const {
    search,
    page,
    sortBy,
    sortDir,
    filters,
    debouncedSearch,
    setPage,
    toggleSort,
    onSearchChange,
  } = usePaginatedListState({
    sortBy: "name",
    sortDir: "asc",
    pageSize: 20,
  });

  const query = useQuery({
    queryKey: ["products", filters],
    queryFn: () => listProductsAction(filters),
    initialData:
      page === 1 &&
      !debouncedSearch &&
      sortBy === "name" &&
      sortDir === "asc"
        ? initial
        : undefined,
    placeholderData: keepPreviousData,
    enabled: activeView === "CATALOG",
  });

  const result = query.data;
  const items = result?.items ?? [];
  const draftCount = draftCountQuery.data ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <a
            href="/dashboard"
            className="text-sm text-emerald-700 hover:underline"
          >
            ← Dashboard
          </a>
          <h1 className="mt-3 text-2xl font-bold">Produtos</h1>
          <p className="mt-1 text-sm text-slate-500">
            {activeView === "CATALOG"
              ? "Cadastro e consulta do catálogo da adega."
              : "Conferência de rascunhos antes de liberar à venda."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveView("CATALOG")}
              className={`rounded-md px-4 py-2 text-sm font-medium transition ${
                activeView === "CATALOG"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Catálogo
            </button>
            <button
              type="button"
              onClick={() => setActiveView("APPROVALS")}
              className={`rounded-md px-4 py-2 text-sm font-medium transition ${
                activeView === "APPROVALS"
                  ? "bg-emerald-600 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Aprovações
              {draftCount > 0 ? (
                <span
                  className={`ml-2 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    activeView === "APPROVALS"
                      ? "bg-white/20 text-white"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {draftCount}
                </span>
              ) : null}
            </button>
          </nav>

          {activeView === "CATALOG" ? (
            <button
              type="button"
              onClick={openCreateModal}
              className="rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              + Novo produto
            </button>
          ) : null}
        </div>
      </div>

      {activeView === "APPROVALS" ? (
        <ProductApprovalsClient />
      ) : (
        <>
          <Input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Buscar por nome, código ou categoria..."
            className="max-w-md"
          />

          {query.isFetching && (
            <p className="text-xs text-muted-foreground">
              Atualizando lista...
            </p>
          )}

          <section className="overflow-hidden rounded-xl border bg-card">
            {items.length === 0 ? (
              <div className="p-12 text-center">
                <h2 className="font-semibold">Nenhum produto encontrado</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {search
                    ? "Tente outro termo de busca."
                    : "Comece cadastrando o primeiro produto da adega."}
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <SortableHeader
                        label="Produto"
                        column="name"
                        sortBy={sortBy}
                        sortDir={sortDir}
                        onSort={toggleSort}
                      />
                    </TableHead>
                    <TableHead>
                      <SortableHeader
                        label="Código"
                        column="code"
                        sortBy={sortBy}
                        sortDir={sortDir}
                        onSort={toggleSort}
                      />
                    </TableHead>
                    <TableHead>
                      <SortableHeader
                        label="Categoria"
                        column="category"
                        sortBy={sortBy}
                        sortDir={sortDir}
                        onSort={toggleSort}
                      />
                    </TableHead>
                    <TableHead>Estoque</TableHead>
                    <TableHead>
                      <SortableHeader
                        label="Venda"
                        column="salePrice"
                        sortBy={sortBy}
                        sortDir={sortDir}
                        onSort={toggleSort}
                      />
                    </TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((product) => (
                    <TableRow key={product.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {product.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={product.imageUrl}
                              alt=""
                              className="h-10 w-10 rounded-md object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-muted text-[10px] font-semibold text-muted-foreground">
                              {product.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="font-semibold">{product.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {product.type}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{product.code}</TableCell>
                      <TableCell>{product.categoryName}</TableCell>
                      <TableCell>
                        {product.hasStockItem ? (
                          <Badge
                            variant={product.isLow ? "destructive" : "default"}
                          >
                            {product.stockQuantity} {product.unit}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            Não vinculado
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="font-semibold">
                        {currency.format(product.salePrice)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="link"
                            className="h-auto p-0"
                            onClick={() => openEditModal(product.id)}
                          >
                            Editar
                          </Button>
                          <form
                            action={deactivateProduct.bind(null, product.id)}
                          >
                            <Button
                              type="submit"
                              variant="link"
                              className="h-auto p-0 text-destructive"
                            >
                              Desativar
                            </Button>
                          </form>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <div className="border-t px-4">
              <ListPagination
                page={result?.page ?? page}
                pageCount={result?.pageCount ?? 1}
                total={result?.total ?? 0}
                pageSize={result?.pageSize ?? 20}
                isLoading={query.isFetching}
                onPageChange={setPage}
              />
            </div>
          </section>
        </>
      )}

      <ProductFormModal
        open={modalOpen}
        productId={editingProductId}
        onOpenChange={setModalOpen}
      />
    </div>
  );
}