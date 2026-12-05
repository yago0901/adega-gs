"use client";

import { useEffect, useId, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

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
  const [activeIndex, setActiveIndex] = useState(-1);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const baseId = useId();
  const inputId = `${baseId}-input`;
  const listboxId = `${baseId}-listbox`;
  const optionId = (index: number) => `${baseId}-option-${index}`;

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
    placeholderData: keepPreviousData,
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

  useEffect(() => {
    setActiveIndex(-1);
  }, [term, results.length]);

  useEffect(() => {
    if (activeIndex < 0) return;
    const el = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  function addProduct(product: MultiSelectProduct) {
    if (selectedIds.has(product.id)) return;
    onChange([...selected, { id: product.id, name: product.name }]);
  }

  function addAllResults() {
    onChange([
      ...selected,
      ...results.map((product) => ({ id: product.id, name: product.name })),
    ]);
    setActiveIndex(-1);
  }

  function removeProduct(productId: string) {
    onChange(selected.filter((product) => product.id !== productId));
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setIsOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (event.key === "Backspace" && query === "" && selected.length > 0) {
      event.preventDefault();
      removeProduct(selected[selected.length - 1].id);
      return;
    }

    if (!isOpen) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (results.length === 0) return;
      setActiveIndex((prev) => (prev + 1) % results.length);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (results.length === 0) return;
      setActiveIndex((prev) =>
        prev <= 0 ? results.length - 1 : prev - 1,
      );
      return;
    }

    if (event.key === "Enter" && activeIndex >= 0 && results[activeIndex]) {
      event.preventDefault();
      addProduct(results[activeIndex]);
    }
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-2">
      {/* PARTE 1 e 2: INPUT E DROPDOWN */}
      <div className="relative">
        <label htmlFor={inputId} className="mb-2 block text-sm font-medium">
          {label}
        </label>

        <input
          id={inputId}
          ref={inputRef}
          type="search"
          value={query}
          autoComplete="off"
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          className="w-full rounded-lg border border-slate-300 bg-white p-3"
        />

        {/* PARTE 3: DROPDOWN FLUTUANTE */}
        {isOpen ? (
          <div className="absolute left-0 right-0 top-full z-50 mt-1 flex max-h-[min(400px,60vh)] flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
            {!canSearch ? (
              <p className="px-3 py-2 text-sm text-slate-500">
                Digite ao menos 1 letra para buscar.
              </p>
            ) : isSearching && results.length === 0 ? (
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

                <div
                  ref={listRef}
                  id={listboxId}
                  role="listbox"
                  className="overflow-y-auto overscroll-contain"
                  style={{ maxHeight: "300px" }}
                >
                  {results.map((product, index) => (
                    <button
                      key={product.id}
                      id={optionId(index)}
                      data-index={index}
                      type="button"
                      role="option"
                      aria-selected={activeIndex === index}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => addProduct(product)}
                      className={
                        "block w-full px-3 py-2 text-left text-sm " +
                        (activeIndex === index
                          ? "bg-emerald-50"
                          : "hover:bg-emerald-50")
                      }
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
      </div>

      {/* PARTE 4: PRODUTOS SELECIONADOS */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between px-1">
          <span className="text-sm font-medium text-slate-700">
            Selecionados ({selected.length})
          </span>
          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-sm font-medium text-rose-600 hover:text-rose-700"
            >
              Limpar todos
            </button>
          )}
        </div>

        <div className="max-h-60 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-slate-50 p-3">
          {selected.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {selected.map((product) => (
                <span
                  key={product.id}
                  className="inline-flex max-w-full items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-medium text-emerald-900"
                >
                  <span className="truncate">{product.name}</span>
                  <button
                    type="button"
                    onClick={() => removeProduct(product.id)}
                    aria-label={`Remover ${product.name}`}
                    className="shrink-0 rounded-full px-1 text-emerald-800 hover:bg-emerald-200"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-amber-700">
              Nenhum item selecionado.
            </p>
          )}
        </div>
      </div>

      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}