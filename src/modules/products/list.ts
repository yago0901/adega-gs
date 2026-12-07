import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPaginatedResult,
  normalizeListQuery,
  type ListQueryInput,
  type PaginatedResult,
} from "@/lib/list-query";
import { isLowStock } from "@/shared/stock";

export type ProductListStatus = "ACTIVE" | "INACTIVE" | "ALL";
export type ProductListType =
  | "ALL"
  | "STANDARD"
  | "SUPPLY"
  | "FRACTIONAL"
  | "COMBO";
export type ProductListStockLevel = "ALL" | "LOW" | "ZERO" | "OK" | "NONE";
export type ProductListPackaging = "ALL" | "SELF" | "COMMERCIAL" | "LOOSE";
export type ProductListImage = "ALL" | "WITH" | "WITHOUT";
export type ProductListPrice = "ALL" | "ZERO";

export type ProductListInput = ListQueryInput & {
  status?: ProductListStatus;
  categoryId?: string;
  productType?: ProductListType;
  stockLevel?: ProductListStockLevel;
  packaging?: ProductListPackaging;
  image?: ProductListImage;
  price?: ProductListPrice;
};

export type ProductListItem = {
  id: string;
  name: string;
  code: string;
  active: boolean;
  imageUrl: string | null;
  type: string;
  salePrice: number;
  categoryName: string;
  stockQuantity: number;
  minStock: number;
  unit: string;
  hasStockItem: boolean;
  isLow: boolean;
};

const PRODUCT_TYPES = ["STANDARD", "SUPPLY", "FRACTIONAL", "COMBO"] as const;

const listInclude = {
  category: true,
  stockItem: {
    include: { balance: true },
  },
  stockPackaging: {
    include: { balance: true },
  },
  packagingConversionsAsParent: {
    select: { parentProductId: true },
  },
} satisfies Prisma.ProductInclude;

type ProductWithStock = Prisma.ProductGetPayload<{
  include: typeof listInclude;
}>;

function getAvailableStock(product: ProductWithStock) {
  const stockQuantity = product.stockItem?.balance?.quantity.toNumber() ?? 0;
  const hasSelfPackaging = Boolean(product.stockPackaging);
  const isCommercialPackaging = product.packagingConversionsAsParent.length > 0;

  const closed = hasSelfPackaging
    ? (product.stockPackaging?.balance?.quantity.toNumber() ?? 0)
    : stockQuantity;
  const open =
    hasSelfPackaging && !isCommercialPackaging ? stockQuantity : 0;

  return closed + open;
}

function matchesStockLevel(
  product: ProductWithStock,
  stockLevel: "LOW" | "ZERO" | "OK",
) {
  const stockQuantity = product.stockItem?.balance?.quantity.toNumber() ?? 0;
  const minStock = product.stockItem?.minStock.toNumber() ?? 0;
  const available = getAvailableStock(product);
  const low = isLowStock(stockQuantity, minStock);

  if (stockLevel === "LOW") return low;
  if (stockLevel === "ZERO") return available <= 0;
  return !low && available > 0;
}

export async function listProducts(
  input: ProductListInput = {},
): Promise<PaginatedResult<ProductListItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "name",
    sortDir: input.sortDir ?? "asc",
  });

  const and: Prisma.ProductWhereInput[] = [{ isDraft: false }];

  if (input.status === "INACTIVE") {
    and.push({ active: false });
  } else if (input.status !== "ALL") {
    and.push({ active: true });
  }

  if (query.search) {
    and.push({
      OR: [
        { name: { contains: query.search, mode: "insensitive" } },
        { code: { contains: query.search, mode: "insensitive" } },
        {
          category: {
            name: { contains: query.search, mode: "insensitive" },
          },
        },
      ],
    });
  }

  if (input.categoryId) {
    and.push({ categoryId: input.categoryId });
  }

  if (
    input.productType &&
    (PRODUCT_TYPES as readonly string[]).includes(input.productType)
  ) {
    and.push({ type: input.productType as (typeof PRODUCT_TYPES)[number] });
  }

  if (input.packaging === "SELF") {
    and.push({ stockPackagingId: { not: null } });
  } else if (input.packaging === "COMMERCIAL") {
    and.push({ packagingConversionsAsParent: { some: {} } });
  } else if (input.packaging === "LOOSE") {
    and.push({
      stockItemId: { not: null },
      stockPackagingId: null,
      packagingConversionsAsParent: { none: {} },
    });
  }

  if (input.image === "WITH") {
    and.push({ imageUrl: { not: null } }, { NOT: { imageUrl: "" } });
  } else if (input.image === "WITHOUT") {
    and.push({ OR: [{ imageUrl: null }, { imageUrl: "" }] });
  }

  if (input.price === "ZERO") {
    and.push({ salePrice: 0 });
  }

  const stockLevel =
    input.stockLevel === "LOW" ||
    input.stockLevel === "ZERO" ||
    input.stockLevel === "OK"
      ? input.stockLevel
      : null;

  if (input.stockLevel === "NONE") {
    and.push({ stockItemId: null });
  } else if (stockLevel) {
    and.push({ stockItemId: { not: null } });
  }

  const where: Prisma.ProductWhereInput = { AND: and };

  const orderBy: Prisma.ProductOrderByWithRelationInput =
    query.sortBy === "code"
      ? { code: query.sortDir }
      : query.sortBy === "salePrice"
        ? { salePrice: query.sortDir }
        : query.sortBy === "category"
          ? { category: { name: query.sortDir } }
          : { name: query.sortDir };

  let total: number;
  let pageProducts: ProductWithStock[];

  if (stockLevel) {
    const all = await prisma.product.findMany({
      where,
      include: listInclude,
      orderBy,
    });
    const filtered = all.filter((product) =>
      matchesStockLevel(product, stockLevel),
    );

    total = filtered.length;
    pageProducts = filtered.slice(query.skip, query.skip + query.take);
  } else {
    const [count, found] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        include: listInclude,
        orderBy,
        skip: query.skip,
        take: query.take,
      }),
    ]);

    total = count;
    pageProducts = found;
  }

  return buildPaginatedResult(
    pageProducts.map((product) => {
      const stockQuantity =
        product.stockItem?.balance?.quantity.toNumber() ?? 0;
      const minStock = product.stockItem?.minStock.toNumber() ?? 0;
      const hasStockItem = product.stockItem !== null;

      return {
        id: product.id,
        name: product.name,
        code: product.code,
        active: product.active,
        imageUrl: product.imageUrl,
        type: product.type,
        salePrice: Number(product.salePrice),
        categoryName: product.category.name,
        stockQuantity,
        minStock,
        unit: product.stockItem?.unit ?? "UNIT",
        hasStockItem,
        isLow: hasStockItem && isLowStock(stockQuantity, minStock),
      };
    }),
    total,
    query.page,
    query.pageSize,
  );
}
