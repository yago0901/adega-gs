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
  initialParentProductId: string;
  initialParentQuantity: string;
  initialChildProductId: string;
  initialChildQuantity: string;
};

export function EditPackagingFields({
  isSelfPackaging,
  products,
  excludeProductId,
  initialParentProductId,
  initialParentQuantity,
  initialChildProductId,
  initialChildQuantity,
}: Props) {
  const [parentProductId, setParentProductId] = useState(
    initialParentProductId,
  );
  const [parentQuantity, setParentQuantity] = useState(initialParentQuantity);

  const [childProductId, setChildProductId] = useState(initialChildProductId);
  const [childQuantity, setChildQuantity] = useState(initialChildQuantity);

  const packagingMode = isSelfPackaging
    ? "SELF"
    : parentProductId || childProductId
      ? "CHILD"
      : "NONE";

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
          <SearchableProductSelect
            name="packagingParentProductId"
            label="Produto de origem"
            kind="packaging-parent"
            value={parentProductId}
            excludeProductId={excludeProductId}
            initialLabel={
              products.find((item) => item.id === parentProductId)?.name ?? ""
            }
            emptyOptionLabel="Nenhum produto de origem"
            placeholder="Digite para buscar o produto de origem..."
            onChange={(next) => {
              setParentProductId(next);
              if (!next) setParentQuantity("");
            }}
          />

          {parentProductId ? (
            <label className="mt-3 block text-sm font-medium">
              Quantidade gerada pelo produto de origem
              <input
                name="packagingParentQuantity"
                type="number"
                min="0.001"
                step="0.001"
                required
                value={parentQuantity}
                onChange={(event) => setParentQuantity(event.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-300 p-3"
              />
            </label>
          ) : null}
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
          Um produto pode ter uma origem e gerar outro produto, formando uma
          cadeia de conversão sem ramificações.
        </p>
      </div>
    </div>
  );
}
