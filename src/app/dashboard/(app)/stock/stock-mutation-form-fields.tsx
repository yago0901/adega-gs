"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { useDebouncedValue } from "@/hooks/use-debounced-value";

import { searchStockMutationProductsAction } from "./actions";

export type StockMutationProductOption = {
  id: string;
  name: string;
  optionLabel: string;
  canChooseBalanceTarget: boolean;
  packagingName: string | null;
  unitLabel: string;
};

type StockMutationFormFieldsProps = {
  quantityLabel: string;
  quantityMin?: number;
  quantityStep?: string;
  reasonPlaceholder: string;
};

export function StockMutationFormFields({
  quantityLabel,
  quantityMin = 1,
  quantityStep = "1",
  reasonPlaceholder,
}: StockMutationFormFieldsProps) {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [selected, setSelected] = useState<StockMutationProductOption | null>(
    null,
  );
  const [stockTarget, setStockTarget] = useState<"PACKAGING" | "OPEN">(
    "PACKAGING",
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const debouncedSearch = useDebouncedValue(search, 250);

  const productsQuery = useQuery({
    queryKey: ["stock-mutation-products", debouncedSearch],
    queryFn: () => searchStockMutationProductsAction(debouncedSearch),
    enabled: isOpen,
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

  function selectProduct(product: StockMutationProductOption) {
    setSelected(product);
    setSearch(product.name);
    setIsOpen(false);
    setStockTarget("PACKAGING");
  }

  function clearSelection() {
    setSelected(null);
    setSearch("");
    setStockTarget("PACKAGING");
  }

  const quantityHint = selected?.canChooseBalanceTarget
    ? stockTarget === "PACKAGING"
      ? "Quantidade em garrafas"
      : "Quantidade em ml"
    : quantityLabel;

  return (
    <>
      <div ref={rootRef} className="relative">
        <label className="block text-sm font-medium">
          Produto
          <input
            type="search"
            value={search}
            autoComplete="off"
            placeholder="Digite para buscar produto..."
            onFocus={() => setIsOpen(true)}
            onChange={(event) => {
              const value = event.target.value;
              setSearch(value);
              setIsOpen(true);
              if (
                selected &&
                value.trim().toLowerCase() !== selected.name.toLowerCase()
              ) {
                setSelected(null);
              }
            }}
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
          />
        </label>

        <input type="hidden" name="productId" value={selected?.id ?? ""} />

        {isOpen ? (
          <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
            {productsQuery.isLoading ? (
              <p className="px-3 py-2 text-sm text-slate-500">Buscando...</p>
            ) : productsQuery.data && productsQuery.data.length > 0 ? (
              productsQuery.data.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => selectProduct(product)}
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-emerald-50"
                >
                  <span className="font-medium">{product.name}</span>
                  <span className="text-slate-500">{product.optionLabel}</span>
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-sm text-slate-500">
                Nenhum produto encontrado.
              </p>
            )}
          </div>
        ) : null}

        {selected ? (
          <button
            type="button"
            onClick={clearSelection}
            className="mt-1 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Limpar seleção
          </button>
        ) : (
          <p className="mt-1 text-xs text-slate-500">
            Selecione um produto da lista para continuar.
          </p>
        )}
      </div>

      {selected?.canChooseBalanceTarget ? (
        <label className="block text-sm font-medium">
          Tipo de quantidade
          <select
            name="stockTarget"
            value={stockTarget}
            onChange={(event) =>
              setStockTarget(event.target.value as "PACKAGING" | "OPEN")
            }
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
          >
            <option value="PACKAGING">
              Garrafa
              {selected.packagingName ? ` (${selected.packagingName})` : ""}
            </option>
            <option value="OPEN">ml (produto aberto)</option>
          </select>
        </label>
      ) : null}

      <label className="block text-sm font-medium">
        {quantityHint}
        <input
          name="quantity"
          type="number"
          min={quantityMin}
          step={quantityStep}
          required
          disabled={!selected}
          className="mt-2 w-full rounded-lg border border-slate-300 p-3 disabled:bg-slate-100"
        />
      </label>

      <label className="block text-sm font-medium">
        Justificativa
        <input
          name="reason"
          required
          minLength={3}
          disabled={!selected}
          placeholder={reasonPlaceholder}
          className="mt-2 w-full rounded-lg border border-slate-300 p-3 disabled:bg-slate-100"
        />
      </label>
    </>
  );
}
