
import Link from "next/link";
import { Suspense } from "react";
import SignOutButton from "@/app/dashboard/sign-out-button";
import { notFound } from "next/navigation";

import { CurrencyFormField } from "@/components/ui/currency-form-field";
import { requireModuleAccess } from "@/lib/permissions";
import { getEditProductPageData } from "@/modules/products/queries";
import { updateProduct } from "../../actions";
import { EditProductFields } from "./edit-product-fields";
import { EditPackagingFields } from "./edit-packaging-fields";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando edição do produto...
        </div>
      }
    >
      <EditProductContent params={params} />
    </Suspense>
  );
}

async function EditProductContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireModuleAccess("PRODUCTS");

  const { id } = await params;

  const { product, categories, stockItems, products } =
    await getEditProductPageData(id);

  if (!product || !product.active) {
    notFound();
  }

  if (product.type === "COMPOSITE") {
    notFound();
  }

  const initialCompositionGroups =
    product.composition?.groups.map((group) => ({
      name: group.name,
      kind: group.kind,
      pricingKey: group.pricingKey,
      required: group.minSelections > 0,
      total: group.maxSelections,
      options: group.options.map((option) => ({
        stockItemId: option.stockItemId,
        quantity: option.quantity.toNumber(),
      })),
      alternatives: group.alternatives.map((alternative) => ({
        surchargeGroupId: alternative.surchargeGroupId,
        priceAdjustment: alternative.priceAdjustment.toNumber(),
        options: alternative.options.map((option) => ({
          surchargeOptionId: option.surchargeOptionId,
          quantity: option.quantity.toNumber(),
        })),
      })),
    })) ?? [];

  const action = updateProduct.bind(null, id);

  const conversionFactor =
    product.stockPackaging?.conversionFactor.toNumber() ?? 1;

  const minStock = product.stockItem
    ? product.stockItem.minStock.toNumber() / conversionFactor
    : 0;

  const purchaseCost = product.stockItem
    ? product.stockItem.purchaseCost.toNumber() * conversionFactor
    : 0;

  const packagingSources = product.packagingConversionsAsChild.map(
    (conversion) => ({
      parentProductId: conversion.parentProductId,
      parentProductName: conversion.parentProduct.name,
      quantity: conversion.quantity.toString(),
    }),
  );
  const childConversion = product.packagingConversionsAsParent[0] ?? null;

  const packagingProducts = Array.from(
    new Map(
      [
        ...products,
        ...(childConversion
          ? [childConversion.childProduct]
          : []),
        ...product.packagingConversionsAsChild.map((conversion) => ({
          id: conversion.parentProduct.id,
          name: conversion.parentProduct.name,
        })),
      ].map((item) => [item.id, item]),
    ).values(),
  );

  const typeLabels: Record<string, string> = {
    STANDARD: "Produto comum",
    SUPPLY: "Descartável / insumo",
    FRACTIONAL: "Dose",
    COMBO: "Combo",
  };

  return (
    <main className="space-y-5">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/dashboard/products"
            className="text-sm text-emerald-700 hover:underline"
          >
            ← Voltar para produtos
          </Link>
          <SignOutButton />
        </div>

        <h1 className="mt-4 text-2xl font-bold">Editar produto</h1>

        <p className="mt-1 text-sm text-slate-500">
          Atualize os dados comerciais e a composição do produto.
        </p>

        <form
          action={action}
          className="mt-8 space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <section>
            <h2 className="mb-4 font-bold">Informações básicas</h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Código *
                <input
                  name="code"
                  required
                  defaultValue={product.code}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </label>

              <label className="text-sm font-medium">
                Código de barras
                <input
                  name="barcode"
                  defaultValue={product.barcode ?? ""}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </label>

              <label className="text-sm font-medium sm:col-span-2">
                Nome *
                <input
                  name="name"
                  required
                  defaultValue={product.name}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </label>

              <label className="text-sm font-medium sm:col-span-2">
                Descrição
                <textarea
                  name="description"
                  defaultValue={product.description ?? ""}
                  rows={2}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </label>

              <label className="text-sm font-medium sm:col-span-2">
                Categoria
                <select
                  name="categoryId"
                  defaultValue={product.categoryId}
                  required
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                >
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section className="border-t border-slate-100 pt-6">
            <h2 className="mb-3 font-bold">Classificação e estoque</h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-sm font-medium">Tipo de produto</p>
                <p className="mt-2 rounded-lg bg-slate-100 p-3 text-sm">
                  {typeLabels[product.type] ?? product.type}
                </p>
                <input type="hidden" name="type" value={product.type} />
              </div>

              {product.stockItem && (
                <div>
                  <p className="text-sm font-medium">Unidade de controle</p>
                  <p className="mt-2 rounded-lg bg-slate-100 p-3 text-sm">
                    {product.stockItem.unit === "UNIT"
                      ? "Unidade"
                      : product.stockItem.unit === "ML"
                        ? "Mililitros (ml)"
                        : "Gramas (g)"}
                  </p>
                  <input
                    type="hidden"
                    name="unit"
                    value={product.stockItem.unit}
                  />
                </div>
              )}
            </div>

            {(product.type === "STANDARD" || product.type === "SUPPLY") && (
              <EditPackagingFields
                isSelfPackaging={Boolean(product.stockPackaging)}
                products={packagingProducts.filter(
                  (item) => item.id !== product.id,
                )}
                excludeProductId={product.id}
                initialSources={packagingSources}
                initialChildProductId={childConversion?.childProduct.id ?? ""}
                initialChildQuantity={
                  childConversion?.quantity.toString() ?? ""
                }
              />
            )}

            {product.stockItem &&
              product.type !== "FRACTIONAL" &&
              product.type !== "COMBO" && (
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    Estoque mínimo
                    <input
                      name="minStock"
                      type="number"
                      min="0"
                      step="0.001"
                      defaultValue={minStock}
                      className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                    />
                  </label>

                  <label className="text-sm font-medium">
                    Custo de compra (R$)
                    <CurrencyFormField
                      name="purchaseCost"
                      allowZero
                      defaultValue={purchaseCost}
                      className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                    />
                  </label>
                </div>
              )}
          </section>

          <EditProductFields
            type={product.type}
            stockItems={stockItems}
            products={products.filter((item) => item.id !== product.id)}
            initialCompositionGroups={initialCompositionGroups}
            excludeProductId={product.id}
            initialFixedConsumptions={product.fixedConsumptions.map((item) => ({
              componentProductId: item.componentProductId,
              componentName: item.componentProduct.name,
              quantity: item.quantity.toString(),
            }))}
            initialComboItems={product.comboItems.map((item) => ({
              componentProductId: item.componentProductId,
              quantity: item.quantity.toNumber(),
            }))}
            initialComboChoiceGroups={product.comboChoiceGroups.map(
              (group) => ({
                name: group.name,
                kind: group.kind,
                alternatives: group.alternatives.map((alternative) => ({
                  name: alternative.surchargeGroup.name,
                  surchargeGroupId: alternative.surchargeGroupId,
                  priceAdjustment: alternative.priceAdjustment.toNumber(),
                  required: alternative.minSelections > 0,
                  total: alternative.maxSelections,
                  options: alternative.options.map((option) => ({
                    componentProductId: option.componentProductId,
                    quantity: option.quantity.toNumber(),
                  })),
                })),
              }),
            )}
          />

          {product.type === "FRACTIONAL" || product.type === "COMBO" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Preço-base de venda (R$) *
                <CurrencyFormField
                  name="salePrice"
                  required
                  defaultValue={product.salePrice.toString()}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </label>
              <input type="hidden" name="purchaseCost" value="0" />
            </div>
          ) : (
            <section className="border-t border-slate-100 pt-6">
              <h2 className="mb-4 font-bold">Preço de venda</h2>

              <label className="block text-sm font-medium">
                Preço de venda (R$) *
                <CurrencyFormField
                  name="salePrice"
                  required
                  defaultValue={product.salePrice.toString()}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </label>
            </section>
          )}

          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-6">
            <Link
              href="/dashboard/products"
              className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-semibold"
            >
              Cancelar
            </Link>

            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Salvar alterações
            </button>
          </div>
        </form>

        <p className="mt-4 text-xs text-slate-500">
          O saldo físico não pode ser alterado nesta tela. Entradas,
          perdas e aberturas continuam no módulo Estoque.
        </p>
      </div>
    </main>
  );
}
