import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getText } from "@/shared/form";

export const PRODUCT_TYPES = [
  "STANDARD",
  "SUPPLY",
  "FRACTIONAL",
  "COMBO",
] as const;

export type SupportedProductType = (typeof PRODUCT_TYPES)[number];

function getNumber(formData: FormData, field: string) {
  const value = getText(formData, field).replace(",", ".");
  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    throw new Error(`Valor inválido: ${field}`);
  }

  return number;
}

function getInteger(formData: FormData, field: string) {
  const value = getText(formData, field);
  const number = Number(value.replace(",", "."));

  if (!Number.isSafeInteger(number) || number < 0) {
    throw new Error(`Informe uma quantidade inteira válida: ${field}`);
  }

  return number;
}

async function generateProductCode(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(824731905)`;

  const products = await tx.product.findMany({
    select: {
      code: true,
    },
  });

  const highestCode = products.reduce((highest, product) => {
    if (!/^\d+$/.test(product.code)) {
      return highest;
    }

    const numericCode = Number(product.code);

    return Number.isSafeInteger(numericCode)
      ? Math.max(highest, numericCode)
      : highest;
  }, 0);

  return String(highestCode + 1).padStart(8, "0");
}

function getOptionalNumber(formData: FormData, field: string) {
  const value = getText(formData, field);

  if (!value) return null;

  const number = Number(value.replace(",", "."));

  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`Informe um valor maior que zero: ${field}`);
  }

  return number;
}

function getRepeatedTexts(formData: FormData, field: string) {
  return formData.getAll(field).map((value) => String(value).trim());
}

function parseRepeatedNumber(value: string, field: string) {
  const number = Number(value.replace(",", "."));

  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new Error(
      `Informe uma quantidade inteira maior que zero em ${field}.`,
    );
  }

  return number;
}

type CompositionGroupInput = {
  name: string;
  minSelections: number;
  maxSelections: number;
  position: number;
  options: {
    stockItemId: string;
    quantity: number;
    position: number;
  }[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseCompositionGroups(
  formData: FormData,
): CompositionGroupInput[] {
  const raw = getText(formData, "compositionGroups");

  if (!raw) {
    throw new Error("Configure a ficha técnica da dose.");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("A ficha técnica contém dados inválidos.");
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("Adicione pelo menos um grupo à ficha técnica.");
  }

  return parsed.map((value, groupIndex) => {
    if (!isRecord(value)) {
      throw new Error(`Grupo ${groupIndex + 1} inválido.`);
    }

    const name = value.name;
    const minSelections = Number(value.minSelections);
    const rawOptions = value.options;

    if (
      typeof name !== "string" ||
      !name.trim() ||
      !Array.isArray(rawOptions) ||
      rawOptions.length === 0
    ) {
      throw new Error(
        `Configure corretamente o grupo ${groupIndex + 1}.`,
      );
    }

    if (![0, 1].includes(minSelections)) {
      throw new Error("Configuração de grupo inválida.");
    }

    const total =
      value.total === undefined || value.total === null
        ? 1
        : Number(value.total);

    if (!Number.isSafeInteger(total) || total <= 0) {
      throw new Error(
        `Informe a quantidade máxima do grupo "${name}".`,
      );
    }

    const options = rawOptions.map((rawOption, optionIndex) => {
      if (!isRecord(rawOption)) {
        throw new Error(`Opção inválida no grupo "${name}".`);
      }

      const stockItemId = rawOption.stockItemId;
      const quantity = Number(rawOption.quantity);

      if (
        typeof stockItemId !== "string" ||
        !stockItemId.trim()
      ) {
        throw new Error(
          `Selecione um ingrediente no grupo "${name}".`,
        );
      }

      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        throw new Error(
          `Informe uma quantidade inteira maior que zero no grupo "${name}".`,
        );
      }

      return {
        stockItemId,
        quantity,
        position: optionIndex,
      };
    });

    if (
      new Set(options.map((option) => option.stockItemId)).size !==
      options.length
    ) {
      throw new Error(
        `O mesmo ingrediente não pode aparecer duas vezes no grupo "${name}".`,
      );
    }

    return {
      name: name.trim(),
      minSelections,
      maxSelections: total,
      position: groupIndex,
      options,
    };
  });
}

type ComboChoiceGroupInput = {
  name: string;
  minSelections: number;
  maxSelections: number;
  position: number;
  options: {
    componentProductId: string;
    quantity: number;
    position: number;
  }[];
};

function parseComboChoiceGroups(
  formData: FormData,
): ComboChoiceGroupInput[] {
  const raw = getText(formData, "comboChoiceGroups");

  if (!raw) {
    return [];
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("As escolhas do combo contêm dados inválidos.");
  }

  if (!Array.isArray(parsed)) {
    throw new Error("As escolhas do combo contêm dados inválidos.");
  }

  return parsed.map((value, groupIndex) => {
    if (!isRecord(value)) {
      throw new Error(`Escolha ${groupIndex + 1} do combo inválida.`);
    }

    const name = value.name;
    const minSelections = Number(value.minSelections);
    const rawOptions = value.options;

    if (
      typeof name !== "string" ||
      !name.trim() ||
      !Array.isArray(rawOptions) ||
      rawOptions.length === 0
    ) {
      throw new Error(
        `Configure corretamente a escolha ${groupIndex + 1} do combo.`,
      );
    }

    if (![0, 1].includes(minSelections)) {
      throw new Error("Configuração de escolha do combo inválida.");
    }

    const total = Number(value.total);

    if (!Number.isSafeInteger(total) || total <= 0) {
      throw new Error(
        `Informe a quantidade total de unidades da escolha "${name}".`,
      );
    }

    const options = rawOptions.map((rawOption, optionIndex) => {
      if (!isRecord(rawOption)) {
        throw new Error(`Opção inválida na escolha "${name}".`);
      }

      const componentProductId = rawOption.componentProductId;

      if (
        typeof componentProductId !== "string" ||
        !componentProductId.trim()
      ) {
        throw new Error(`Selecione um produto na escolha "${name}".`);
      }

      return {
        componentProductId,
        quantity: 1,
        position: optionIndex,
      };
    });

    if (
      new Set(options.map((option) => option.componentProductId)).size !==
      options.length
    ) {
      throw new Error(
        `O mesmo produto não pode aparecer duas vezes na escolha "${name}".`,
      );
    }

    return {
      name: name.trim(),
      minSelections,
      maxSelections: total,
      position: groupIndex,
      options,
    };
  });
}

async function assertComboComponents(
  tx: Prisma.TransactionClient,
  productIds: string[],
  selfId?: string,
) {
  const uniqueIds = [...new Set(productIds)];

  if (uniqueIds.length === 0) {
    return;
  }

  if (selfId && uniqueIds.includes(selfId)) {
    throw new Error("Um combo não pode conter a si próprio.");
  }

  const components = await tx.product.findMany({
    where: {
      id: { in: uniqueIds },
      active: true,
      type: { in: ["STANDARD", "SUPPLY"] },
      stockItem: {
        is: {
          active: true,
        },
      },
    },
    select: { id: true },
  });

  if (components.length !== uniqueIds.length) {
    throw new Error(
      "Um ou mais componentes não são produtos comuns ativos com estoque vinculado.",
    );
  }
}

type FixedConsumptionInput = {
  componentProductId: string;
  quantity: number;
  position: number;
};

function parseFixedConsumptions(formData: FormData): FixedConsumptionInput[] {
  const raw = getText(formData, "fixedConsumptions");

  if (!raw) {
    return [];
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("O consumo fixo contém dados inválidos.");
  }

  if (!Array.isArray(parsed)) {
    throw new Error("O consumo fixo contém dados inválidos.");
  }

  const items = parsed.map((value, index) => {
    if (!isRecord(value)) {
      throw new Error(`Consumo fixo ${index + 1} inválido.`);
    }

    const componentProductId = value.componentProductId;
    const quantity = Number(value.quantity);

    if (typeof componentProductId !== "string" || !componentProductId.trim()) {
      throw new Error(`Selecione o insumo do consumo fixo ${index + 1}.`);
    }

    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      Number(quantity.toFixed(3)) !== quantity
    ) {
      throw new Error(
        "Informe uma quantidade maior que zero, com até 3 casas decimais, no consumo fixo.",
      );
    }

    return {
      componentProductId: componentProductId.trim(),
      quantity,
      position: index,
    };
  });

  if (
    new Set(items.map((item) => item.componentProductId)).size !== items.length
  ) {
    throw new Error(
      "O mesmo insumo não pode aparecer duas vezes no consumo fixo.",
    );
  }

  return items;
}

const validTypes = [
  "STANDARD",
  "SUPPLY",
  "FRACTIONAL",
  "COMPOSITE",
  "COMBO",
] as const;

const validUnits = ["UNIT", "ML", "GRAM"] as const;

type ProductTypeValue = (typeof validTypes)[number];
type StockUnitValue = (typeof validUnits)[number];

function validateType(type: string): asserts type is ProductTypeValue {
  if (!validTypes.includes(type as ProductTypeValue)) {
    throw new Error("Tipo de produto inválido.");
  }
}

function validateUnit(unit: string): asserts unit is StockUnitValue {
  if (!validUnits.includes(unit as StockUnitValue)) {
    throw new Error("Unidade de estoque inválida.");
  }
}

export async function createCategory(formData: FormData) {
  const name = getText(formData, "name");

  if (name.length < 2) {
    throw new Error("Informe um nome válido para a categoria.");
  }

  await prisma.category.create({
    data: { name },
  });
}


export async function deleteCategory(
  categoryId: string,
  targetCategoryId?: string,
) {
  if (!categoryId) {
    throw new Error("Categoria inválida.");
  }

  if (targetCategoryId === categoryId) {
    throw new Error(
      "Selecione uma categoria diferente da que será excluída.",
    );
  }

  await prisma.$transaction(
    async (tx) => {
      const category = await tx.category.findUnique({
        where: { id: categoryId },
        select: { id: true },
      });

      if (!category) {
        throw new Error("Categoria não encontrada.");
      }

      const productsCount = await tx.product.count({
        where: { categoryId },
      });

      if (productsCount > 0) {
        if (!targetCategoryId) {
          throw new Error(
            "Esta categoria possui produtos. Selecione outra categoria para transferi-los.",
          );
        }

        const targetCategory = await tx.category.findUnique({
          where: { id: targetCategoryId },
          select: { id: true },
        });

        if (!targetCategory) {
          throw new Error("Categoria de destino não encontrada.");
        }

        await tx.product.updateMany({
          where: { categoryId },
          data: { categoryId: targetCategoryId },
        });
      }

      await tx.category.delete({
        where: { id: categoryId },
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}


export async function createProduct(formData: FormData, userId: string) {
  const code = getText(formData, "code");
  const barcode = getText(formData, "barcode") || null;
  const name = getText(formData, "name");
  const description = getText(formData, "description") || null;
  const imageUrl = getText(formData, "imageUrl") || null;
  const categoryId = getText(formData, "categoryId");

  const type = getText(formData, "type");

  const packagingMode = getText(formData, "packagingMode") || "NONE";

  const salePrice = getNumber(formData, "salePrice");

  const purchaseCost = getNumber(formData, "purchaseCost");

  if (!name || !categoryId) {
    throw new Error("Preencha nome e categoria.");
  }

  validateType(type);

  if (type === "COMPOSITE") {
    throw new Error(
      "O tipo Composição não é utilizado. Cadastre esse produto como Dose.",
    );
  }

  const isRecipe = type === "FRACTIONAL";
  const isCombo = type === "COMBO";

  if (isRecipe || isCombo) {
    const initialStock = getInteger(formData, "initialStock");
    const initialOpenQuantity = getInteger(
      formData,
      "initialOpenQuantity",
    );

    if (initialStock > 0 || initialOpenQuantity > 0) {
      throw new Error("Doses e combos não possuem estoque próprio.");
    }

    const compositionGroups = isRecipe
      ? parseCompositionGroups(formData)
      : [];

    const fixedConsumptions = isRecipe ? parseFixedConsumptions(formData) : [];

    const comboIds = getRepeatedTexts(
      formData,
      "comboProductId",
    );

    const comboQuantities = getRepeatedTexts(
      formData,
      "comboQuantity",
    );

    const comboChoiceGroups = isCombo
      ? parseComboChoiceGroups(formData)
      : [];

    if (isCombo) {
      if (comboIds.length !== comboQuantities.length) {
        throw new Error("Adicione pelo menos um produto ao combo.");
      }

      if (comboIds.length === 0 && comboChoiceGroups.length === 0) {
        throw new Error(
          "Adicione pelo menos um produto fixo ou uma escolha ao combo.",
        );
      }

      if (new Set(comboIds).size !== comboIds.length) {
        throw new Error(
          "O mesmo produto não pode aparecer duas vezes no combo. Some as quantidades em uma única linha.",
        );
      }
    }

    const comboItems = isCombo
      ? comboIds.map((componentProductId, index) => ({
        componentProductId,
        quantity: parseRepeatedNumber(
          comboQuantities[index],
          "produto do combo",
        ),
      }))
      : [];

    await prisma.$transaction(async (tx) => {
      const category = await tx.category.findUnique({
        where: { id: categoryId },
      });

      if (!category) {
        throw new Error("Categoria não encontrada.");
      }

      const productCode = code || await generateProductCode(tx);

      if (isRecipe) {
        await assertComboComponents(
          tx,
          fixedConsumptions.map((item) => item.componentProductId),
        );

        const stockItemIds = [
          ...new Set(
            compositionGroups.flatMap((group) =>
              group.options.map((option) => option.stockItemId),
            ),
          ),
        ];

        const ingredients = await tx.stockItem.findMany({
          where: {
            id: { in: stockItemIds },
            active: true,
          },
          select: { id: true },
        });

        if (ingredients.length !== stockItemIds.length) {
          throw new Error(
            "Um ou mais ingredientes não existem ou estão inativos.",
          );
        }

        await tx.product.create({
          data: {
            code: productCode,
            barcode,
            name,
            description,
            imageUrl,
            type: "FRACTIONAL",
            salePrice,
            categoryId,
            fixedConsumptions: {
              create: fixedConsumptions,
            },
            composition: {
              create: {
                groups: {
                  create: compositionGroups.map((group) => ({
                    name: group.name,
                    minSelections: group.minSelections,
                    maxSelections: group.maxSelections,
                    position: group.position,
                    options: {
                      create: group.options,
                    },
                  })),
                },
              },
            },
          },
        });
      }

      if (isCombo) {
        await assertComboComponents(tx, [
          ...comboItems.map((item) => item.componentProductId),
          ...comboChoiceGroups.flatMap((group) =>
            group.options.map((option) => option.componentProductId),
          ),
        ]);

        await tx.product.create({
          data: {
            code: productCode,
            barcode,
            name,
            description,
            imageUrl,
            type: "COMBO",
            salePrice,
            categoryId,
            comboItems: {
              create: comboItems,
            },
            comboChoiceGroups: {
              create: comboChoiceGroups.map((group) => ({
                name: group.name,
                minSelections: group.minSelections,
                maxSelections: group.maxSelections,
                position: group.position,
                options: {
                  create: group.options,
                },
              })),
            },
          },
        });
      }
    });

    return { revalidateStock: false };
  }

  if (type !== "STANDARD" && type !== "SUPPLY") {
    throw new Error("Tipo de produto não suportado.");
  }

  const unit = getText(formData, "unit");
  validateUnit(unit);

  const minStock = getInteger(formData, "minStock");
  const initialStock = getInteger(formData, "initialStock");
  const initialOpenQuantity = getInteger(
    formData,
    "initialOpenQuantity",
  );

  if (!["NONE", "SELF", "CHILD"].includes(packagingMode)) {
    throw new Error("Tipo de embalagem inválido.");
  }


  const hasSelfPackaging = packagingMode === "SELF";

  const packagingName = getText(formData, "packagingName");

  const packagingConversionFactor = hasSelfPackaging
    ? getOptionalNumber(formData, "packagingConversionFactor")
    : null;

  const packagingChildProductId =
    packagingMode === "CHILD"
      ? getText(formData, "packagingChildProductId")
      : "";

  const hasChildPackaging = Boolean(packagingChildProductId);

  const packagingChildQuantity = packagingChildProductId
    ? getOptionalNumber(formData, "packagingChildQuantity")
    : null;

  const packagingParentProductId =
    packagingMode === "CHILD"
      ? getText(formData, "packagingParentProductId")
      : "";


  const packagingParentQuantity = packagingParentProductId
    ? getOptionalNumber(formData, "packagingParentQuantity")
    : null;

  const packagingFactors = [
    packagingConversionFactor,
    packagingParentQuantity,
    packagingChildQuantity,
  ];

  if (
    packagingParentProductId &&
    packagingParentProductId === packagingChildProductId
  ) {
    throw new Error(
      "O produto de origem e o produto gerado não podem ser o mesmo.",
    );
  }

  if (
    packagingFactors.some(
      (value) =>
        value !== null &&
        (!Number.isSafeInteger(value) || value <= 0),
    )
  ) {
    throw new Error(
      "As quantidades de conversão das embalagens devem ser números inteiros maiores que zero.",
    );
  }


  if (hasSelfPackaging) {
    if (!packagingName || packagingConversionFactor === null) {
      throw new Error(
        "Informe o nome e a quantidade por embalagem.",
      );
    }
  }

  if (packagingParentProductId) {
    if (hasSelfPackaging || unit !== "UNIT") {
      throw new Error(
        "Um produto originado de outra embalagem precisa utilizar estoque em unidades.",
      );
    }

    if (packagingParentQuantity === null) {
      throw new Error(
        "Informe a quantidade gerada pela embalagem de origem.",
      );
    }
  }

  if (hasChildPackaging) {
    if (unit !== "UNIT") {
      throw new Error(
        "Uma embalagem de outro produto deve utilizar a unidade Unidade.",
      );
    }

    if (!packagingChildProductId || packagingChildQuantity === null) {
      throw new Error(
        "Selecione o produto gerado pela embalagem e informe a quantidade.",
      );
    }

    if (initialOpenQuantity > 0) {
      throw new Error(
        "Embalagens comerciais não possuem quantidade aberta. Informe somente a quantidade de embalagens fechadas.",
      );
    }
  }

  if (!hasSelfPackaging && !hasChildPackaging && initialOpenQuantity > 0) {
    throw new Error(
      "O saldo já aberto exige uma embalagem configurada.",
    );
  }

  await prisma.$transaction(async (tx) => {
    const category = await tx.category.findUnique({
      where: { id: categoryId },
    });

    if (!category) {
      throw new Error("Categoria não encontrada.");
    }

    const productCode = code || await generateProductCode(tx);

    let childProduct = null;

    if (hasChildPackaging) {
      childProduct = await tx.product.findFirst({
        where: {
          id: packagingChildProductId,
          active: true,
          type: { in: ["STANDARD", "SUPPLY"] },
          stockItem: {
            is: {
              active: true,
              unit: "UNIT",
            },
          },
          stockPackagingId: null,
          packagingParentProducts: {
            none: {},
          },
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (!childProduct) {
        throw new Error(
          "O produto filho precisa estar ativo, possuir estoque próprio em unidades e não ter outro produto de origem.",
        );
      }
    }

    let parentProduct = null;

    if (packagingParentProductId) {
      parentProduct = await tx.product.findFirst({
        where: {
          id: packagingParentProductId,
          active: true,
          type: { in: ["STANDARD", "SUPPLY"] },
          stockItem: {
            is: {
              active: true,
              unit: "UNIT",
            },
          },
          stockPackagingId: null,
          packagingChildProductId: null,
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (!parentProduct) {
        throw new Error(
          "O produto de origem não está disponível ou já possui outro produto vinculado.",
        );
      }
    }

    const factor = hasSelfPackaging
      ? packagingConversionFactor!
      : 1;

    const stockItem = await tx.stockItem.create({
      data: {
        name,
        unit,
        minStock: hasSelfPackaging ? minStock * factor : minStock,
        purchaseCost: hasSelfPackaging
          ? purchaseCost / factor
          : purchaseCost,
        balance: {
          create: {
            quantity: hasSelfPackaging
              ? initialOpenQuantity
              : initialStock,
          },
        },
      },
    });

    let stockPackagingId: string | undefined;

    if (hasSelfPackaging) {
      const packaging = await tx.stockPackaging.create({
        data: {
          name: packagingName,
          conversionFactor: factor,
          stockItemId: stockItem.id,
          balance: {
            create: {
              quantity: initialStock,
            },
          },
        },
      });

      stockPackagingId = packaging.id;
    }

    const newProduct = await tx.product.create({
      data: {
        code: productCode,
        barcode,
        name,
        description,
        imageUrl,
        type,
        salePrice,
        categoryId,
        stockItemId: stockItem.id,
        stockPackagingId,
        ...(hasChildPackaging
          ? {
            packagingChildProductId: childProduct!.id,
            packagingChildQuantity: packagingChildQuantity!,
          }
          : {}),
      },
    });

    if (parentProduct) {
      await tx.product.update({
        where: {
          id: parentProduct.id,
        },
        data: {
          packagingChildProductId: newProduct.id,
          packagingChildQuantity: packagingParentQuantity!,
        },
      });
    }

    if (hasSelfPackaging && initialStock > 0) {
      await tx.stockMovement.create({
        data: {
          type: "INITIAL",
          quantity: initialStock,
          unit: "UNIT",
          reason: "Estoque inicial de embalagens fechadas",
          stockItemId: stockItem.id,
          stockPackagingId,
          userId,
        },
      });
    }

    if (hasChildPackaging && initialStock > 0) {
      await tx.stockMovement.create({
        data: {
          type: "INITIAL",
          quantity: initialStock,
          unit: "UNIT",
          reason: `Estoque inicial de embalagens comerciais (${childProduct!.name})`,
          stockItemId: stockItem.id,
          userId,
        },
      });
    }

    const openQuantity = hasSelfPackaging
      ? initialOpenQuantity
      : hasChildPackaging
        ? 0
        : initialStock;

    if (openQuantity > 0) {
      await tx.stockMovement.create({
        data: {
          type: "INITIAL",
          quantity: openQuantity,
          unit,
          reason: hasSelfPackaging
            ? "Estoque inicial de produto já aberto ou avulso"
            : "Estoque inicial do cadastro",
          stockItemId: stockItem.id,
          userId,
        },
      });
    }
  });

  return { revalidateStock: true };
}

export async function updateProduct(
  id: string,
  formData: FormData,
  userId?: string,
) {
  const code = getText(formData, "code");
  const barcode = getText(formData, "barcode") || null;
  const name = getText(formData, "name");
  const description = getText(formData, "description") || null;
  const imageUrl = getText(formData, "imageUrl") || null;
  const categoryId = getText(formData, "categoryId");
  const type = getText(formData, "type");

  const packagingMode = getText(formData, "packagingMode") || "NONE";
  const packagingName = getText(formData, "packagingName");
  const packagingConversionFactor =
    packagingMode === "SELF"
      ? getOptionalNumber(formData, "packagingConversionFactor")
      : null;

  const initialStock = getInteger(formData, "initialStock");
  const initialOpenQuantity = getInteger(formData, "initialOpenQuantity");

  const salePrice = getNumber(formData, "salePrice");
  const purchaseCost = getNumber(formData, "purchaseCost");

  const packagingParentProductId =
    packagingMode === "CHILD"
      ? getText(formData, "packagingParentProductId")
      : "";

  const packagingParentQuantity = packagingParentProductId
    ? getOptionalNumber(formData, "packagingParentQuantity")
    : null;

  const packagingChildProductId =
    packagingMode === "CHILD"
      ? getText(formData, "packagingChildProductId")
      : "";

  const packagingChildQuantity = packagingChildProductId
    ? getOptionalNumber(formData, "packagingChildQuantity")
    : null;

  const packagingFactors = [
    packagingConversionFactor,
    packagingParentQuantity,
    packagingChildQuantity,
  ];

  if (
    packagingFactors.some(
      (value) =>
        value !== null &&
        (!Number.isSafeInteger(value) || value <= 0),
    )
  ) {
    throw new Error(
      "As quantidades de conversão das embalagens devem ser números inteiros maiores que zero.",
    );
  }

  if (packagingMode === "SELF") {
    if (!packagingName || packagingConversionFactor === null) {
      throw new Error(
        "Informe o nome e a quantidade por embalagem.",
      );
    }
  }

  if (packagingMode === "CHILD" && initialOpenQuantity > 0) {
    throw new Error(
      "Embalagens comerciais não possuem quantidade aberta. Informe somente a quantidade de embalagens fechadas.",
    );
  }

  if (
    packagingMode === "NONE" &&
    initialOpenQuantity > 0
  ) {
    throw new Error(
      "O saldo já aberto exige uma embalagem configurada.",
    );
  }

  if (!code || !name || !categoryId) {
    throw new Error("Preencha código, nome e categoria.");
  }

  validateType(type);

  if (type === "COMPOSITE") {
    throw new Error("O tipo Composição não é utilizado.");
  }

  await prisma.$transaction(async (tx) => {
    const [currentProduct, category] = await Promise.all([
      tx.product.findUnique({
        where: { id },
        include: {
          composition: {
            include: {
              groups: {
                include: {
                  options: true,
                },
              },
            },
          },
          comboItems: true,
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
          packagingChildProduct: {
            select: {
              id: true,
            },
          },
          packagingParentProducts: {
            select: {
              id: true,
              packagingChildQuantity: true,
            },
          },
        },
      }),
      tx.category.findUnique({
        where: { id: categoryId },
      }),
    ]);

    if (!currentProduct || !currentProduct.active) {
      throw new Error("Produto não encontrado ou inativo.");
    }

    if (!category) {
      throw new Error("Categoria não encontrada.");
    }

    if (!["NONE", "SELF", "CHILD"].includes(packagingMode)) {
      throw new Error("Tipo de controle de embalagem inválido.");
    }

    const previousType = currentProduct.type;
    const nextIsStocked = type === "STANDARD" || type === "SUPPLY";
    const previousIsStocked =
      previousType === "STANDARD" || previousType === "SUPPLY";

    // Limpa estrutura antiga quando o tipo muda.
    if (previousType === "FRACTIONAL" && type !== "FRACTIONAL") {
      await tx.productFixedConsumption.deleteMany({
        where: { productId: id },
      });

      if (currentProduct.composition) {
        await tx.compositionGroup.deleteMany({
          where: { compositionId: currentProduct.composition.id },
        });
        await tx.productComposition.delete({
          where: { id: currentProduct.composition.id },
        });
      }
    }

    if (previousType === "COMBO" && type !== "COMBO") {
      await tx.comboItem.deleteMany({
        where: { comboProductId: id },
      });
      await tx.comboChoiceGroup.deleteMany({
        where: { comboProductId: id },
      });
    }

    if (previousIsStocked && !nextIsStocked) {
      if (currentProduct.packagingParentProducts.length > 0) {
        await tx.product.updateMany({
          where: {
            id: {
              in: currentProduct.packagingParentProducts.map(
                (parent) => parent.id,
              ),
            },
            packagingChildProductId: id,
          },
          data: {
            packagingChildProductId: null,
            packagingChildQuantity: null,
          },
        });
      }

      await tx.product.update({
        where: { id },
        data: {
          stockItemId: null,
          stockPackagingId: null,
          packagingChildProductId: null,
          packagingChildQuantity: null,
        },
      });
    }

    if (packagingMode === "CHILD") {
      if (!nextIsStocked) {
        throw new Error(
          "Somente produtos comuns podem ter relações de embalagem.",
        );
      }

      if (
        packagingParentProductId === id ||
        packagingChildProductId === id
      ) {
        throw new Error(
          "Um produto não pode ter relação de embalagem consigo mesmo.",
        );
      }

      if (
        packagingParentProductId &&
        packagingParentQuantity === null
      ) {
        throw new Error(
          "Informe a quantidade gerada pelo produto de origem.",
        );
      }

      if (
        packagingChildProductId &&
        packagingChildQuantity === null
      ) {
        throw new Error(
          "Informe a quantidade gerada ao abrir este produto.",
        );
      }

      if (
        packagingParentProductId &&
        packagingParentProductId === packagingChildProductId
      ) {
        throw new Error(
          "O produto de origem e o produto gerado não podem ser o mesmo.",
        );
      }

      if (
        packagingMode === "CHILD" &&
        !packagingParentProductId &&
        !packagingChildProductId
      ) {
        throw new Error(
          "Configure pelo menos um produto de origem ou um produto gerado.",
        );
      }

      const relatedProductIds = [
        packagingParentProductId,
        packagingChildProductId,
      ].filter((productId): productId is string => Boolean(productId));

      const relatedProducts = await tx.product.findMany({
        where: {
          id: {
            in: relatedProductIds,
          },
        },
        select: {
          id: true,
          name: true,
          type: true,
          active: true,
          stockPackagingId: true,
          stockItem: {
            select: {
              active: true,
              unit: true,
            },
          },
        },
      });

      if (relatedProducts.length !== new Set(relatedProductIds).size) {
        throw new Error(
          "Um ou mais produtos relacionados não foram encontrados.",
        );
      }

      const invalidProduct = relatedProducts.find(
        (product) =>
          !product.active ||
          (product.type !== "STANDARD" && product.type !== "SUPPLY") ||
          !product.stockItem ||
          !product.stockItem.active ||
          product.stockItem.unit !== "UNIT" ||
          product.stockPackagingId !== null,
      );

      if (invalidProduct) {
        throw new Error(
          `O produto "${invalidProduct.name}" precisa estar ativo, possuir estoque próprio ativo em unidades e não ter embalagem própria.`,
        );
      }

      if (packagingChildProductId) {
        let currentChildId: string | null = packagingChildProductId;
        const visitedProducts = new Set<string>();

        while (currentChildId) {
          if (currentChildId === id) {
            throw new Error(
              "Essa relação criaria um ciclo na cadeia de embalagens.",
            );
          }

          if (visitedProducts.has(currentChildId)) {
            throw new Error(
              "Já existe um ciclo na cadeia de embalagens.",
            );
          }

          if (
            packagingParentProductId &&
            currentChildId === packagingParentProductId
          ) {
            throw new Error(
              "Essa relação criaria um ciclo na cadeia de embalagens.",
            );
          }
          visitedProducts.add(currentChildId);

          const childProductResult: { packagingChildProductId: string | null } | null =
            await tx.product.findUnique({
              where: {
                id: currentChildId,
              },
              select: {
                packagingChildProductId: true,
              },
            });

          currentChildId = childProductResult?.packagingChildProductId ?? null;

        }
      }
    }

    if (type === "FRACTIONAL") {
      const compositionGroups = parseCompositionGroups(formData);

      const fixedConsumptions = parseFixedConsumptions(formData);

      const currentFixedConsumptions = await tx.productFixedConsumption.findMany({
        where: { productId: id },
        select: { componentProductId: true },
      });

      const currentFixedIds = new Set(
        currentFixedConsumptions.map((item) => item.componentProductId),
      );

      await assertComboComponents(
        tx,
        fixedConsumptions
          .map((item) => item.componentProductId)
          .filter((componentId) => !currentFixedIds.has(componentId)),
        id,
      );

      await tx.productFixedConsumption.deleteMany({
        where: { productId: id },
      });

      if (fixedConsumptions.length > 0) {
        await tx.productFixedConsumption.createMany({
          data: fixedConsumptions.map((item) => ({
            productId: id,
            ...item,
          })),
        });
      }

      const stockItemIds = [
        ...new Set(
          compositionGroups.flatMap((group) =>
            group.options.map((option) => option.stockItemId),
          ),
        ),
      ];

      const ingredients = await tx.stockItem.findMany({
        where: {
          id: { in: stockItemIds },
          active: true,
        },
        select: { id: true },
      });

      if (ingredients.length !== stockItemIds.length) {
        throw new Error(
          "Um ou mais ingredientes não existem ou estão inativos.",
        );
      }

      const groupsData = compositionGroups.map((group) => ({
        name: group.name,
        minSelections: group.minSelections,
        maxSelections: group.maxSelections,
        position: group.position,
        options: {
          create: group.options,
        },
      }));

      const existingComposition = await tx.productComposition.findUnique({
        where: { productId: id },
        select: { id: true },
      });

      if (existingComposition) {
        await tx.compositionGroup.deleteMany({
          where: {
            compositionId: existingComposition.id,
          },
        });

        await tx.productComposition.update({
          where: {
            id: existingComposition.id,
          },
          data: {
            groups: {
              create: groupsData,
            },
          },
        });
      } else {
        await tx.productComposition.create({
          data: {
            productId: id,
            groups: {
              create: groupsData,
            },
          },
        });
      }
    }

    if (type === "COMBO") {
      const comboIds = getRepeatedTexts(
        formData,
        "comboProductId",
      );

      const comboQuantities = getRepeatedTexts(
        formData,
        "comboQuantity",
      );

      const comboChoiceGroups = parseComboChoiceGroups(formData);

      if (comboIds.length !== comboQuantities.length) {
        throw new Error("Adicione pelo menos um produto ao combo.");
      }

      if (comboIds.length === 0 && comboChoiceGroups.length === 0) {
        throw new Error(
          "Adicione pelo menos um produto fixo ou uma escolha ao combo.",
        );
      }

      if (new Set(comboIds).size !== comboIds.length) {
        throw new Error(
          "O mesmo produto não pode aparecer duas vezes no combo.",
        );
      }

      const comboItems = comboIds.map((componentProductId, index) => ({
        componentProductId,
        quantity: parseRepeatedNumber(
          comboQuantities[index],
          "produto do combo",
        ),
      }));

      await assertComboComponents(
        tx,
        [
          ...comboItems.map((item) => item.componentProductId),
          ...comboChoiceGroups.flatMap((group) =>
            group.options.map((option) => option.componentProductId),
          ),
        ],
        id,
      );

      await tx.comboItem.deleteMany({
        where: { comboProductId: id },
      });

      if (comboItems.length > 0) {
        await tx.comboItem.createMany({
          data: comboItems.map((item) => ({
            comboProductId: id,
            componentProductId: item.componentProductId,
            quantity: item.quantity,
          })),
        });
      }

      await tx.comboChoiceGroup.deleteMany({
        where: { comboProductId: id },
      });

      for (const group of comboChoiceGroups) {
        await tx.comboChoiceGroup.create({
          data: {
            comboProductId: id,
            name: group.name,
            minSelections: group.minSelections,
            maxSelections: group.maxSelections,
            position: group.position,
            options: {
              create: group.options,
            },
          },
        });
      }
    }

    let stockItemId = currentProduct.stockItemId;
    let stockPackagingId = currentProduct.stockPackagingId;

    if (nextIsStocked) {
      const unit = getText(formData, "unit");
      validateUnit(unit);
      const minStock = getInteger(formData, "minStock");
      const factor =
        packagingMode === "SELF" ? packagingConversionFactor! : 1;

      if (packagingMode === "CHILD" && unit !== "UNIT") {
        throw new Error(
          "Uma embalagem comercial deve utilizar a unidade Unidade.",
        );
      }

      if (!stockItemId || !previousIsStocked) {
        const stockItem = await tx.stockItem.create({
          data: {
            name,
            unit,
            minStock: packagingMode === "SELF" ? minStock * factor : minStock,
            purchaseCost:
              packagingMode === "SELF" ? purchaseCost / factor : purchaseCost,
            balance: {
              create: { quantity: 0 },
            },
          },
        });
        stockItemId = stockItem.id;
        stockPackagingId = null;
      } else {
        const existingStock = await tx.stockItem.findUnique({
          where: { id: stockItemId },
          select: { id: true, unit: true },
        });

        if (!existingStock) {
          throw new Error("Item de estoque do produto não encontrado.");
        }

        if (existingStock.unit !== unit) {
          const movementCount = await tx.stockMovement.count({
            where: { stockItemId },
          });
          const canChangeUnit =
            currentProduct.isDraft || movementCount === 0;

          if (!canChangeUnit) {
            throw new Error(
              "Não é possível alterar a unidade de um item que já possui controle de estoque.",
            );
          }
        }

        await tx.stockItem.update({
          where: { id: stockItemId },
          data: {
            name,
            unit,
            minStock: packagingMode === "SELF" ? minStock * factor : minStock,
            purchaseCost:
              packagingMode === "SELF" ? purchaseCost / factor : purchaseCost,
          },
        });
      }

      if (packagingMode === "SELF") {
        if (stockPackagingId) {
          await tx.stockPackaging.update({
            where: { id: stockPackagingId },
            data: {
              name: packagingName,
              conversionFactor: factor,
            },
          });
        } else {
          const packaging = await tx.stockPackaging.create({
            data: {
              name: packagingName,
              conversionFactor: factor,
              stockItemId: stockItemId!,
              balance: {
                create: { quantity: 0 },
              },
            },
          });
          stockPackagingId = packaging.id;
        }
      } else if (stockPackagingId) {
        await tx.product.update({
          where: { id },
          data: { stockPackagingId: null },
        });

        const packagingUsage = await tx.stockMovement.count({
          where: { stockPackagingId },
        });
        const packagingBalance = await tx.stockPackagingBalance.findUnique({
          where: { stockPackagingId },
          select: { quantity: true },
        });
        const hasPackagingBalance =
          packagingBalance !== null &&
          packagingBalance.quantity.toNumber() !== 0;

        // Em rascunho / sem uso real, remove a embalagem órfã para permitir reconfigurar.
        if (
          packagingUsage === 0 &&
          !hasPackagingBalance &&
          (currentProduct.isDraft || packagingMode !== "SELF")
        ) {
          await tx.stockPackagingBalance.deleteMany({
            where: { stockPackagingId },
          });
          await tx.stockPackaging.delete({
            where: { id: stockPackagingId },
          });
        }

        stockPackagingId = null;
      }

      const currentParentIds = currentProduct.packagingParentProducts.map(
        (parent) => parent.id,
      );

      if (currentParentIds.length > 0) {
        await tx.product.updateMany({
          where: {
            id: { in: currentParentIds },
            packagingChildProductId: id,
          },
          data: {
            packagingChildProductId: null,
            packagingChildQuantity: null,
          },
        });
      }

      if (packagingMode === "CHILD") {
        if (packagingParentProductId) {
          const selectedParent = await tx.product.findUnique({
            where: { id: packagingParentProductId },
            select: {
              id: true,
              packagingChildProductId: true,
            },
          });

          if (
            selectedParent?.packagingChildProductId &&
            selectedParent.packagingChildProductId !== id
          ) {
            throw new Error(
              "O produto de origem já possui outro produto filho vinculado.",
            );
          }

          await tx.product.update({
            where: { id: packagingParentProductId },
            data: {
              packagingChildProductId: id,
              packagingChildQuantity: packagingParentQuantity,
            },
          });
        }

        if (packagingChildProductId) {
          const existingChildParent = await tx.product.findFirst({
            where: { packagingChildProductId },
            select: { id: true },
          });

          if (existingChildParent && existingChildParent.id !== id) {
            throw new Error(
              "Este produto já possui outro produto pai vinculado.",
            );
          }
        }
      }

      await tx.product.update({
        where: { id },
        data: {
          stockItemId,
          stockPackagingId:
            packagingMode === "SELF" ? stockPackagingId : null,
          packagingChildProductId:
            packagingMode === "CHILD" && packagingChildProductId
              ? packagingChildProductId
              : null,
          packagingChildQuantity:
            packagingMode === "CHILD" && packagingChildProductId
              ? packagingChildQuantity
              : null,
        },
      });

      // Campos de estoque inicial só existem no modal de revisão/edição completa.
      // Na tela /edit clássica esses campos não vão no FormData — não mexe no saldo.
      const hasInitialStockFields = formData.has("initialStock");
      const operationalMovements = await tx.stockMovement.count({
        where: {
          stockItemId: stockItemId!,
          type: { not: "INITIAL" },
        },
      });

      const canApplyInitialStock =
        hasInitialStockFields &&
        (currentProduct.isDraft || operationalMovements === 0);

      if (canApplyInitialStock) {
        const openQty =
          packagingMode === "SELF"
            ? initialOpenQuantity
            : packagingMode === "CHILD"
              ? initialStock
              : initialStock;
        const closedQty = packagingMode === "SELF" ? initialStock : 0;

        await tx.stockMovement.deleteMany({
          where: {
            stockItemId: stockItemId!,
            type: "INITIAL",
          },
        });

        await tx.stockBalance.update({
          where: { stockItemId: stockItemId! },
          data: { quantity: openQty },
        });

        if (packagingMode === "SELF" && stockPackagingId) {
          await tx.stockPackagingBalance.update({
            where: { stockPackagingId },
            data: { quantity: closedQty },
          });

          if (closedQty > 0) {
            await tx.stockMovement.create({
              data: {
                type: "INITIAL",
                quantity: closedQty,
                unit: "UNIT",
                reason: "Estoque inicial de embalagens fechadas",
                stockItemId: stockItemId!,
                stockPackagingId,
                userId,
              },
            });
          }
        }

        if (packagingMode === "CHILD" && openQty > 0) {
          await tx.stockMovement.create({
            data: {
              type: "INITIAL",
              quantity: openQty,
              unit: "UNIT",
              reason: "Estoque inicial de embalagens comerciais",
              stockItemId: stockItemId!,
              userId,
            },
          });
        }

        if (packagingMode === "NONE" && openQty > 0) {
          await tx.stockMovement.create({
            data: {
              type: "INITIAL",
              quantity: openQty,
              unit,
              reason: "Estoque inicial do cadastro",
              stockItemId: stockItemId!,
              userId,
            },
          });
        }

        if (packagingMode === "SELF" && openQty > 0) {
          await tx.stockMovement.create({
            data: {
              type: "INITIAL",
              quantity: openQty,
              unit,
              reason: "Estoque inicial de produto já aberto ou avulso",
              stockItemId: stockItemId!,
              userId,
            },
          });
        }
      }
    }

    await tx.product.update({
      where: { id },
      data: {
        code,
        barcode,
        name,
        description,
        imageUrl,
        type,
        salePrice,
        categoryId,
      },
    });
  });
}

export async function deactivateProduct(id: string) {
  const result = await prisma.product.updateMany({
    where: { id, active: true },
    data: { active: false },
  });

  if (result.count === 0) {
    throw new Error("Produto não encontrado ou já está desativado.");
  }
}

export async function reactivateProduct(id: string) {
  const result = await prisma.product.updateMany({
    where: { id, active: false },
    data: { active: true },
  });

  if (result.count === 0) {
    throw new Error("Produto não encontrado ou já está ativo.");
  }
}