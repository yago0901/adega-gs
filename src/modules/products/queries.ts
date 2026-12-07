import "server-only";

import { prisma } from "@/lib/prisma";

export async function listActiveProductsWithCategoryAndStockBalance() {
  return prisma.product.findMany({
    where: { active: true, isDraft: false },
    include: {
      category: true,
      stockItem: {
        include: {
          balance: true,
        },
      },
    },
    orderBy: { name: "asc" },
  });
}

export async function listCategoriesByName() {
  return prisma.category.findMany({
    orderBy: { name: "asc" },
  });
}

export async function listActiveStockItemsForProductForm() {
  return prisma.stockItem.findMany({
    where: {
      active: true,
      OR: [
        { products: { none: {} } },
        { products: { some: { active: true, isDraft: false } } },
      ],
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      unit: true,
    },
  });
}

export async function listStandardSupplyProductsWithPackagingMeta() {
  return prisma.product.findMany({
    where: {
      active: true,
      isDraft: false,
      type: { in: ["STANDARD", "SUPPLY"] },
      stockItemId: { not: null },
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      stockItem: {
        select: {
          unit: true,
        },
      },
      stockPackagingId: true,
      packagingConversionsAsParent: {
        select: {
          childProductId: true,
        },
      },
      packagingConversionsAsChild: {
        select: {
          parentProductId: true,
        },
      },
    },
  });
}

export async function listProductsForCategoryManager(categoryIds: string[]) {
  return prisma.product.findMany({
    where: {
      categoryId: {
        in: categoryIds,
      },
    },
    orderBy: {
      name: "asc",
    },
    select: {
      id: true,
      name: true,
      categoryId: true,
    },
  });
}

export async function getProductByIdForEdit(id: string) {
  return prisma.product.findUnique({
    where: { id },
    include: {
      stockItem: {
        select: {
          id: true,
          unit: true,
          minStock: true,
          purchaseCost: true,
          balance: {
            select: {
              quantity: true,
            },
          },
        },
      },
      stockPackaging: {
        select: {
          name: true,
          conversionFactor: true,
          balance: {
            select: {
              quantity: true,
            },
          },
        },
      },
      packagingConversionsAsParent: {
        include: {
          childProduct: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
      packagingConversionsAsChild: {
        include: {
          parentProduct: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
      composition: {
        include: {
          groups: {
            orderBy: {
              position: "asc",
            },
            include: {
              alternatives: {
                orderBy: {
                  position: "asc",
                },
                include: {
                  surchargeGroup: {
                    select: {
                      id: true,
                      name: true,
                    },
                  },
                  options: {
                    orderBy: {
                      position: "asc",
                    },
                    include: {
                      surchargeOption: {
                        select: {
                          id: true,
                          productId: true,
                          product: {
                            select: {
                              id: true,
                              name: true,
                              stockPackagingId: true,
                              stockItem: {
                                select: {
                                  unit: true,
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
              options: {
                orderBy: {
                  position: "asc",
                },
                include: {
                  stockItem: {
                    select: {
                      id: true,
                      name: true,
                      unit: true,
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
          position: "asc",
        },
      },
      comboItems: {
        include: {
          componentProduct: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
      fixedConsumptions: {
        orderBy: {
          position: "asc",
        },
        include: {
          componentProduct: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
      comboChoiceGroups: {
        orderBy: {
          position: "asc",
        },
        include: {
          alternatives: {
            orderBy: {
              position: "asc",
            },
            include: {
              surchargeGroup: {
                select: {
                  id: true,
                  name: true,
                },
              },
              options: {
                orderBy: {
                  position: "asc",
                },
                include: {
                  componentProduct: {
                    select: {
                      id: true,
                      name: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
}

export async function listStandardSupplyProductsForCombo() {
  return prisma.product.findMany({
    where: {
      active: true,
      isDraft: false,
      type: { in: ["STANDARD", "SUPPLY"] },
      stockItemId: { not: null },
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
    },
  });
}

export async function listProductSurchargeGroupsForForm() {
  const groups = await prisma.productSurchargeGroup.findMany({
    orderBy: [{ active: "desc" }, { name: "asc" }],
    include: {
      options: {
        orderBy: { position: "asc" },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              active: true,
              stockPackagingId: true,
              stockItem: {
                select: {
                  unit: true,
                  active: true,
                },
              },
            },
          },
        },
      },
    },
  });

  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    active: group.active,
    options: group.options.map((option) => ({
      id: option.id,
      productId: option.productId,
      name: option.product.name,
      unit: option.product.stockItem?.unit ?? "UNIT",
      isBottle:
        option.product.stockItem?.unit === "ML" &&
        option.product.stockPackagingId !== null,
      active: option.product.active && Boolean(option.product.stockItem?.active),
      priceSurcharge: option.priceSurcharge.toString(),
    })),
  }));
}

export type ProductFormLinkSearchKind =
  | "packaging-parent"
  | "packaging-child"
  | "combo";

export type ProductFormLinkSearchItem = {
  id: string;
  name: string;
};

export async function searchProductsForFormLink(
  kind: ProductFormLinkSearchKind,
  search: string,
  options?: {
    excludeProductId?: string;
    take?: number;
  },
): Promise<ProductFormLinkSearchItem[]> {
  const term = search.trim();
  const take = options?.take ?? 20;
  const excludeProductId = options?.excludeProductId;

  const products = await prisma.product.findMany({
    where: {
      active: true,
      isDraft: false,
      type: { in: ["STANDARD", "SUPPLY"] },
      stockItemId: { not: null },
      ...(excludeProductId ? { id: { not: excludeProductId } } : {}),
      ...(term
        ? {
            OR: [
              { name: { contains: term, mode: "insensitive" as const } },
              { code: { contains: term, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(kind === "packaging-parent"
        ? {
            stockPackagingId: null,
            packagingConversionsAsParent: { none: {} },
            stockItem: { unit: "UNIT" as const },
          }
        : {}),
      ...(kind === "combo"
        ? {
            stockItem: { is: { active: true } },
          }
        : {}),
      ...(kind === "packaging-child"
        ? {
            stockPackagingId: null,
            stockItem: { unit: "UNIT" as const },
          }
        : {}),
    },
    take,
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
    },
  });

  return products;
}

export async function getNewProductPageData() {
  const [categories, stockItems, products, surchargeGroups] = await Promise.all([
    listCategoriesByName(),
    listActiveStockItemsForProductForm(),
    listStandardSupplyProductsWithPackagingMeta(),
    listProductSurchargeGroupsForForm(),
  ]);

  const categoryProducts = await listProductsForCategoryManager(
    categories.map((category) => category.id),
  );

  return {
    categories,
    stockItems,
    products,
    categoryProducts,
    surchargeGroups,
  };
}

export async function getEditProductPageData(id: string) {
  const [product, categories, stockItems, products, surchargeGroups] =
    await Promise.all([
      getProductByIdForEdit(id),
      listCategoriesByName(),
      listActiveStockItemsForProductForm(),
      listStandardSupplyProductsWithPackagingMeta(),
      listProductSurchargeGroupsForForm(),
    ]);

  return {
    product,
    categories,
    stockItems,
    products,
    surchargeGroups,
  };
}