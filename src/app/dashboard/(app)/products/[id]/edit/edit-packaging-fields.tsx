"use client";

import { useState } from "react";

import { SearchableProductSelect } from "../../searchable-product-select";

type ProductOption = {
  id: string;
  name: string;
};

type Props = {
  isSelfPackaging: boolean;
  products: ProductOption[];
  excludeProductId?: string;
  initialSources: {
    parentProductId: string;
    parentProductName: string;
    quantity: string;
  }[];
  initialChildProductId: string;
  initialChildQuantity: string;
};

type PackagingSource = Props["initialSources"][number] & { id: number };

export function EditPackagingFields({
  isSelfPackaging,
  products,
  excludeProductId,
  initialSources,
  initialChildProductId,
  initialChildQuantity,
}: Props) {
  const [sources, setSources] = useState<PackagingSource[]>(() =>
    initialSources.map((source, index) => ({ id: index, ...source })),
  );

  const [childProductId, setChildProductId] = useState(initialChildProductId);
  const [childQuantity, setChildQuantity] = useState(initialChildQuantity);

  const packagingMode = isSelfPackaging
    ? "SELF"
    : sources.some((source) => source.parentProductId) || childProductId
      ? "CHILD"
      : "NONE";

  function addSource() {
    setSources((current) => [
      ...current,
      {
        id: Date.now(),
        parentProductId: "",
        parentProductName: "",
        quantity: "",
      },
    ]);
  }

  if (isSelfPackaging) {
    return (
      <>
        <input type="hidden" name="packagingMode" value="SELF" />

        <div className="mt-4 rounded-lg border border-slate-200 p-4">
          <p className="text-sm font-semibold">Configuração de embalagem</p>
          <p className="mt-2 text-sm text-slate-600">
            Este produto possui embalagem própria (SELF). A estrutura dessa
            embalagem permanece protegida nesta edição.
          </p>
        </div>
      </>
    );
  }

  return (
    <div className="mt-4 rounded-lg border border-slate-200 p-4">
      <input type="hidden" name="packagingMode" value={packagingMode} />

      <p className="text-sm font-semibold">Configuração de embalagem</p>

      <div className="mt-4 space-y-4">
        <div>
          <p className="text-sm font-medium">Origens deste produto</p>
          <p className="mt-1 text-xs text-slate-500">
            Cada embalagem de origem pode gerar uma quantidade diferente.
          </p>
          <div className="mt-3 space-y-3">
            {sources.map((source, index) => (
              <div key={source.id} className="rounded-lg border p-3">
                <SearchableProductSelect
                  name="packagingParentProductId"
                  label={`Produto de origem ${index + 1}`}
                  kind="packaging-parent"
                  value={source.parentProductId}
                  excludeProductId={excludeProductId}
                  initialLabel={
                    products.find(
                      (item) => item.id === source.parentProductId,
                    )?.name ?? source.parentProductName
                  }
                  emptyOptionLabel="Selecione um produto de origem"
                  placeholder="Digite para buscar o produto de origem..."
                  onChange={(next) => {
                    const selected = products.find((item) => item.id === next);
                    setSources((current) =>
                      current.map((item) =>
                        item.id === source.id
                          ? {
                              ...item,
                              parentProductId: next,
                              parentProductName: selected?.name ?? "",
                              quantity: "",
                            }
                          : item,
                      ),
                    );
                  }}
                />
                <label className="mt-3 block text-sm font-medium">
                  Quantidade gerada ao abrir esta embalagem
                  <input
                    name="packagingParentQuantity"
                    type="number"
                    min="1"
                    step="1"
                    required={Boolean(source.parentProductId)}
                    value={source.quantity}
                    onChange={(event) =>
                      setSources((current) =>
                        current.map((item) =>
                          item.id === source.id
                            ? { ...item, quantity: event.target.value }
                            : item,
                        ),
                      )
                    }
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setSources((current) =>
                      current.filter((item) => item.id !== source.id),
                    )
                  }
                  className="mt-2 text-sm text-red-700 hover:underline"
                >
                  Remover origem
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={addSource}
            className="mt-3 rounded-lg border px-3 py-2 text-sm font-medium"
          >
            Adicionar origem
          </button>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <SearchableProductSelect
            name="packagingChildProductId"
            label="Produto gerado ao abrir este produto"
            kind="packaging-child"
            value={childProductId}
            excludeProductId={excludeProductId}
            initialLabel={
              products.find((item) => item.id === childProductId)?.name ?? ""
            }
            emptyOptionLabel="Não gera outro produto"
            placeholder="Digite para buscar o produto gerado..."
            onChange={(next) => {
              setChildProductId(next);
              if (!next) setChildQuantity("");
            }}
          />

          {childProductId ? (
            <label className="mt-3 block text-sm font-medium">
              Quantidade gerada
              <input
                name="packagingChildQuantity"
                type="number"
                min="0.001"
                step="0.001"
                required
                value={childQuantity}
                onChange={(event) => setChildQuantity(event.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-300 p-3"
              />
            </label>
          ) : null}
        </div>

        <p className="text-xs text-slate-500">
          Um produto pode ter várias origens, mas cada embalagem de origem gera
          somente um produto.
        </p>
      </div>
    </div>
  );
}
