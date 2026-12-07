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
import SignOutButton from "@/app/dashboard/sign-out-button";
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
  ProductListImage,
  ProductListItem,
  ProductListPackaging,
  ProductListPrice,
  ProductListStatus,
  ProductListStockLevel,
  ProductListType,
} from "@/modules/products/list";
import { ProductApprovalsClient } from "./product-approvals-client";
import {
  buildCategoryOptions,
  PRODUCT_TYPE_OPTIONS,
  ProductFilterSelect,
  type FilterOption,
} from "./product-filter-select";
import { ProductFormModal } from "./product-form-modal";
import {
  countDraftProductsAction,
  deactivateProduct,
  listProductsAction,
  reactivateProduct,
} from "./actions";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

type ProductsView = "CATALOG" | "APPROVALS";

type CatalogFilters = {
  status: ProductListStatus;
  categoryId: string;
  productType: ProductListType;
  stockLevel: ProductListStockLevel;
  packaging: ProductListPackaging;
  image: ProductListImage;
  price: ProductListPrice;
};

const defaultCatalogFilters: CatalogFilters = {
  status: "ACTIVE",
  categoryId: "ALL",
  productType: "ALL",
  stockLevel: "ALL",
  packaging: "ALL",
  image: "ALL",
  price: "ALL",
};

const STATUS_OPTIONS: FilterOption[] = [
  { value: "ACTIVE", label: "Ativos" },
  { value: "INACTIVE", label: "Desativados" },
  { value: "ALL", label: "Ativos e desativados" },
];

const STOCK_LEVEL_OPTIONS: FilterOption[] = [
  { value: "ALL", label: "Todo o estoque" },
  { value: "OK", label: "Estoque normal" },
  { value: "LOW", label: "Estoque baixo" },
  { value: "ZERO", label: "Sem estoque" },
  { value: "NONE", label: "Sem vínculo de estoque" },
];

const PACKAGING_OPTIONS: FilterOption[] = [
  { value: "ALL", label: "Todas as embalagens" },
  { value: "SELF", label: "Garrafa (abre em ml)" },
  { value: "COMMERCIAL", label: "Fardo / pacote" },
  { value: "LOOSE", label: "Unidade / solto" },
];

const IMAGE_OPTIONS: FilterOption[] = [
  { value: "ALL", label: "Com ou sem foto" },
  { value: "WITH", label: "Com foto" },
  { value: "WITHOUT", label: "Sem foto" },
];

const PRICE_OPTIONS: FilterOption[] = [
  { value: "ALL", label: "Todos os preços" },
  { value: "ZERO", label: "Preço zerado" },
];

type ProductsListClientProps = {
  initial: PaginatedResult<ProductListItem>;
  initialDraftCount?: number;
  categories?: { id: string; name: string }[];
};

export function ProductsListClient({
  initial,
  initialDraftCount = 0,
  categories = [],
}: ProductsListClientProps) {
  const queryClient = useQueryClient();
  const [activeView, setActiveView] = useState<ProductsView>("CATALOG");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilters>(
    defaultCatalogFilters,
  );
  const categoryOptions = useMemo(
    () => buildCategoryOptions(categories),
    [categories],
  );
  const [togglingProductId, setTogglingProductId] = useState<string | null>(
    null,
  );
  const [toggleError, setToggleError] = useState("");
  const [, startToggleTransition] = useTransition();

  function handleToggleActive(productId: string, isActive: boolean) {
    setToggleError("");
    setTogglingProductId(productId);

    startToggleTransition(async () => {
      const result = isActive
        ? await deactivateProduct(productId)
        : await reactivateProduct(productId);

      if (!result.success) {
        setToggleError(result.error);
        setTogglingProductId(null);
        return;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["product-drafts"] }),
        queryClient.invalidateQueries({ queryKey: ["product-drafts-count"] }),
        queryClient.invalidateQueries({ queryKey: ["stock-items"] }),
      ]);

      setTogglingProductId(null);
    });
  }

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

  function updateFilter<K extends keyof CatalogFilters>(
    key: K,
    value: string,
  ) {
    resetPageAnd(() =>
      setCatalogFilters((current) => ({
        ...current,
        [key]: value as CatalogFilters[K],
      })),
    );
  }

  const hasActiveFilters = (
    Object.keys(defaultCatalogFilters) as (keyof CatalogFilters)[]
  ).some((key) => catalogFilters[key] !== defaultCatalogFilters[key]);

  function clearFilters() {
    resetPageAnd(() => setCatalogFilters(defaultCatalogFilters));
  }

  const filters = useMemo(
    () => ({
      search: debouncedSearch,
      page,
      pageSize,
      sortBy,
      sortDir,
      status: catalogFilters.status,
      categoryId:
        catalogFilters.categoryId === "ALL"
          ? undefined
          : catalogFilters.categoryId,
      productType: catalogFilters.productType,
      stockLevel: catalogFilters.stockLevel,
      packaging: catalogFilters.packaging,
      image: catalogFilters.image,
      price: catalogFilters.price,
    }),
    [debouncedSearch, page, pageSize, sortBy, sortDir, catalogFilters],
  );

  const query = useQuery({
    queryKey: ["products", filters],
    queryFn: () => listProductsAction(filters),
    initialData:
      page === 1 &&
      pageSize === 20 &&
      !debouncedSearch &&
      !hasActiveFilters &&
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Produtos</h1>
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
            <div className="flex flex-wrap gap-2">
              <a
                href="/dashboard/products/additions"
                className="rounded-lg border border-emerald-700 px-5 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                Acréscimos
              </a>
              <button
                type="button"
                onClick={openCreateModal}
                className="rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                + Novo produto
              </button>
            </div>
          ) : null}

          <SignOutButton />
        </div>
      </div>

      {activeView === "APPROVALS" ? (
        <ProductApprovalsClient categories={categories} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Buscar por nome, código ou categoria..."
              className="max-w-md"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ProductFilterSelect
              ariaLabel="Situação do produto"
              placeholder="Situação"
              value={catalogFilters.status}
              options={STATUS_OPTIONS}
              onChange={(value) => updateFilter("status", value)}
            />
            <ProductFilterSelect
              ariaLabel="Categoria"
              placeholder="Categoria"
              value={catalogFilters.categoryId}
              options={categoryOptions}
              onChange={(value) => updateFilter("categoryId", value)}
            />
            <ProductFilterSelect
              ariaLabel="Tipo de produto"
              placeholder="Tipo"
              value={catalogFilters.productType}
              options={PRODUCT_TYPE_OPTIONS}
              onChange={(value) => updateFilter("productType", value)}
            />
            <ProductFilterSelect
              ariaLabel="Situação do estoque"
              placeholder="Estoque"
              className="w-[210px]"
              value={catalogFilters.stockLevel}
              options={STOCK_LEVEL_OPTIONS}
              onChange={(value) => updateFilter("stockLevel", value)}
            />
            <ProductFilterSelect
              ariaLabel="Tipo de embalagem"
              placeholder="Embalagem"
              className="w-[210px]"
              value={catalogFilters.packaging}
              options={PACKAGING_OPTIONS}
              onChange={(value) => updateFilter("packaging", value)}
            />
            <ProductFilterSelect
              ariaLabel="Foto do produto"
              placeholder="Foto"
              value={catalogFilters.image}
              options={IMAGE_OPTIONS}
              onChange={(value) => updateFilter("image", value)}
            />
            <ProductFilterSelect
              ariaLabel="Preço de venda"
              placeholder="Preço"
              value={catalogFilters.price}
              options={PRICE_OPTIONS}
              onChange={(value) => updateFilter("price", value)}
            />

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
              >
                Limpar filtros
              </Button>
            ) : null}
          </div>

          {toggleError ? (
            <p role="alert" className="text-sm text-destructive">
              {toggleError}
            </p>
          ) : null}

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
                  {search || hasActiveFilters
                    ? "Tente outro termo de busca ou ajuste os filtros."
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
                    <TableRow
                      key={product.id}
                      className={product.active ? undefined : "opacity-60"}
                    >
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
                            <p className="flex items-center gap-2 font-semibold">
                              {product.name}
                              {product.active ? null : (
                                <Badge variant="secondary">Desativado</Badge>
                              )}
                            </p>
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
                          {product.active ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0"
                              onClick={() => openEditModal(product.id)}
                            >
                              Editar
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            variant="link"
                            disabled={togglingProductId === product.id}
                            className={
                              product.active
                                ? "h-auto p-0 text-destructive"
                                : "h-auto p-0 text-emerald-700"
                            }
                            onClick={() =>
                              handleToggleActive(product.id, product.active)
                            }
                          >
                            {togglingProductId === product.id
                              ? "Aguarde..."
                              : product.active
                                ? "Desativar"
                                : "Reativar"}
                          </Button>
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
                pageSize={result?.pageSize ?? pageSize}
                isLoading={query.isFetching}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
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