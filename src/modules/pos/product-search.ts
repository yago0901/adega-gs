import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPaginatedResult,
  normalizeListQuery,
  type ListQueryInput,
  type PaginatedResult,
} from "@/lib/list-query";

export type PosProductListItem = {
  id: string;
  code: string;
  name: string;
  imageUrl: string | null;
  type: "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";
  salePrice: string;
  unit: string;
  stock: string;
  canOpenFromPackaging: boolean;
  composition: {
    groups: {
      id: string;
      name: string;
      required: boolean;
      maxQuantity?: number;
      options: {
        id: string;
        stockItemId: string;
        name: string;
        unit: string;
        quantity: string;
        available: string;
      }[];
    }[];
  } | null;
};

const productInclude = {
  stockItem: {
    include: {
      balance: true,
    },
  },
  stockPackaging: {
    include: {
      balance: true,
    },
  },
  composition: {
    include: {
      groups: {
        orderBy: {
          position: "asc" as const,
        },
        include: {
          options: {
            orderBy: {
              position: "asc" as const,
            },
            include: {
              stockItem: {
                include: {
                  balance: true,
                  packagings: {
                    include: {
                      balance: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  comboItems: {
    include: {
      componentProduct: {
        include: {
          stockItem: {
            include: {
              balance: true,
            },
          },
          stockPackaging: {
            include: {
              balance: true,
            },
          },
          composition: {
            include: {
              groups: {
                orderBy: {
                  position: "asc" as const,
                },
                include: {
                  options: {
                    orderBy: {
                      position: "asc" as const,
                    },
                    include: {
                      stockItem: {
                        include: {
                          balance: true,
                          packagings: {
                            include: {
                              balance: true,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  comboChoiceGroups: {
    orderBy: {
      position: "asc" as const,
    },
    include: {
      options: {
        orderBy: {
          position: "asc" as const,
        },
        include: {
          componentProduct: {
            include: {
              stockItem: {
                include: {
                  balance: true,
                },
              },
              stockPackaging: {
                include: {
                  balance: true,
                },
              },
            },
          },
        },
      },
    },
  },
  fixedConsumptions: {
    include: {
      componentProduct: {
        include: {
          stockItem: {
            include: {
              balance: true,
            },
          },
          stockPackaging: {
            include: {
              balance: true,
            },
          },
        },
      },
    },
  },
  packagingParentProducts: {
    select: {
      id: true,
      stockItem: {
        select: {
          balance: {
            select: {
              quantity: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: typeof productInclude;
}>;

function getDirectStock(
  stockItem: ProductWithRelations["stockItem"],
  stockPackaging: ProductWithRelations["stockPackaging"],
) {
  if (stockPackaging) {
    return Number(stockPackaging.balance?.quantity.toString() ?? 0);
  }

  return Number(stockItem?.balance?.quantity.toString() ?? 0);
}

type StockItemForSaleQuantity = {
  unit: string;
  balance: { quantity: Prisma.Decimal } | null;
  packagings?: {
    conversionFactor: Prisma.Decimal;
    balance: { quantity: Prisma.Decimal } | null;
  }[];
};

// ml em aberto + ml das garrafas fechadas (cada uma vira o conversionFactor em ml na venda).
function getStockItemSaleQuantity(stockItem: StockItemForSaleQuantity) {
  const openBalance = Number(stockItem.balance?.quantity.toString() ?? 0);

  if (stockItem.unit !== "ML" || !stockItem.packagings) return openBalance;

  const closedVolume = stockItem.packagings.reduce(
    (sum, packaging) =>
      sum +
      Number(packaging.conversionFactor.toString()) *
        Number(packaging.balance?.quantity.toString() ?? 0),
    0,
  );

  return openBalance + closedVolume;
}

function getOptionAvailability(
  option: NonNullable<
    ProductWithRelations["composition"]
  >["groups"][number]["options"][number],
) {
  const required = Number(option.quantity.toString());
  const available = getStockItemSaleQuantity(option.stockItem);

  if (required <= 0) return 0;

  return Math.max(0, Math.floor(available / required));
}

function getCompositionAvailability(
  groups: NonNullable<ProductWithRelations["composition"]>["groups"],
) {
  const requiredGroups = groups.filter((group) => group.minSelections > 0);

  if (requiredGroups.length === 0) return 0;

  const groupAvailabilities = requiredGroups.map((group) => {
    if (group.options.length === 0) return 0;

    if (group.maxSelections > 1) {
      const totalUnits = group.options.reduce(
        (sum, option) => sum + getOptionAvailability(option),
        0,
      );

      return Math.floor(totalUnits / group.maxSelections);
    }

    return Math.max(...group.options.map(getOptionAvailability));
  });

  return Math.min(...groupAvailabilities);
}

type ComboChoiceOptionWithRelations =
  ProductWithRelations["comboChoiceGroups"][number]["options"][number];

function getComboChoiceOptionAvailability(
  option: ComboChoiceOptionWithRelations,
) {
  const required = Number(option.quantity.toString());

  if (required <= 0) return 0;

  const available = getDirectStock(
    option.componentProduct.stockItem,
    option.componentProduct.stockPackaging,
  );

  return Math.max(0, Math.floor(available / required));
}

function getComboChoiceGroupLimit(
  group: ProductWithRelations["comboChoiceGroups"][number],
) {
  if (group.options.length === 0 || group.maxSelections <= 0) return 0;

  const totalAvailable = group.options.reduce(
    (sum, option) =>
      sum +
      getDirectStock(
        option.componentProduct.stockItem,
        option.componentProduct.stockPackaging,
      ),
    0,
  );

  return Math.floor(totalAvailable / group.maxSelections);
}

function formatComboChoiceGroups(
  groups: ProductWithRelations["comboChoiceGroups"],
): NonNullable<PosProductListItem["composition"]> | null {
  if (groups.length === 0) return null;

  return {
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      required: group.minSelections > 0,
      maxQuantity: group.maxSelections,
      options: group.options.map((option) => ({
        id: option.id,
        stockItemId: option.componentProduct.stockItemId ?? "",
        name: option.componentProduct.name,
        unit: option.componentProduct.stockPackaging
          ? "UNIT"
          : (option.componentProduct.stockItem?.unit ?? "UNIT"),
        quantity: "1",
        available: String(getComboChoiceOptionAvailability(option)),
      })),
    })),
  };
}

function formatPosProduct(product: ProductWithRelations): PosProductListItem {
  let stock = 0;

  if (product.type === "FRACTIONAL") {
    const limits = [
      getCompositionAvailability(product.composition?.groups ?? []),
      ...product.fixedConsumptions.map((item) => {
        const required = Number(item.quantity.toString());

        if (required <= 0) return 0;

        return Math.floor(
          getDirectStock(
            item.componentProduct.stockItem,
            item.componentProduct.stockPackaging,
          ) / required,
        );
      }),
    ];

    stock = Math.max(0, Math.min(...limits));
  } else if (product.type === "COMBO") {
    const limits = [
      ...product.comboItems.map((item) => {
        const component = item.componentProduct;
        const required = Number(item.quantity.toString());

        if (required <= 0) return 0;
        if (component.type === "COMBO") return 0;

        const available =
          component.type === "FRACTIONAL"
            ? getCompositionAvailability(
                component.composition?.groups ?? [],
              )
            : getDirectStock(
                component.stockItem,
                component.stockPackaging,
              );

        return available / required;
      }),
      ...product.comboChoiceGroups
        .filter((group) => group.minSelections > 0)
        .map(getComboChoiceGroupLimit),
    ];

    if (limits.length > 0) {
      stock = Math.max(0, Math.floor(Math.min(...limits)));
    }
  } else {
    stock = getDirectStock(product.stockItem, product.stockPackaging);
  }

  return {
    id: product.id,
    code: product.code,
    name: product.name,
    imageUrl: product.imageUrl,
    type: product.type as PosProductListItem["type"],
    salePrice: product.salePrice.toString(),
    unit: "UNIT",
    stock: String(stock),
    canOpenFromPackaging:
      !product.stockPackaging &&
      product.packagingParentProducts.some(
        (parent) =>
          Number(parent.stockItem?.balance?.quantity.toString() ?? 0) > 0,
      ),
    composition:
      product.type === "COMBO"
        ? formatComboChoiceGroups(product.comboChoiceGroups)
        : product.composition
      ? {
          groups: product.composition.groups.map((group) => ({
            id: group.id,
            name: group.name,
            required: group.minSelections > 0,
            maxQuantity: group.maxSelections,
            options: group.options.map((option) => ({
              id: option.id,
              stockItemId: option.stockItemId,
              name: option.stockItem.name,
              unit: option.stockItem.unit,
              quantity: option.quantity.toString(),
              available: String(getOptionAvailability(option)),
            })),
          })),
        }
      : null,
  };
}

export async function searchPosProducts(
  input: ListQueryInput = {},
): Promise<PaginatedResult<PosProductListItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "name",
    sortDir: input.sortDir ?? "asc",
  });

  const where: Prisma.ProductWhereInput = {
    active: true,
    isDraft: false,
    type: {
      in: ["STANDARD", "SUPPLY", "FRACTIONAL", "COMBO"],
    },
  };

  if (query.search) {
    where.OR = [
      {
        name: {
          contains: query.search,
          mode: "insensitive",
        },
      },
      {
        code: {
          contains: query.search,
          mode: "insensitive",
        },
      },
    ];
  }

  const orderBy: Prisma.ProductOrderByWithRelationInput =
    query.sortBy === "code"
      ? { code: query.sortDir }
      : query.sortBy === "salePrice"
        ? { salePrice: query.sortDir }
        : { name: query.sortDir };

  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: productInclude,
      orderBy,
      skip: query.skip,
      take: query.take,
    }),
  ]);

  return buildPaginatedResult(
    products.map(formatPosProduct),
    total,
    query.page,
    query.pageSize,
  );
}
