import { Suspense } from "react";
import { connection } from "next/server";
import { requireModuleAccess } from "@/lib/permissions";
import { listProductSurchargeGroups } from "@/modules/products/surcharges";
import { ProductSurchargeGroupsClient } from "./product-surcharge-groups-client";

export const metadata = {
  title: "Acréscimos | Adega GS",
};

export default function ProductSurchargeGroupsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando acréscimos...
        </div>
      }
    >
      <ProductSurchargeGroupsContent />
    </Suspense>
  );
}

async function ProductSurchargeGroupsContent() {
  await connection();
  await requireModuleAccess("PRODUCTS");

  const groups = await listProductSurchargeGroups();

  return (
    <ProductSurchargeGroupsClient
      initialGroups={groups.map((group) => ({
        id: group.id,
        name: group.name,
        active: group.active,
        options: group.options.map((option) => ({
          id: option.id,
          productId: option.productId,
          productName: option.product.name,
          active:
            option.product.active && Boolean(option.product.stockItem?.active),
          priceSurcharge: option.priceSurcharge.toString(),
        })),
        usedByCount:
          group._count.comboChoiceAlternatives +
          group._count.compositionAlternatives,
      }))}
    />
  );
}
