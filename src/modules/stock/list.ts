import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPaginatedResult,
  normalizeListQuery,
  parseDateRange,
  type ListQueryInput,
  type PaginatedResult,
} from "@/lib/list-query";
import { buildSearchByTerm } from "@/lib/search-ids";
import { buildProductSearchWhere } from "@/modules/products/search-where";
import { isLowStock } from "@/shared/stock";

export type StockListItem = {
  id: string;
  name: string;
  code: string;
  active: boolean;
  productType: "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";
  categoryName: string;
  closedQuantity: number;
  openQuantity: number;
  minStock: number;
  unit: string;
  isLow: boolean;
  canOpenPackaging: boolean;
  canOpenBottle: boolean;
  stockItemId: string | null;
  stockPackagingId: string | null;
};

export type StockMovementListItem = {
  id: string;
  createdAt: string;
  type: string;
  quantity: number;
  reason: string | null;
  itemName: string;
  employee: string;
};

export type StockListInput = ListQueryInput & {
  stockStatus?: "ALL" | "LOW" | "OK" | "ZERO" | "NONE";
  status?: "ACTIVE" | "INACTIVE" | "ALL";
  categoryId?: string;
  productType?: "ALL" | "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";
  packaging?: "ALL" | "SELF" | "COMMERCIAL" | "LOOSE";
  image?: "ALL" | "WITH" | "WITHOUT";
  price?: "ALL" | "ZERO";
  movementType?: string;
};

const STOCK_PRODUCT_TYPES = ["STANDARD", "SUPPLY", "FRACTIONAL", "COMBO"] as const;

export async function listStockItems(
  input: StockListInput = {},
): Promise<PaginatedResult<StockListItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "name",
    sortDir: input.sortDir ?? "asc",
  });

  const and: Prisma.ProductWhereInput[] = [
    { isDraft: false },
    {
      type:
        input.productType &&
        (STOCK_PRODUCT_TYPES as readonly string[]).includes(input.productType)
          ? (input.productType as (typeof STOCK_PRODUCT_TYPES)[number])
          : { in: [...STOCK_PRODUCT_TYPES] },
    },
  ];

  if (input.status === "INACTIVE") {
    and.push({ active: false });
  } else if (input.status !== "ALL") {
    and.push({ active: true });
  }

  const searchWhere = await buildProductSearchWhere(query.search);
  if (searchWhere) and.push(searchWhere);

  if (input.categoryId && input.categoryId !== "ALL") {
    and.push({ categoryId: input.categoryId });
  }

  if (input.packaging === "SELF") {
    and.push({
      stockPackagingId: { not: null },
      packagingConversionsAsParent: { none: {} },
    });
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

  if (input.stockStatus === "NONE") {
    and.push({ stockItemId: null });
  }

  const where: Prisma.ProductWhereInput = { AND: and };

  const orderBy: Prisma.ProductOrderByWithRelationInput =
    query.sortBy === "code"
      ? { code: query.sortDir }
      : query.sortBy === "category"
        ? { category: { name: query.sortDir } }
        : { name: query.sortDir };

  const products = await prisma.product.findMany({
    where,
    include: {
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
    },
    orderBy,
  });

  let items = products.map((product) => {
    const isVirtualStock =
      product.type === "FRACTIONAL" || product.type === "COMBO";
    const stockQuantity = Number(
      product.stockItem?.balance?.quantity.toString() ?? 0,
    );
    const packaging = product.stockPackaging;
    const isCommercialPackaging =
      product.packagingConversionsAsParent.length > 0;
    const hasSelfPackaging = Boolean(packaging);

    // SELF (garrafa/ml): fechado no stockPackaging; aberto no stockItem.
    // Embalagem comercial (fardo/pack) e unidade simples (lata/maço):
    // saldo fica no stockItem e aparece em "Fechados"/unidades.
    const closedQuantity = isVirtualStock
      ? 0
      : hasSelfPackaging
        ? Number(packaging?.balance?.quantity.toString() ?? 0)
        : stockQuantity;

    const openQuantity =
      isVirtualStock
        ? 0
        : hasSelfPackaging && !isCommercialPackaging
          ? stockQuantity
          : 0;
    const minStock = Number(product.stockItem?.minStock.toString() ?? 0);
    const available = closedQuantity + openQuantity;

    return {
      id: product.id,
      name: product.name,
      code: product.code,
      active: product.active,
      productType: product.type as StockListItem["productType"],
      categoryName: product.category.name,
      closedQuantity,
      openQuantity,
      minStock,
      unit: isVirtualStock ? "UNIT" : (product.stockItem?.unit ?? "UNIT"),
      isLow: isVirtualStock
        ? false
        : isLowStock(available, minStock),
      canOpenPackaging: isCommercialPackaging,
      canOpenBottle:
        Boolean(packaging) &&
        !isCommercialPackaging &&
        product.stockItem?.unit === "ML",
      stockItemId: product.stockItemId,
      stockPackagingId: product.stockPackagingId,
    } satisfies StockListItem;
  });

  const hasOwnStock = (item: StockListItem) =>
    item.productType !== "FRACTIONAL" &&
    item.productType !== "COMBO" &&
    Boolean(item.stockItemId);

  if (input.stockStatus === "LOW") {
    items = items.filter((item) => item.isLow);
  } else if (input.stockStatus === "OK") {
    items = items.filter(
      (item) =>
        hasOwnStock(item) &&
        !item.isLow &&
        item.closedQuantity + item.openQuantity > 0,
    );
  } else if (input.stockStatus === "ZERO") {
    items = items.filter(
      (item) =>
        hasOwnStock(item) && item.closedQuantity + item.openQuantity <= 0,
    );
  }

  if (query.sortBy === "stock") {
    items.sort((a, b) => {
      const left = a.closedQuantity > 0 ? a.closedQuantity : a.openQuantity;
      const right = b.closedQuantity > 0 ? b.closedQuantity : b.openQuantity;
      return query.sortDir === "asc" ? left - right : right - left;
    });
  }

  const total = items.length;
  const pageItems = items.slice(query.skip, query.skip + query.take);

  return buildPaginatedResult(pageItems, total, query.page, query.pageSize);
}

export async function listStockMovements(
  input: StockListInput = {},
): Promise<PaginatedResult<StockMovementListItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "createdAt",
    sortDir: input.sortDir ?? "desc",
  });

  const createdAt = parseDateRange(query.startDate, query.endDate);
  const where: Prisma.StockMovementWhereInput = {};

  if (createdAt) {
    where.createdAt = createdAt;
  }

  if (input.movementType && input.movementType !== "ALL") {
    where.type = input.movementType as
      | "INITIAL"
      | "PURCHASE"
      | "SALE"
      | "LOSS"
      | "OPEN_PACKAGING"
      | "ADJUSTMENT"
      | "REVERSAL";
  }

  if (query.search) {
    const byTerm = await buildSearchByTerm<Prisma.StockMovementWhereInput>(
      query.search,
      [
        { source: "movementReason", where: (ids) => ({ reason: { in: ids } }) },
        { source: "stockItem", where: (ids) => ({ stockItemId: { in: ids } }) },
        {
          source: "stockPackaging",
          where: (ids) => ({ stockPackagingId: { in: ids } }),
        },
        { source: "user", where: (ids) => ({ userId: { in: ids } }) },
      ],
    );
    where.OR = [
      { reason: { contains: query.search, mode: "insensitive" } },
      ...(byTerm ? [{ AND: byTerm }] : []),
    ];
  }

  const orderBy: Prisma.StockMovementOrderByWithRelationInput =
    query.sortBy === "quantity"
      ? { quantity: query.sortDir }
      : query.sortBy === "type"
        ? { type: query.sortDir }
        : { createdAt: query.sortDir };

  const [total, movements] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where,
      include: {
        stockItem: { select: { name: true } },
        stockPackaging: { select: { name: true } },
        user: { select: { name: true, username: true } },
      },
      orderBy,
      skip: query.skip,
      take: query.take,
    }),
  ]);

  return buildPaginatedResult(
    movements.map((movement) => ({
      id: movement.id,
      createdAt: movement.createdAt.toISOString(),
      type: movement.type,
      quantity: Number(movement.quantity),
      reason: movement.reason,
      itemName:
        movement.stockPackaging?.name ??
        movement.stockItem?.name ??
        "Item",
      employee: movement.user?.name ?? "Sistema",
    })),
    total,
    query.page,
    query.pageSize,
  );
}
