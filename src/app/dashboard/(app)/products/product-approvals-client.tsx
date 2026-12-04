"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ListPagination } from "@/components/data-table/list-pagination";
import { SortableHeader } from "@/components/data-table/sortable-header";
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
import {
  buildCategoryOptions,
  PRODUCT_TYPE_OPTIONS,
  ProductFilterSelect,
} from "./product-filter-select";
import { ProductFormModal } from "./product-form-modal";
import { ProductNomenclatureGuide } from "./product-nomenclature-guide";
import {
  countDraftProductsAction,
  getFirstDraftProductIdAction,
  listDraftProductsAction,
} from "./actions";

type ReviewSortDir = "asc" | "desc";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const typeLabels: Record<string, string> = {
  STANDARD: "Comum",
  SUPPLY: "Insumo",
  FRACTIONAL: "Dose",
  COMBO: "Combo",
};

type ProductApprovalsClientProps = {
  categories?: { id: string; name: string }[];
};

export function ProductApprovalsClient({
  categories = [],
}: ProductApprovalsClientProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [reviewingProductId, setReviewingProductId] = useState<string | null>(
    null,
  );
  const [reviewSortDir, setReviewSortDir] = useState<ReviewSortDir>("asc");
  const [categoryId, setCategoryId] = useState("ALL");
  const [productType, setProductType] = useState("ALL");
  const categoryOptions = useMemo(
    () => buildCategoryOptions(categories),
    [categories],
  );

  const {
    search,
    page,
    sortBy,
    sortDir,
    debouncedSearch,
    setPage,
    toggleSort,
    onSearchChange,
    pageSize,
    setPageSize,
    resetPageAnd,
  } = usePaginatedListState({
    sortBy: "name",
    sortDir: "asc",
    pageSize: 20,
  });

  const hasActiveFilters = categoryId !== "ALL" || productType !== "ALL";

  const filters = useMemo(
    () => ({
      search: debouncedSearch,
      page,
      pageSize,
      sortBy,
      sortDir,
      categoryId: categoryId === "ALL" ? undefined : categoryId,
      productType: productType as
        | "ALL"
        | "STANDARD"
        | "SUPPLY"
        | "FRACTIONAL"
        | "COMBO",
    }),
    [debouncedSearch, page, pageSize, sortBy, sortDir, categoryId, productType],
  );

  const countQuery = useQuery({
    queryKey: ["product-drafts-count"],
    queryFn: () => countDraftProductsAction(),
  });

  const draftsQuery = useQuery({
    queryKey: ["product-drafts", filters],
    queryFn: () => listDraftProductsAction(filters),
    placeholderData: keepPreviousData,
  });

  const result = draftsQuery.data;
  const items = result?.items ?? [];
  const pendingCount = countQuery.data ?? result?.total ?? 0;

  function openReview(productId: string, sortDir: ReviewSortDir = "asc") {
    setReviewSortDir(sortDir);
    setReviewingProductId(productId);
    setModalOpen(true);
  }

  async function openNextReview(sortDir: ReviewSortDir) {
    const firstId = await getFirstDraftProductIdAction(null, sortDir);
    if (!firstId) {
      return;
    }
    openReview(firstId, sortDir);
  }

  function handleModalOpenChange(open: boolean) {
    setModalOpen(open);
    if (!open) {
      setReviewingProductId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Aprovação de rascunhos
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Revise cada produto no modal, salve para liberar à venda e siga para
            o próximo. Com duas pessoas, uma usa A→Z e a outra Z→A.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <p className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900">
            {pendingCount} pendente{pendingCount === 1 ? "" : "s"}
          </p>
          <Button
            type="button"
            className="bg-emerald-600 hover:bg-emerald-700"
            disabled={pendingCount === 0}
            onClick={() => {
              void openNextReview("asc");
            }}
          >
            Revisar A→Z
          </Button>
          <Button
            type="button"
            className="bg-emerald-600 hover:bg-emerald-700"
            disabled={pendingCount === 0}
            onClick={() => {
              void openNextReview("desc");
            }}
          >
            Revisar Z→A
          </Button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar rascunho por nome, código ou categoria..."
              className="max-w-md"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ProductFilterSelect
              ariaLabel="Categoria"
              placeholder="Categoria"
              value={categoryId}
              options={categoryOptions}
              onChange={(value) => resetPageAnd(() => setCategoryId(value))}
            />
            <ProductFilterSelect
              ariaLabel="Tipo de produto"
              placeholder="Tipo"
              value={productType}
              options={PRODUCT_TYPE_OPTIONS}
              onChange={(value) => resetPageAnd(() => setProductType(value))}
            />

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  resetPageAnd(() => {
                    setCategoryId("ALL");
                    setProductType("ALL");
                  })
                }
              >
                Limpar filtros
              </Button>
            ) : null}
          </div>

          {draftsQuery.isFetching ? (
            <p className="text-xs text-muted-foreground">Atualizando lista...</p>
          ) : null}

          <section className="overflow-hidden rounded-xl border bg-card">
            {items.length === 0 ? (
              <div className="p-12 text-center">
                <h3 className="font-semibold">Sem produtos para aprovação</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  {debouncedSearch || hasActiveFilters
                    ? "Tente outro termo de busca ou ajuste os filtros."
                    : "Quando os produtos forem importados como rascunho, eles aparecerão aqui."}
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
                    <TableHead>Código</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Venda</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((product) => (
                    <TableRow key={product.id}>
                      <TableCell>
                        <p className="font-semibold">{product.name}</p>
                      </TableCell>
                      <TableCell>{product.code}</TableCell>
                      <TableCell>{product.categoryName}</TableCell>
                      <TableCell>
                        {typeLabels[product.type] ?? product.type}
                      </TableCell>
                      <TableCell className="font-semibold">
                        {currency.format(product.salePrice)}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="link"
                          className="h-auto p-0"
                          onClick={() => openReview(product.id)}
                        >
                          Revisar
                        </Button>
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
                pageSize={result?.pageSize ?? pageSize}
                isLoading={draftsQuery.isFetching}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>
          </section>
        </div>

        <aside>
          <ProductNomenclatureGuide compact />
        </aside>
      </div>

      <ProductFormModal
        open={modalOpen}
        productId={reviewingProductId}
        onOpenChange={handleModalOpenChange}
        mode="approval"
        reviewSortDir={reviewSortDir}
        onProductIdChange={setReviewingProductId}
      />
    </div>
  );
}
