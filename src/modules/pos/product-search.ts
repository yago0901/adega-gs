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
  fractionalVariations: {
    selectedOptionIds: string[];
    salePrice: string;
    purchaseCost: string;
  }[];
  composition: {
    groups: {
      id: string;
      name: string;
      kind: "NORMAL" | "BASE" | "PRICE_VARIANT" | "ADD_ON";
      pricingKey?: string;
      required: boolean;
      minQuantity: number;
      maxQuantity?: number;
      salePrice?: string;
      purchaseCost?: string;
      alternatives?: {
        id: string;
        name: string;
        priceAdjustment: string;
        required: boolean;
        minQuantity: number;
        maxQuantity: number;
        options: {
          id: string;
          stockItemId: string;
          name: string;
          unit: string;
          quantity: string;
          available: string;
          priceSurcharge: string;
        }[];
      }[];
      options?: {
        id: string;
        stockItemId: string;
        name: string;
        unit: string;
        quantity: string;
        available: string;
        priceSurcharge: string;
      }[];
    }[];
  } | null;
};

const productInclude = {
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
          alternatives: {
            orderBy: {
              position: "asc" as const,
            },
            include: {
              surchargeGroup: {
                include: {
                  options: {
                    orderBy: {
                      position: "asc" as const,
                    },
                    include: {
                      product: {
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
              options: {
                orderBy: {
                  position: "asc" as const,
                },
                include: {
                  surchargeOption: {
                    include: {
                      product: {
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
            },
          },
        },
      },
    },
  },
  fractionalVariations: {
    orderBy: {
      position: "asc" as const,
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
        },
      },
    },
  },
  comboChoiceGroups: {
    orderBy: {
      position: "asc" as const,
    },
    include: {
      alternatives: {
        orderBy: {
          position: "asc" as const,
        },
        include: {
          surchargeGroup: {
            include: {
              options: true,
            },
          },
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
    },
  },
  fixedConsumptions: {
    include: {
      componentProduct: {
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
          stockPackaging: {
            include: {
              balance: true,
            },
          },
        },
      },
    },
  },
  packagingConversionsAsChild: {
    include: {
      parentProduct: {
        select: {
          id: true,
          active: true,
          isDraft: true,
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
    },
  },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: typeof productInclude;
}>;

function getDirectStock(
  stockItem: { balance: { quantity: Prisma.Decimal } | null } | null,
  stockPackaging: { balance: { quantity: Prisma.Decimal } | null } | null,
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

function getCompositionAvailability(
  groups: NonNullable<ProductWithRelations["composition"]>["groups"],
) {
  const requiredGroups = groups.filter((group) => group.minSelections > 0);

  if (requiredGroups.length === 0) return Number.POSITIVE_INFINITY;

  return Math.min(
    ...requiredGroups.map((group) => {
      return Math.max(
        0,
        ...group.alternatives
          .filter((alternative) => alternative.surchargeGroup.active)
          .map((alternative) => {
          const totalAvailableSelections = alternative.options.reduce(
            (sum, option) => {
              const required = Number(option.quantity.toString());
              const stockItem = option.surchargeOption.product.stockItem;

              return required > 0 && stockItem && option.surchargeOption.product.active
                && stockItem.active
                ? sum +
                    Math.floor(
                      getStockItemSaleQuantity(stockItem) / required,
                    )
                : sum;
            },
            0,
          );

          return Math.floor(
            totalAvailableSelections / Math.max(1, group.maxSelections),
          );
        }),
      );
    }),
  );
}

type ComboChoiceOptionWithRelations =
  ProductWithRelations["comboChoiceGroups"][number]["alternatives"][number]["options"][number];

function getComboChoiceOptionAvailability(
  option: ComboChoiceOptionWithRelations,
) {
  const required = Number(option.quantity.toString());

  if (
    required <= 0 ||
    !option.componentProduct.active ||
    !option.componentProduct.stockItem?.active ||
    (option.componentProduct.stockPackaging &&
      !option.componentProduct.stockPackaging.balance)
  ) return 0;

  const available = getDirectStock(
    option.componentProduct.stockItem,
    option.componentProduct.stockPackaging,
  );

  return Math.max(0, Math.floor(available / required));
}

function getSurchargePrice(
  options: {
    productId: string;
    priceSurcharge: Prisma.Decimal;
  }[],
  productId: string,
) {
  return (
    options.find((option) => option.productId === productId)?.priceSurcharge ??
    new Prisma.Decimal(0)
  ).toString();
}

function getComboChoiceAlternativeLimit(
  alternative: ProductWithRelations["comboChoiceGroups"][number]["alternatives"][number],
) {
  if (
    !alternative.surchargeGroup.active ||
    alternative.options.length === 0 ||
    alternative.maxSelections <= 0
  ) {
    return 0;
  }

  const totalAvailable = alternative.options.reduce(
    (sum, option) => sum + getComboChoiceOptionAvailability(option),
    0,
  );

  return Math.floor(
    totalAvailable / Math.max(1, alternative.minSelections),
  );
}

function formatComboChoiceGroups(
  groups: ProductWithRelations["comboChoiceGroups"],
): NonNullable<PosProductListItem["composition"]> | null {
  if (groups.length === 0) return null;

  return {
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      kind: group.kind,
      required: false,
      minQuantity: 0,
      alternatives: group.alternatives
        .filter((alternative) => alternative.surchargeGroup.active)
        .map((alternative) => ({
          id: alternative.id,
          name: alternative.name,
          priceAdjustment: alternative.priceAdjustment.toString(),
          required: alternative.minSelections > 0,
          minQuantity:
            group.kind === "PRICE_VARIANT"
              ? Math.max(1, alternative.minSelections)
              : alternative.minSelections,
          maxQuantity: alternative.maxSelections,
          options: alternative.options
            .filter(
              (option) =>
                option.componentProduct.active &&
                option.componentProduct.stockItem?.active,
            )
            .map((option) => ({
              id: option.id,
              stockItemId: option.componentProduct.stockItemId ?? "",
              name: option.componentProduct.name,
              unit: option.componentProduct.stockPackaging
                ? "UNIT"
                : (option.componentProduct.stockItem?.unit ?? "UNIT"),
              quantity: option.quantity.toString(),
              available: String(getComboChoiceOptionAvailability(option)),
              priceSurcharge: getSurchargePrice(
                alternative.surchargeGroup.options,
                option.componentProductId,
              ),
            })),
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

        const stockItem = item.componentProduct.stockItem;
        const available =
          stockItem?.unit === "ML"
            ? getStockItemSaleQuantity(stockItem)
            : getDirectStock(
                stockItem,
                item.componentProduct.stockPackaging,
              );

        return Math.floor(available / required);
      }),
    ];

    const availableLimit = Math.min(...limits);
    stock = Number.isFinite(availableLimit)
      ? Math.max(0, Math.floor(availableLimit))
      : 0;
  } else if (product.type === "COMBO") {
    const priceVariantGroups = product.comboChoiceGroups.filter(
      (group) => group.kind === "PRICE_VARIANT",
    );
    const requiredAddOnAlternatives = product.comboChoiceGroups
      .filter((group) => group.kind === "ADD_ON")
      .flatMap((group) =>
        group.alternatives.filter((alternative) => alternative.minSelections > 0),
      );
    const priceVariantLimit = Math.max(
      0,
      ...priceVariantGroups.map((group) =>
        Math.max(0, ...group.alternatives.map(getComboChoiceAlternativeLimit)),
      ),
    );
    const limits = [
      ...product.comboItems.map((item) => {
        const component = item.componentProduct;
        const required = Number(item.quantity.toString());

        if (required <= 0) return 0;
        if (component.type === "COMBO") return 0;

        const available =
          component.type === "FRACTIONAL"
            ? 0
            : getDirectStock(component.stockItem, component.stockPackaging);

        return available / required;
      }),
      ...(priceVariantGroups.length > 0 ? [priceVariantLimit] : []),
      ...requiredAddOnAlternatives.map(getComboChoiceAlternativeLimit),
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
    fractionalVariations: product.fractionalVariations.map((variation) => ({
      selectedOptionIds: Array.isArray(variation.selectedOptionIds)
        ? variation.selectedOptionIds.filter(
            (optionId): optionId is string => typeof optionId === "string",
          )
        : [],
      salePrice: variation.salePrice.toString(),
      purchaseCost: variation.purchaseCost.toString(),
    })),
    canOpenFromPackaging:
      !product.stockPackaging &&
      product.packagingConversionsAsChild.some(
        (conversion) =>
          conversion.parentProduct.active &&
          !conversion.parentProduct.isDraft &&
          Number(
            conversion.parentProduct.stockItem?.balance?.quantity.toString() ??
              0,
          ) > 0,
      ),
    composition:
      product.type === "COMBO"
        ? formatComboChoiceGroups(product.comboChoiceGroups)
        : product.composition
      ? {
          groups: product.composition.groups.map((group) => ({
            id: group.id,
            name: group.name,
            kind: group.kind,
            pricingKey: group.pricingKey,
            required:
              group.minSelections > 0,
            minQuantity: group.minSelections,
            maxQuantity: group.maxSelections,
            alternatives: group.alternatives
              .filter((alternative) => alternative.surchargeGroup.active)
              .map((alternative) => ({
              id: alternative.id,
              name: alternative.surchargeGroup.name,
              priceAdjustment: alternative.priceAdjustment.toString(),
              required: group.minSelections > 0,
              minQuantity: group.minSelections,
              maxQuantity: group.maxSelections,
              options: alternative.options
                .filter(
                  (option) =>
                    option.surchargeOption.product.active &&
                    option.surchargeOption.product.stockItem?.active,
                )
                .map((option) => {
                const product = option.surchargeOption.product;
                const required =
                  product.stockItem?.unit === "UNIT"
                    ? 1
                    : Number(option.quantity.toString());
                const stockQuantity = product.stockItem
                  ? getStockItemSaleQuantity(product.stockItem)
                  : 0;

                return {
                  id: option.id,
                  stockItemId: product.stockItemId ?? "",
                  name: product.name,
                  unit: product.stockItem?.unit ?? "UNIT",
                  quantity: required.toString(),
                  available:
                    required > 0
                      ? String(
                          Math.max(
                            0,
                            Math.floor(stockQuantity / required),
                          ),
                        )
                      : "0",
                  priceSurcharge:
                    option.surchargeOption.priceSurcharge.toString(),
                };
                }),
              })),
            options: group.options.map((option) => ({
              id: option.id,
              stockItemId: option.stockItemId,
              name: option.stockItem.name,
              unit: option.stockItem.unit,
              quantity: option.quantity.toString(),
              available: "0",
              priceSurcharge: "0",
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
