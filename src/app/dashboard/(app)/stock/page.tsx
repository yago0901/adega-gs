import Link from "next/link";
import { Suspense } from "react";
import SignOutButton from "@/app/dashboard/sign-out-button";
import { connection } from "next/server";

import { requireModuleAccess } from "@/lib/permissions";
import { listCategoriesByName } from "@/modules/products/queries";
import { listStockItems } from "@/modules/stock/list";
import { listActiveProductsWithStockDetails } from "@/modules/stock/queries";
import { isLowStock } from "@/shared/stock";

import { registerStockEntry, registerStockLoss } from "./actions";
import { StockListClient } from "./stock-list-client";
import { StockMutationFormFields } from "./stock-mutation-form-fields";
import { StockMutationForm } from "./stock-mutation-form";

export const metadata = {
  title: "Estoque | Adega GS",
};

function formatCurrency(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export default function StockPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando estoque...
        </div>
      }
    >
      <StockContent />
    </Suspense>
  );
}

async function StockContent() {
  await connection();
  await requireModuleAccess("STOCK");

  const [products, initialStockItems, categories] = await Promise.all([
    listActiveProductsWithStockDetails(),
    listStockItems({ page: 1, pageSize: 20 }),
    listCategoriesByName(),
  ]);

  const stockItems = products
    .map((product) => {
      const stockItem = product.stockItem;
      if (!stockItem) {
        return {
          id: product.id,
          totalValue: 0,
          isLow:
            product.type !== "FRACTIONAL" &&
            product.type !== "COMBO",
        };
      }
      const packaging = product.stockPackaging;
      const conversion = product.packagingConversionsAsParent[0];

      const stockQuantity = stockItem.balance?.quantity.toNumber() ?? 0;

      const isCommercialPackaging = Boolean(conversion);

      const closedQuantity = packaging
        ? (packaging.balance?.quantity.toNumber() ?? 0)
        : isCommercialPackaging
          ? stockQuantity
          : 0;

      const openQuantity = isCommercialPackaging ? 0 : stockQuantity;

      const conversionFactor = packaging
        ? packaging.conversionFactor.toNumber()
        : isCommercialPackaging
          ? (conversion?.quantity.toNumber() ?? 1)
          : 1;

      const minimum = stockItem.minStock.toNumber();
      const cost = stockItem.purchaseCost.toNumber();

      const totalBaseQuantity = isCommercialPackaging
        ? closedQuantity
        : openQuantity + closedQuantity * conversionFactor;

      const totalValue = totalBaseQuantity * cost;
      const isLow = isLowStock(totalBaseQuantity, minimum);

      return {
        id: product.id,
        totalValue,
        isLow,
      };
    });

  const totalProducts = stockItems.length;
  const lowStock = stockItems.filter((product) => product.isLow);
  const totalValue = stockItems.reduce(
    (total, product) => total + product.totalValue,
    0,
  );

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Estoque</h1>

          <p className="mt-1 text-sm text-slate-500">
            Controle de quantidades, embalagens e produtos abertos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/stock/movements"
            className="rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold hover:bg-slate-50"
          >
            Histórico de movimentações
          </Link>
          <SignOutButton />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Itens de estoque</p>
          <p className="mt-2 text-2xl font-bold">{totalProducts}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Itens com estoque baixo</p>
          <p className="mt-2 text-2xl font-bold text-red-600">
            {lowStock.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-500">Valor estimado do estoque</p>
          <p className="mt-2 text-2xl font-bold">
            {formatCurrency(totalValue)}
          </p>
        </div>
      </div>

      <div className="mt-8">
        <StockListClient
          initial={initialStockItems}
          categories={categories.map((category) => ({
            id: category.id,
            name: category.name,
          }))}
        />
      </div>

      <section
        id="movimentar"
        className="mt-8 grid scroll-mt-6 grid-cols-1 gap-5 md:grid-cols-2"
      >
        <StockMutationForm
          action={registerStockEntry}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
        >
          <div>
            <h2 className="font-bold text-emerald-700">
              Entrada de mercadoria
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Adiciona quantidade ao estoque.
            </p>
          </div>

          <StockMutationFormFields
            quantityLabel="Quantidade"
            reasonPlaceholder="Ex.: Compra de fornecedor"
          />

          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Registrar entrada
          </button>
        </StockMutationForm>

        <StockMutationForm
          action={registerStockLoss}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
        >
          <div>
            <h2 className="font-bold text-red-600">Registrar perda</h2>
            <p className="mt-1 text-xs text-slate-500">
              Retira quantidade do estoque.
            </p>
          </div>

          <StockMutationFormFields
            quantityLabel="Quantidade"
            reasonPlaceholder="Ex.: Produto vencido"
          />

          <button
            type="submit"
            className="w-full rounded-lg bg-red-600 px-4 py-3 text-sm font-semibold text-white hover:bg-red-700"
          >
            Registrar perda
          </button>
        </StockMutationForm>
      </section>
    </main>
  );
}
