import { Suspense } from "react";
import { connection } from "next/server";

import { requireModuleAccess } from "@/lib/permissions";
import { listProducts } from "@/modules/products/list";
import { listCategoriesByName } from "@/modules/products/queries";
import { ProductsListClient } from "./products-list-client";

export const metadata = {
  title: "Produtos | Adega GS",
};

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando produtos...
        </div>
      }
    >
      <ProductsContent />
    </Suspense>
  );
}

async function ProductsContent() {
  await connection();
  await requireModuleAccess("PRODUCTS");

  const [initial, categories] = await Promise.all([
    listProducts({ page: 1, pageSize: 20 }),
    listCategoriesByName(),
  ]);

  return (
    <ProductsListClient
      initial={initial}
      categories={categories.map((category) => ({
        id: category.id,
        name: category.name,
      }))}
    />
  );
}