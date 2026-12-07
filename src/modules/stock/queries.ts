import "server-only";

import { prisma } from "@/lib/prisma";

export type StockMutationProductSearchItem = {
  id: string;
  name: string;
  optionLabel: string;
  canChooseBalanceTarget: boolean;
  packagingName: string | null;
  unitLabel: string;
};

function getUnitLabel(unit: string) {
  switch (unit) {
    case "ML":
      return "ml";
    case "GRAM":
      return "g";
    default:
      return "un.";
  }
}

export async function listActiveProductsWithStockDetails() {
  return prisma.product.findMany({
    where: {
      active: true,
      isDraft: false,
      type: {
        in: ["STANDARD", "SUPPLY", "FRACTIONAL", "COMBO"],
      },
    },
    include: {
      category: true,
      stockItem: {
        include: { balance: true },
      },
      stockPackaging: {
        include: {
          balance: true,
        },
      },
      packagingConversionsAsParent: {
        include: {
          childProduct: true,
        },
      },
    },
    orderBy: {
      name: "asc",
    },
  });
}

export async function searchStockMutationProducts(
  search: string,
  take = 20,
): Promise<StockMutationProductSearchItem[]> {
  const term = search.trim();

  const products = await prisma.product.findMany({
    where: {
      active: true,
      isDraft: false,
      stockItemId: { not: null },
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: "insensitive" as const } },
              { code: { contains: term, mode: "insensitive" as const } },
            ],
          }
        : {}),
    },
    take,
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      packagingConversionsAsParent: {
        select: {
          quantity: true,
          childProduct: { select: { name: true } },
        },
      },
      stockItem: { select: { unit: true } },
      stockPackaging: { select: { name: true } },
    },
  });

  return products.map((product) => {
    const unit = product.stockItem?.unit ?? "UNIT";
    const hasPackaging = Boolean(product.stockPackaging);
    const conversion = product.packagingConversionsAsParent[0];
    const isCommercialPackaging = Boolean(conversion);
    const packagingName = product.stockPackaging?.name ?? null;
    const unitLabel = getUnitLabel(unit);
    const conversionFactor =
      conversion?.quantity.toNumber() ?? 1;

    return {
      id: product.id,
      name: product.name,
      optionLabel: isCommercialPackaging
        ? ` (${conversionFactor} ${conversion?.childProduct.name} por embalagem)`
        : hasPackaging
          ? ` (${packagingName})`
          : ` (${unitLabel})`,
      canChooseBalanceTarget:
        hasPackaging && !isCommercialPackaging && unit === "ML",
      packagingName,
      unitLabel,
    };
  });
}

export async function listRecentStockMovements(take = 200) {
  return prisma.stockMovement.findMany({
    include: {
      stockItem: {
        select: {
          name: true,
        },
      },
      stockPackaging: {
        select: {
          name: true,
        },
      },
      user: {
        select: {
          name: true,
          username: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    take,
  });
}