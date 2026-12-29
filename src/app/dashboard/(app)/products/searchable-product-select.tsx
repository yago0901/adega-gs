"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { matchesSearch } from "@/lib/search-text";

import { searchProductsForFormLinkAction } from "./actions";

export type ProductFormLinkSearchKind =
  | "packaging-parent"
  | "packaging-child"
  | "combo";

type Props = {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  kind?: ProductFormLinkSearchKind;
  /** Lista local (ex.: ingredientes do estoque). Filtra no navegador, sem consulta ao servidor. */
  localOptions?: { id: string; name: string }[];
  excludeProductId?: string;
  /** Nome do produto já selecionado (edição / valor inicial). */
  initialLabel?: string;
  placeholder?: string;
  /** Se definido, permite limpar a seleção com esta opção no topo da lista. */
  emptyOptionLabel?: string;
  required?: boolean;
  hint?: string;
};

export function SearchableProductSelect({
  name,
  label,
  value,
  onChange,
  kind = "combo",
  localOptions,
  excludeProductId,
  initialLabel = "",
  placeholder = "Digite para buscar produto...",
  emptyOptionLabel,
  required = false,
  hint,
}: Props) {
  const [query, setQuery] = useState(initialLabel);
  const [selectedName, setSelectedName] = useState(initialLabel);
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const debouncedSearch = useDebouncedValue(query, 250);

  const typedTerm =
    value && query.trim().toLowerCase() === selectedName.trim().toLowerCase()
      ? ""
      : (localOptions ? query : debouncedSearch).trim();

  const canSearch = typedTerm.length >= 1;

  const productsQuery = useQuery({
    queryKey: [
      "product-form-link-search",
      kind,
      typedTerm,
      excludeProductId ?? null,
    ],
    queryFn: () =>
      searchProductsForFormLinkAction({
        kind,
        search: typedTerm,
        excludeProductId,
      }),
    enabled: !localOptions && isOpen && canSearch,
  });

  // Sincroniza o texto exibido quando `value`/`initialLabel` mudam por fora
  // (ex.: limpar a seleção ou abrir a edição), ajustando o estado durante o render.
  const [syncedProps, setSyncedProps] = useState<{
    value: string;
    initialLabel: string;
  } | null>(null);

  if (
    syncedProps === null ||
    syncedProps.value !== value ||
    syncedProps.initialLabel !== initialLabel
  ) {
    setSyncedProps({ value, initialLabel });

    if (!value) {
      setSelectedName("");
      setQuery("");
    } else if (initialLabel) {
      setSelectedName(initialLabel);
      setQuery(initialLabel);
    }
  }

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery(value ? selectedName : "");
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [selectedName, value]);

  function selectOption(option: { id: string; name: string }) {
    onChange(option.id);
    setSelectedName(option.name);
    setQuery(option.name);
    setIsOpen(false);
  }

  function clearSelection() {
    onChange("");
    setSelectedName("");
    setQuery("");
    setIsOpen(false);
  }

  const results = localOptions
    ? localOptions
        .filter((option) => matchesSearch(typedTerm, option.name))
        .slice(0, 50)
    : (productsQuery.data ?? []);
  const isSearching =
    !localOptions && (productsQuery.isLoading || productsQuery.isFetching);

  return (
    <div ref={rootRef} className="relative">
      <label className="block text-sm font-medium">
        {label}
        <input
          type="search"
          value={query}
          autoComplete="off"
          placeholder={placeholder}
          required={required && !value}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            const next = event.target.value;
            setQuery(next);
            setIsOpen(true);

            if (
              value &&
              next.trim().toLowerCase() !== selectedName.trim().toLowerCase()
            ) {
              onChange("");
              setSelectedName("");
            }
          }}
          className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
        />
      </label>

      <input type="hidden" name={name} value={value} required={required} />

      {isOpen ? (
        <div className="absolute z-20 mt-1 flex h-56 w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          {emptyOptionLabel ? (
            <button
              type="button"
              onClick={clearSelection}
              className="shrink-0 border-b border-slate-100 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-50"
            >
              {emptyOptionLabel}
            </button>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {!canSearch ? (
              <p className="px-3 py-2 text-sm text-slate-500">
                Digite ao menos 1 letra para buscar.
              </p>
            ) : isSearching ? (
              <p className="px-3 py-2 text-sm text-slate-500">Buscando...</p>
            ) : results.length > 0 ? (
              results.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => selectOption(option)}
                  className={`block w-full px-3 py-2 text-left text-sm hover:bg-emerald-50 ${
                    option.id === value ? "bg-emerald-50 font-medium" : ""
                  }`}
                >
                  {option.name}
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-sm text-slate-500">
                Nenhum produto encontrado.
              </p>
            )}
          </div>
        </div>
      ) : null}

      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
