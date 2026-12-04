"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { useDebouncedValue } from "@/hooks/use-debounced-value";

import { searchProductsForFormLinkAction } from "./actions";
import type { ProductFormLinkSearchKind } from "./searchable-product-select";

export type MultiSelectProduct = {
  id: string;
  name: string;
};

type Props = {
  label: string;
  selected: MultiSelectProduct[];
  onChange: (next: MultiSelectProduct[]) => void;
  kind?: ProductFormLinkSearchKind;
  localOptions?: MultiSelectProduct[];
  excludeProductId?: string;
  placeholder?: string;
  hint?: string;
};

export function SearchableProductMultiSelect({
  label,
  selected,
  onChange,
  kind = "combo",
  localOptions,
  excludeProductId,
  placeholder = "Digite para buscar produtos...",
  hint,
}: Props) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const debouncedSearch = useDebouncedValue(query, 250);
  const isLocal = Boolean(localOptions);
  const term = (isLocal ? query : debouncedSearch).trim();
  const canSearch = term.length >= 1;

  const productsQuery = useQuery({
    queryKey: [
      "product-form-link-search",
      kind,
      term,
      excludeProductId ?? null,
    ],
    queryFn: () =>
      searchProductsForFormLinkAction({
        kind,
        search: term,
        excludeProductId,
      }),
    enabled: !isLocal && isOpen && canSearch,
  });

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  const selectedIds = new Set(selected.map((product) => product.id));

  const sourceResults: MultiSelectProduct[] = localOptions
    ? localOptions
        .filter(
          (option) =>
            !term || option.name.toLowerCase().includes(term.toLowerCase()),
        )
        .slice(0, 50)
    : (productsQuery.data ?? []);

  const results = sourceResults.filter(
    (product) => !selectedIds.has(product.id),
  );

  const isSearching =
    !isLocal && (productsQuery.isLoading || productsQuery.isFetching);

  function addProduct(product: MultiSelectProduct) {
    if (selectedIds.has(product.id)) return;
    onChange([...selected, { id: product.id, name: product.name }]);
  }

  function addAllResults() {
    onChange([
      ...selected,
      ...results.map((product) => ({ id: product.id, name: product.name })),
    ]);
  }

  function removeProduct(productId: string) {
    onChange(selected.filter((product) => product.id !== productId));
  }

  return (
    <div ref={rootRef} className="relative">
      <label className="block text-sm font-medium">
        {label}
        <input
          type="search"
          value={query}
          autoComplete="off"
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
          }}
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
        />
      </label>

      {selected.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {selected.map((product) => (
            <span
              key={product.id}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-900"
            >
              {product.name}
              <button
                type="button"
                onClick={() => removeProduct(product.id)}
                aria-label={`Remover ${product.name}`}
                className="rounded-full px-1 text-emerald-800 hover:bg-emerald-200"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-xs text-amber-700">
          Nenhum item selecionado.
        </p>
      )}

      {isOpen ? (
        <div className="absolute z-20 mt-1 flex max-h-64 w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          {!canSearch ? (
            <p className="px-3 py-2 text-sm text-slate-500">
              Digite ao menos 1 letra para buscar.
            </p>
          ) : isSearching ? (
            <p className="px-3 py-2 text-sm text-slate-500">Buscando...</p>
          ) : results.length > 0 ? (
            <>
              <button
                type="button"
                onClick={addAllResults}
                className="shrink-0 border-b border-slate-100 px-3 py-2 text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50"
              >
                Adicionar todos os resultados ({results.length})
              </button>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {results.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addProduct(product)}
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-emerald-50"
                  >
                    {product.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="px-3 py-2 text-sm text-slate-500">
              Nenhum item encontrado.
            </p>
          )}
        </div>
      ) : null}

      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
