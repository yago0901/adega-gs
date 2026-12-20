"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireModuleAccess } from "@/lib/permissions";
import {
  approveDraftProduct,
  countDraftProducts,
  getFirstDraftProductId,
  listDraftProducts,
  type DraftListInput,
  type DraftReviewSortDir,
} from "@/modules/products/drafts";
import { listProducts, type ProductListInput } from "@/modules/products/list";
import {
  getEditProductPageData,
  getNewProductPageData,
  searchProductsForFormLink,
  type ProductFormLinkSearchKind,
} from "@/modules/products/queries";
import {
  createCategory as createCategoryRecord,
  createProduct as createProductRecord,
  deactivateProduct as deactivateProductRecord,
  deleteCategory as deleteCategoryRecord,
  reactivateProduct as reactivateProductRecord,
  updateCategory as updateCategoryRecord,
  updateProduct as updateProductRecord,
} from "@/modules/products/service";
import {
  createProductSurchargeGroup as createProductSurchargeGroupRecord,
  deleteProductSurchargeGroup as deleteProductSurchargeGroupRecord,
  listProductSurchargeGroups,
  setProductSurchargeGroupActive as setProductSurchargeGroupActiveRecord,
  updateProductSurchargeGroup as updateProductSurchargeGroupRecord,
} from "@/modules/products/surcharges";

function revalidateSurchargeData() {
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/products/additions");
  revalidatePath("/dashboard/pos");
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function listProductSurchargeGroupsAction() {
  await requireModuleAccess("PRODUCTS");
  const groups = await listProductSurchargeGroups();

  return groups.map((group) => ({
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
  }));
}

export async function createProductSurchargeGroupAction(formData: FormData) {
  await requireModuleAccess("PRODUCTS");

  try {
    await createProductSurchargeGroupRecord(formData);
    revalidateSurchargeData();
    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: getErrorMessage(error, "Não foi possível criar o grupo."),
    };
  }
}

export async function updateProductSurchargeGroupAction(
  id: string,
  formData: FormData,
) {
  await requireModuleAccess("PRODUCTS");

  try {
    await updateProductSurchargeGroupRecord(id, formData);
    revalidateSurchargeData();
    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: getErrorMessage(error, "Não foi possível salvar o grupo."),
    };
  }
}

export async function setProductSurchargeGroupActiveAction(
  id: string,
  active: boolean,
) {
  await requireModuleAccess("PRODUCTS");

  try {
    await setProductSurchargeGroupActiveRecord(id, active);
    revalidateSurchargeData();
    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: getErrorMessage(error, "Não foi possível atualizar o grupo."),
    };
  }
}

export async function deleteProductSurchargeGroupAction(id: string) {
  await requireModuleAccess("PRODUCTS");

  try {
    await deleteProductSurchargeGroupRecord(id);
    revalidateSurchargeData();
    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error: getErrorMessage(error, "Não foi possível excluir o grupo."),
    };
  }
}

export async function listProductsAction(input: ProductListInput = {}) {
  await requireModuleAccess("PRODUCTS");
  return listProducts(input);
}

export async function listDraftProductsAction(input: DraftListInput = {}) {
  await requireModuleAccess("PRODUCTS");
  return listDraftProducts(input);
}

export async function countDraftProductsAction() {
  await requireModuleAccess("PRODUCTS");
  return countDraftProducts();
}

export async function getFirstDraftProductIdAction(
  afterId?: string | null,
  sortDir: DraftReviewSortDir = "asc",
) {
  await requireModuleAccess("PRODUCTS");
  return getFirstDraftProductId(afterId, sortDir);
}

export async function createCategory(formData: FormData) {
  await requireModuleAccess("PRODUCTS");

  await createCategoryRecord(formData);

  revalidatePath("/dashboard/products/new");
  revalidatePath("/dashboard/products");
}

export async function deleteCategory(
  categoryId: string,
  targetCategoryId?: string,
) {
  await requireModuleAccess("PRODUCTS");

  await deleteCategoryRecord(categoryId, targetCategoryId);

  revalidatePath("/dashboard/products/new");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/pos");
  revalidatePath("/dashboard");
}

export async function updateCategory(categoryId: string, name: string) {
  await requireModuleAccess("PRODUCTS");

  await updateCategoryRecord(categoryId, name);

  revalidatePath("/dashboard/products/new");
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/pos");
  revalidatePath("/dashboard");
}

export async function listCategoriesWithProductsAction() {
  await requireModuleAccess("PRODUCTS");

  const { prisma } = await import("@/lib/prisma");

  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      products: {
        where: { isDraft: false },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          code: true,
          active: true,
        },
      },
    },
  });

  return categories;
}

export async function createProduct(formData: FormData) {
  const session = await requireModuleAccess("PRODUCTS");

  const { revalidateStock } = await createProductRecord(
    formData,
    session.user.id,
  );

  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/pos");
  revalidatePath("/dashboard");

  if (revalidateStock) {
    revalidatePath("/dashboard/stock");
    revalidatePath("/dashboard/stock/movements");
  }

  redirect("/dashboard/products");
}

export async function updateProduct(id: string, formData: FormData) {
  const session = await requireModuleAccess("PRODUCTS");

  await updateProductRecord(id, formData, session.user.id);

  revalidatePath("/dashboard/products");
  revalidatePath(`/dashboard/products/${id}/edit`);
  revalidatePath("/dashboard/stock");
  revalidatePath("/dashboard/stock/movements");
  revalidatePath("/dashboard/pos");
  revalidatePath("/dashboard");

  redirect("/dashboard/products");
}

function revalidateProductVisibility() {
  revalidatePath("/dashboard/products");
  revalidatePath("/dashboard/stock");
  revalidatePath("/dashboard/pos");
  revalidatePath("/dashboard");
}

export async function deactivateProduct(id: string) {
  await requireModuleAccess("PRODUCTS");

  try {
    await deactivateProductRecord(id);
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível desativar o produto.",
    };
  }

  revalidateProductVisibility();

  return { success: true as const };
}

export async function reactivateProduct(id: string) {
  await requireModuleAccess("PRODUCTS");

  try {
    await reactivateProductRecord(id);
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível reativar o produto.",
    };
  }

  revalidateProductVisibility();

  return { success: true as const };
}

function mapNewProductFormOptions(
  products: Awaited<
    ReturnType<typeof getNewProductPageData>
  >["products"],
) {
  return {
    comboProducts: products.map((product) => ({
      id: product.id,
      name: product.name,
    })),
    packagingChildProducts: products
      .filter(
        (product) =>
          product.stockItem?.unit === "UNIT" &&
          product.stockPackagingId === null,
      )
      .map((product) => ({
        id: product.id,
        name: product.name,
      })),
    packagingParentProducts: products
      .filter(
        (product) =>
          product.stockItem?.unit === "UNIT" &&
          product.stockPackagingId === null &&
          product.packagingConversionsAsParent.length === 0,
      )
      .map((product) => ({
        id: product.id,
        name: product.name,
      })),
  };
}

export async function getProductFormDataAction() {
  await requireModuleAccess("PRODUCTS");

  const { categories, stockItems, products, categoryProducts, surchargeGroups } =
    await getNewProductPageData();

  return {
    categories: categories.map((category) => ({
      id: category.id,
      name: category.name,
    })),
    stockItems,
    surchargeGroups,
    categoryProducts,
    ...mapNewProductFormOptions(products),
  };
}

export async function searchProductsForFormLinkAction(input: {
  kind: ProductFormLinkSearchKind;
  search: string;
  excludeProductId?: string;
}) {
  await requireModuleAccess("PRODUCTS");
  return searchProductsForFormLink(input.kind, input.search, {
    excludeProductId: input.excludeProductId,
  });
}

export async function getProductEditDataAction(id: string) {
  await requireModuleAccess("PRODUCTS");

  const { product, categories, stockItems, products, surchargeGroups } =
    await getEditProductPageData(id);

  if (!product || !product.active) {
    return { error: "Produto não encontrado." as const };
  }

  if (product.type === "COMPOSITE") {
    return { error: "Este tipo de produto não pode ser editado aqui." as const };
  }

  const conversionFactor =
    product.stockPackaging?.conversionFactor.toNumber() ?? 1;

  const packagingSources = product.packagingConversionsAsChild.map(
    (conversion) => ({
      parentProductId: conversion.parentProductId,
      parentProductName: conversion.parentProduct.name,
      quantity: conversion.quantity.toString(),
    }),
  );
  const childConversion = product.packagingConversionsAsParent[0] ?? null;

  const packagingMode = product.stockPackaging
    ? "SELF"
    : packagingSources.length > 0 || childConversion
      ? "CHILD"
      : "NONE";

  const relatedPackagingProducts = [
    ...(childConversion
      ? [childConversion.childProduct]
      : []),
    ...product.packagingConversionsAsChild.map((conversion) => ({
      id: conversion.parentProduct.id,
      name: conversion.parentProduct.name,
    })),
  ];

  const productsForForm = Array.from(
    new Map(
      [...products, ...relatedPackagingProducts].map((item) => [
        item.id,
        item,
      ]),
    ).values(),
  ).filter((item) => item.id !== product.id);

  const selectedChildId = childConversion?.childProduct.id ?? "";
  const selectedParentIds = new Set(
    product.packagingConversionsAsChild.map(
      (conversion) => conversion.parentProductId,
    ),
  );

  const packagingChildProducts = productsForForm
    .filter((item) => {
      // Mantém o produto já vinculado, mesmo que a regra atual o exclua.
      if (item.id === selectedChildId) return true;
      const meta = products.find((candidate) => candidate.id === item.id);
      if (!meta) return true;
      return (
        meta.stockItem?.unit === "UNIT" &&
        meta.stockPackagingId === null
      );
    })
    .map((item) => ({ id: item.id, name: item.name }));

  const packagingParentProducts = productsForForm
    .filter((item) => {
      if (selectedParentIds.has(item.id)) return true;
      const meta = products.find((candidate) => candidate.id === item.id);
      if (!meta) return true;
      return (
        meta.stockItem?.unit === "UNIT" &&
        meta.stockPackagingId === null &&
        meta.packagingConversionsAsParent.length === 0
      );
    })
    .map((item) => ({ id: item.id, name: item.name }));

  return {
    product: {
      id: product.id,
      code: product.code,
      barcode: product.barcode ?? "",
      name: product.name,
      description: product.description ?? "",
      imageUrl: product.imageUrl ?? "",
      categoryId: product.categoryId,
      type: product.type,
      salePrice: product.salePrice.toString(),
      unit: product.stockItem?.unit ?? "UNIT",
      packagingMode,
      isSelfPackaging: Boolean(product.stockPackaging),
      packagingName: product.stockPackaging?.name ?? "",
      packagingConversionFactor: product.stockPackaging
        ? String(product.stockPackaging.conversionFactor.toNumber())
        : "",
      minStock: product.stockItem
        ? String(product.stockItem.minStock.toNumber() / conversionFactor)
        : "0",
      purchaseCost: product.stockItem
        ? String(product.stockItem.purchaseCost.toNumber() * conversionFactor)
        : "0",
      hasStockItem: Boolean(product.stockItem),
      initialStock: product.stockPackaging
        ? String(product.stockPackaging.balance?.quantity.toNumber() ?? 0)
        : String(product.stockItem?.balance?.quantity.toNumber() ?? 0),
      initialOpenQuantity: product.stockPackaging
        ? String(product.stockItem?.balance?.quantity.toNumber() ?? 0)
        : "0",
      packagingChildProductId: selectedChildId,
      packagingChildProductName: childConversion?.childProduct.name ?? "",
      packagingChildQuantity: childConversion?.quantity.toString() ?? "",
      packagingSources,
    },
    categories: categories.map((category) => ({
      id: category.id,
      name: category.name,
    })),
    stockItems,
    surchargeGroups,
    comboProducts: productsForForm.map((item) => ({
      id: item.id,
      name: item.name,
    })),
    packagingChildProducts,
    packagingParentProducts,
    packagingProducts: productsForForm.map((item) => ({
      id: item.id,
      name: item.name,
    })),
    initialCompositionGroups:
      product.composition?.groups.map((group) => ({
        name: group.name,
        kind: group.kind,
        pricingKey: group.pricingKey,
        required: group.minSelections > 0,
        total: group.maxSelections,
        alternatives: group.alternatives.map((alternative) => ({
          surchargeGroupId: alternative.surchargeGroupId,
          priceAdjustment: alternative.priceAdjustment.toString(),
          options: alternative.options.map((option) => ({
            surchargeOptionId: option.surchargeOptionId,
            productId: option.surchargeOption.productId,
            name: option.surchargeOption.product.name,
            unit: option.surchargeOption.product.stockItem?.unit ?? "UNIT",
            isBottle:
              option.surchargeOption.product.stockItem?.unit === "ML" &&
              option.surchargeOption.product.stockPackagingId !== null,
            quantity: option.quantity.toString(),
          })),
        })),
      })) ?? [],
    initialFixedConsumptions: product.fixedConsumptions.map((item) => ({
      componentProductId: item.componentProductId,
      componentName: item.componentProduct.name,
      quantity: item.quantity.toString(),
    })),
    initialComboItems: product.comboItems.map((item) => ({
      componentProductId: item.componentProductId,
      quantity: item.quantity.toNumber(),
    })),
    initialComboItemNames: Object.fromEntries(
      [
        ...product.comboItems.map((item) => item.componentProduct),
        ...product.comboChoiceGroups.flatMap((group) =>
          group.alternatives.flatMap((alternative) =>
            alternative.options.map((option) => option.componentProduct),
          ),
        ),
      ].map((component) => [component.id, component.name]),
    ),
    initialComboChoiceGroups: product.comboChoiceGroups.map((group) => ({
      name: group.name,
      kind: group.kind,
      alternatives: group.alternatives.map((alternative) => ({
        name: alternative.surchargeGroup.name,
        surchargeGroupId: alternative.surchargeGroupId,
        priceAdjustment: alternative.priceAdjustment.toString(),
        required: alternative.minSelections > 0,
        total: alternative.maxSelections,
        options: alternative.options.map((option) => ({
          componentProductId: option.componentProductId,
          componentName: option.componentProduct.name,
          quantity: option.quantity.toString(),
        })),
      })),
    })),
  };
}

export async function saveProduct(formData: FormData, id?: string) {
  const session = await requireModuleAccess("PRODUCTS");

  try {
    if (id) {
      await updateProductRecord(id, formData, session.user.id);
      revalidatePath(`/dashboard/products/${id}/edit`);
      revalidatePath("/dashboard/stock");
      revalidatePath("/dashboard/stock/movements");
    } else {
      const { revalidateStock } = await createProductRecord(
        formData,
        session.user.id,
      );

      if (revalidateStock) {
        revalidatePath("/dashboard/stock");
        revalidatePath("/dashboard/stock/movements");
      }
    }

    revalidatePath("/dashboard/products");
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard");

    return { success: true as const };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Não foi possível salvar.",
    };
  }
}

export async function approveAndSaveDraftProduct(
  formData: FormData,
  id: string,
  sortDir: DraftReviewSortDir = "asc",
) {
  const session = await requireModuleAccess("PRODUCTS");

  try {
    await updateProductRecord(id, formData, session.user.id);
    await approveDraftProduct(id);

    const nextId = await getFirstDraftProductId(id, sortDir);

    revalidatePath("/dashboard/products");
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/stock");
    revalidatePath("/dashboard");

    return { success: true as const, nextId };
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível aprovar o produto.",
    };
  }
}