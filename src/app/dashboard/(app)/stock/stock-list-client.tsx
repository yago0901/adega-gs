"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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
import type { StockListItem } from "@/modules/stock/list";
import {
  buildCategoryOptions,
  PRODUCT_TYPE_OPTIONS,
  ProductFilterSelect,
  type FilterOption,
} from "../products/product-filter-select";
import {
  listStockItemsAction,
  openCommercialPackaging,
  openStockBottle,
} from "./actions";

type StockListClientProps = {
  initial: PaginatedResult<StockListItem>;
  categories: { id: string; name: string }[];
};

type StockFilters = {
  status: "ACTIVE" | "INACTIVE" | "ALL";
  categoryId: string;
  productType: "ALL" | "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";
  stockStatus: "ALL" | "LOW" | "OK" | "ZERO" | "NONE";
  packaging: "ALL" | "SELF" | "COMMERCIAL" | "LOOSE";
  image: "ALL" | "WITH" | "WITHOUT";
  price: "ALL" | "ZERO";
};

const defaultFilters: StockFilters = {
  status: "ACTIVE",
  categoryId: "ALL",
  productType: "ALL",
  stockStatus: "ALL",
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

function formatQuantity(value: number) {
  return value.toLocaleString("pt-BR", {
    maximumFractionDigits: 3,
  });
}

function getUnitLabel(unit: string) {
  switch (unit) {
    case "ML":
      return "ml";
    case "GRAM":
      return "g";
    default:
      return "un.";
  }
}

function getProductTypeLabel(type: StockListItem["productType"]) {
  switch (type) {
    case "FRACTIONAL":
      return "Dose";
    case "COMBO":
      return "Combo";
    case "SUPPLY":
      return "Insumo";
    default:
      return "Produto";
  }
}

export function StockListClient({
  initial,
  categories,
}: StockListClientProps) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [stockFilters, setStockFilters] =
    useState<StockFilters>(defaultFilters);
  const categoryOptions = useMemo(
    () => buildCategoryOptions(categories),
    [categories],
  );
  const hasActiveFilters = (
    Object.keys(defaultFilters) as (keyof StockFilters)[]
  ).some((key) => stockFilters[key] !== defaultFilters[key]);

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
    sortBy: "name",
    sortDir: "asc",
    pageSize: 20,
  });

  async function refreshStockAfterMutation(
    action: (formData: FormData) => Promise<void>,
    formData: FormData,
  ) {
    await action(formData);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["stock-items"] }),
      queryClient.invalidateQueries({ queryKey: ["stock-movements"] }),
    ]);
    router.refresh();
  }

  function updateFilter<K extends keyof StockFilters>(
    key: K,
    value: string,
  ) {
    resetPageAnd(() =>
      setStockFilters((current) => ({
        ...current,
        [key]: value as StockFilters[K],
      })),
    );
  }

  function clearFilters() {
    resetPageAnd(() => setStockFilters(defaultFilters));
  }

  const filters = useMemo(
    () => ({
      search: debouncedSearch,
      page,
      pageSize,
      sortBy,
      sortDir,
      ...stockFilters,
    }),
    [debouncedSearch, page, pageSize, sortBy, sortDir, stockFilters],
  );

  const query = useQuery({
    queryKey: ["stock-items", filters],
    queryFn: () => listStockItemsAction(filters),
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
  });

  const result = query.data;
  const items = result?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Buscar por nome, código, código de barras, categoria, tipo..."
          className="max-w-md"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <ProductFilterSelect
          ariaLabel="Situação do produto"
          placeholder="Situação"
          value={stockFilters.status}
          options={STATUS_OPTIONS}
          onChange={(value) => updateFilter("status", value)}
        />
        <ProductFilterSelect
          ariaLabel="Categoria"
          placeholder="Categoria"
          value={stockFilters.categoryId}
          options={categoryOptions}
          onChange={(value) => updateFilter("categoryId", value)}
        />
        <ProductFilterSelect
          ariaLabel="Tipo de produto"
          placeholder="Tipo"
          value={stockFilters.productType}
          options={PRODUCT_TYPE_OPTIONS}
          onChange={(value) => updateFilter("productType", value)}
        />
        <ProductFilterSelect
          ariaLabel="Situação do estoque"
          placeholder="Estoque"
          className="w-[210px]"
          value={stockFilters.stockStatus}
          options={STOCK_LEVEL_OPTIONS}
          onChange={(value) => updateFilter("stockStatus", value)}
        />
        <ProductFilterSelect
          ariaLabel="Tipo de embalagem"
          placeholder="Embalagem"
          className="w-[210px]"
          value={stockFilters.packaging}
          options={PACKAGING_OPTIONS}
          onChange={(value) => updateFilter("packaging", value)}
        />
        <ProductFilterSelect
          ariaLabel="Foto do produto"
          placeholder="Foto"
          value={stockFilters.image}
          options={IMAGE_OPTIONS}
          onChange={(value) => updateFilter("image", value)}
        />
        <ProductFilterSelect
          ariaLabel="Preço de venda"
          placeholder="Preço"
          value={stockFilters.price}
          options={PRICE_OPTIONS}
          onChange={(value) => updateFilter("price", value)}
        />

        {hasActiveFilters ? (
          <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
            Limpar filtros
          </Button>
        ) : null}
      </div>

      {query.isFetching && (
        <p className="text-xs text-muted-foreground">Atualizando lista...</p>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 p-5">
          <h2 className="font-bold">Itens em estoque</h2>
          <p className="mt-1 text-sm text-slate-500">
            Embalagens fechadas e quantidades abertas são exibidas separadamente.
            Doses e combos não possuem estoque próprio.
          </p>
        </div>

        {items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {search || hasActiveFilters
              ? "Nenhum item encontrado com os filtros atuais."
              : "Nenhum item de estoque cadastrado."}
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
                    label="Categoria"
                    column="category"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>
                  <SortableHeader
                    label="Fechados"
                    column="stock"
                    sortBy={sortBy}
                    sortDir={sortDir}
                    onSort={toggleSort}
                  />
                </TableHead>
                <TableHead>Disponível aberto</TableHead>
                <TableHead>Mínimo</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((product) => (
                <TableRow key={product.id}>
                  <TableCell>
                    <p className="font-semibold">
                      {product.name}
                      {!product.active && (
                        <Badge variant="secondary" className="ml-2">
                          Desativado
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {product.code} · {getProductTypeLabel(product.productType)}
                    </p>
                  </TableCell>
                  <TableCell>{product.categoryName}</TableCell>
                  <TableCell>
                    {product.closedQuantity > 0
                      ? `${formatQuantity(product.closedQuantity)} un.`
                      : "—"}
                  </TableCell>
                  <TableCell className="font-semibold">
                    {product.productType === "FRACTIONAL" ||
                    product.productType === "COMBO"
                      ? "—"
                      : product.openQuantity > 0
                      ? `${formatQuantity(product.openQuantity)} ${getUnitLabel(product.unit)}`
                      : product.closedQuantity > 0
                        ? "—"
                        : `${formatQuantity(0)} ${getUnitLabel(product.unit)}`}
                  </TableCell>
                  <TableCell>
                    {product.productType === "FRACTIONAL" ||
                    product.productType === "COMBO"
                      ? "—"
                      : `${formatQuantity(product.minStock)} ${getUnitLabel(product.unit)}`}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        product.productType === "FRACTIONAL" ||
                        product.productType === "COMBO"
                          ? "secondary"
                          : product.isLow
                            ? "destructive"
                            : "default"
                      }
                      className={
                        product.productType !== "FRACTIONAL" &&
                        product.productType !== "COMBO" &&
                        product.isLow
                          ? ""
                          : "bg-emerald-50 text-emerald-700 hover:bg-emerald-50"
                      }
                    >
                      {product.productType === "FRACTIONAL" ||
                      product.productType === "COMBO"
                        ? "Sem estoque próprio"
                        : product.isLow
                          ? "Estoque baixo"
                          : "Normal"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-3">
                      {product.canOpenPackaging && (
                        <form
                          action={(formData) =>
                            refreshStockAfterMutation(
                              openCommercialPackaging,
                              formData,
                            )
                          }
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="hidden"
                            name="productId"
                            value={product.id}
                          />
                          <input
                            type="number"
                            name="quantity"
                            min="1"
                            step="1"
                            defaultValue="1"
                            required
                            aria-label={`Quantidade de embalagens para abrir de ${product.name}`}
                            className="w-16 rounded border border-slate-300 p-1.5"
                          />
                          <button
                            type="submit"
                            className="font-semibold text-blue-700 hover:underline"
                          >
                            Abrir embalagem(ns)
                          </button>
                        </form>
                      )}

                      {product.canOpenBottle && (
                        <form
                          action={(formData) =>
                            refreshStockAfterMutation(
                              openStockBottle,
                              formData,
                            )
                          }
                          className="flex flex-wrap items-center gap-2"
                        >
                          <input
                            type="hidden"
                            name="productId"
                            value={product.id}
                          />
                          <input
                            type="number"
                            name="quantity"
                            min="1"
                            step="1"
                            defaultValue="1"
                            required
                            aria-label={`Quantidade de garrafas para abrir de ${product.name}`}
                            className="w-16 rounded border border-slate-300 p-1.5"
                          />
                          <button
                            type="submit"
                            className="font-semibold text-purple-700 hover:underline"
                          >
                            Abrir garrafa(s)
                          </button>
                        </form>
                      )}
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
    </div>
  );
}