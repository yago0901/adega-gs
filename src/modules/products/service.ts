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

type PackagingSourceInput = {
  parentProductId: string;
  quantity: number;
};

function parsePackagingSources(
  formData: FormData,
  packagingMode: string,
): PackagingSourceInput[] {
  if (packagingMode !== "CHILD") return [];

  const parentIds = getRepeatedTexts(formData, "packagingParentProductId");
  const quantities = getRepeatedTexts(formData, "packagingParentQuantity");

  if (parentIds.length !== quantities.length) {
    throw new Error("Complete a quantidade de cada produto de origem.");
  }

  const sources: PackagingSourceInput[] = [];

  parentIds.forEach((parentProductId, index) => {
    const quantity = quantities[index];
    if (!parentProductId && !quantity) return;
    if (!parentProductId) {
      throw new Error("Selecione um produto para cada quantidade de origem.");
    }

    sources.push({
      parentProductId,
      quantity: parseRepeatedNumber(quantity, "produto de origem"),
    });
  });

  if (
    new Set(sources.map((source) => source.parentProductId)).size !==
    sources.length
  ) {
    throw new Error("Não repita o mesmo produto de origem.");
  }

  return sources;
}

async function assertNoPackagingCycle(
  tx: Prisma.TransactionClient,
  childProductId: string,
  parentProductIds: string[],
  productId?: string,
) {
  const parentIds = new Set(parentProductIds);
  const visited = new Set<string>();
  let currentProductId: string | null = childProductId;

  while (currentProductId) {
    if (currentProductId === productId || parentIds.has(currentProductId)) {
      throw new Error(
        "Essa relação criaria um ciclo na cadeia de embalagens.",
      );
    }

    if (visited.has(currentProductId)) {
      throw new Error("Já existe um ciclo na cadeia de embalagens.");
    }

    visited.add(currentProductId);
    const conversion: { childProductId: string } | null =
      await tx.productPackagingConversion.findUnique({
      where: { parentProductId: currentProductId },
      select: { childProductId: true },
      });
    currentProductId = conversion?.childProductId ?? null;
  }
}

type CompositionGroupInput = {
  name: string;
  kind: "NORMAL" | "BASE" | "PRICE_VARIANT" | "ADD_ON";
  pricingKey: string;
  minSelections: number;
  maxSelections: number;
  position: number;
  options: {
    stockItemId: string;
    quantity: number;
    position: number;
  }[];
  alternatives: {
    surchargeGroupId: string;
    priceAdjustment: number;
    position: number;
    options: {
      surchargeOptionId: string;
      quantity: number;
      position: number;
    }[];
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

  if (!Array.isArray(parsed)) {
    throw new Error("Os grupos da ficha técnica contêm dados inválidos.");
  }
  if (parsed.length === 0) {
    return [];
  }

  const groups = parsed.map((value, groupIndex) => {
    if (!isRecord(value)) {
      throw new Error(`Grupo ${groupIndex + 1} inválido.`);
    }

    const name = value.name;
    const minSelections = Number(value.minSelections);
    const kind: CompositionGroupInput["kind"] =
      value.kind === "BASE" || value.kind === "ADD_ON"
        ? value.kind
        : "PRICE_VARIANT";
    const pricingKey =
      typeof value.pricingKey === "string" && value.pricingKey.trim()
        ? value.pricingKey.trim()
        : `group-${groupIndex}`;
    const rawOptions = value.options;
    const rawAlternatives = value.alternatives;

    if (
      typeof name !== "string" ||
      !name.trim() ||
      !Array.isArray(rawOptions) ||
      !Array.isArray(rawAlternatives) ||
      (rawOptions.length === 0 && rawAlternatives.length === 0)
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
        `Informe uma quantidade máxima válida no grupo "${name}".`,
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

      if (!Number.isFinite(quantity) || quantity <= 0) {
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

    const alternatives = rawAlternatives.map(
      (rawAlternative, alternativeIndex) => {
        if (!isRecord(rawAlternative)) {
          throw new Error(`Alternativa inválida no grupo "${name}".`);
        }

        const surchargeGroupId = rawAlternative.surchargeGroupId;
        const priceAdjustment = Number(rawAlternative.priceAdjustment ?? 0);
        const rawSurchargeOptions = rawAlternative.options;

        if (
          typeof surchargeGroupId !== "string" ||
          !surchargeGroupId.trim() ||
          !Number.isFinite(priceAdjustment) ||
          priceAdjustment < 0 ||
          Number(priceAdjustment.toFixed(2)) !== priceAdjustment ||
          !Array.isArray(rawSurchargeOptions) ||
          rawSurchargeOptions.length === 0
        ) {
          throw new Error(`Configure a alternativa do grupo "${name}".`);
        }

        const surchargeOptions = rawSurchargeOptions.map(
          (rawSurchargeOption, surchargeOptionIndex) => {
            if (!isRecord(rawSurchargeOption)) {
              throw new Error(`Opção inválida na alternativa "${name}".`);
            }

            const surchargeOptionId = rawSurchargeOption.surchargeOptionId;
            const quantity = Number(rawSurchargeOption.quantity);
            if (
              typeof surchargeOptionId !== "string" ||
              !surchargeOptionId.trim() ||
              !Number.isFinite(quantity) ||
              quantity <= 0 ||
              Number(quantity.toFixed(3)) !== quantity
            ) {
              throw new Error(
                `Informe um consumo válido para cada produto da alternativa "${name}".`,
              );
            }

            return {
              surchargeOptionId,
              quantity,
              position: surchargeOptionIndex,
            };
          },
        );

        if (
          new Set(
            surchargeOptions.map((option) => option.surchargeOptionId),
          ).size !== surchargeOptions.length
        ) {
          throw new Error(
            `Um produto aparece mais de uma vez na alternativa "${name}".`,
          );
        }

        return {
          surchargeGroupId: surchargeGroupId.trim(),
          priceAdjustment,
          position: alternativeIndex,
          options: surchargeOptions,
        };
      },
    );

    if (
      new Set(options.map((option) => option.stockItemId)).size !==
      options.length
    ) {
      throw new Error(
        `O mesmo ingrediente não pode aparecer duas vezes no grupo "${name}".`,
      );
    }

    if (
      new Set(alternatives.map((alternative) => alternative.surchargeGroupId))
        .size !== alternatives.length
    ) {
      throw new Error(
        `O mesmo grupo de acréscimos não pode aparecer duas vezes em "${name}".`,
      );
    }

    return {
      name: name.trim(),
      kind,
      pricingKey,
      minSelections,
      maxSelections: total,
      position: groupIndex,
      options,
      alternatives,
    };
  });

  const baseGroups = groups.filter((group) => group.kind === "BASE");
  if (baseGroups.length > 1 || baseGroups.some((group) => group.maxSelections !== 1)) {
    throw new Error("A ficha técnica pode ter somente um grupo Base com uma escolha.");
  }

  return groups;
}

type ComboChoiceAlternativeInput = {
  name: string;
  surchargeGroupId: string;
  priceAdjustment: number;
  minSelections: number;
  maxSelections: number;
  position: number;
  options: {
    componentProductId: string;
    quantity: number;
    position: number;
  }[];
};

type ComboChoiceGroupInput = {
  name: string;
  kind: "PRICE_VARIANT" | "ADD_ON";
  position: number;
  alternatives: ComboChoiceAlternativeInput[];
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

  const groups = parsed.map((value, groupIndex) => {
    if (!isRecord(value)) {
      throw new Error(`Escolha ${groupIndex + 1} do combo inválida.`);
    }

    const name = value.name;
    const kind =
      value.kind === "PRICE_VARIANT" || value.kind === "ADD_ON"
        ? value.kind
        : undefined;
    const rawAlternatives = value.alternatives;

    if (
      typeof name !== "string" ||
      !name.trim() ||
      !kind ||
      !Array.isArray(rawAlternatives) ||
      rawAlternatives.length === 0
    ) {
      throw new Error(
        `Configure corretamente a escolha ${groupIndex + 1} do combo.`,
      );
    }

    const alternatives = rawAlternatives.map(
      (rawAlternative, alternativeIndex) => {
        if (!isRecord(rawAlternative)) {
          throw new Error(
            `Alternativa ${alternativeIndex + 1} inválida em "${name}".`,
          );
        }

        const alternativeName =
          typeof rawAlternative.name === "string"
            ? rawAlternative.name.trim()
            : "";
        const surchargeGroupId = rawAlternative.surchargeGroupId;
        const priceAdjustment =
          kind === "PRICE_VARIANT"
            ? Number(rawAlternative.priceAdjustment ?? 0)
            : 0;
        const minSelections = Number(rawAlternative.minSelections ?? 0);
        const maxSelections = Number(rawAlternative.maxSelections);
        const rawOptions = rawAlternative.options;

        if (!alternativeName) {
          throw new Error(
            `Informe o nome da alternativa ${alternativeIndex + 1} de "${name}".`,
          );
        }

        if (
          typeof surchargeGroupId !== "string" ||
          !surchargeGroupId.trim()
        ) {
          throw new Error(
            `Selecione um grupo reutilizável na alternativa "${alternativeName}".`,
          );
        }

        if (
          !Number.isFinite(priceAdjustment) ||
          priceAdjustment < 0 ||
          Number(priceAdjustment.toFixed(2)) !== priceAdjustment
        ) {
          throw new Error(
            `Informe um ajuste de preço válido na alternativa "${alternativeName}".`,
          );
        }

        if (
          !Number.isSafeInteger(minSelections) ||
          minSelections < 0 ||
          !Number.isSafeInteger(maxSelections) ||
          maxSelections <= 0 ||
          minSelections > maxSelections
        ) {
          throw new Error(
            `Informe uma quantidade máxima válida na alternativa "${alternativeName}".`,
          );
        }

        if (!Array.isArray(rawOptions) || rawOptions.length === 0) {
          throw new Error(
            `Selecione os produtos da alternativa "${alternativeName}".`,
          );
        }

        const options = rawOptions.map((rawOption, optionIndex) => {
          if (!isRecord(rawOption)) {
            throw new Error(
              `Produto inválido na alternativa "${alternativeName}".`,
            );
          }

          const componentProductId = rawOption.componentProductId;
          const quantity = Number(rawOption.quantity ?? 1);
          if (
            typeof componentProductId !== "string" ||
            !componentProductId.trim() ||
            !Number.isFinite(quantity) ||
            quantity <= 0 ||
            Number(quantity.toFixed(3)) !== quantity
          ) {
            throw new Error(
              `Selecione um produto na alternativa "${alternativeName}".`,
            );
          }

          return {
            componentProductId,
            quantity,
            position: optionIndex,
          };
        });

        if (
          new Set(options.map((option) => option.componentProductId)).size !==
          options.length
        ) {
          throw new Error(
            `O mesmo produto aparece mais de uma vez em "${alternativeName}".`,
          );
        }

        return {
          name: alternativeName,
          surchargeGroupId: surchargeGroupId.trim(),
          priceAdjustment,
          minSelections,
          maxSelections,
          position: alternativeIndex,
          options,
        };
      },
    );

    if (
      new Set(alternatives.map((alternative) => alternative.surchargeGroupId))
        .size !== alternatives.length
    ) {
      throw new Error(
        `O mesmo grupo reutilizável não pode aparecer duas vezes em "${name}".`,
      );
    }

    return {
      name: name.trim(),
      kind,
      position: groupIndex,
      alternatives,
    } satisfies ComboChoiceGroupInput;
  });

  if (groups.filter((group) => group.kind === "PRICE_VARIANT").length !== 1) {
    throw new Error(
      "O combo deve ter exatamente uma escolha que defina o preço.",
    );
  }

  return groups;
}

async function validateAndNormalizeCompositionSurchargeOptions(
  tx: Prisma.TransactionClient,
  groups: CompositionGroupInput[],
) {
  const alternatives = groups.flatMap((group) => group.alternatives);
  const optionIds = [
    ...new Set(
      alternatives.flatMap((alternative) =>
        alternative.options.map((option) => option.surchargeOptionId),
      ),
    ),
  ];
  const options = await tx.productSurchargeOption.findMany({
    where: { id: { in: optionIds } },
    include: {
      group: { select: { id: true, active: true } },
      product: {
        select: {
          active: true,
          type: true,
          stockItem: { select: { active: true, unit: true } },
        },
      },
    },
  });
  const optionsById = new Map(options.map((option) => [option.id, option]));

  for (const alternative of alternatives) {
    for (const compositionOption of alternative.options) {
      const option = optionsById.get(compositionOption.surchargeOptionId);
      if (
        !option ||
        option.groupId !== alternative.surchargeGroupId ||
        !option.group.active ||
        !option.product.active ||
        option.product.type === "FRACTIONAL" ||
        option.product.type === "COMBO" ||
        !option.product.stockItem?.active
      ) {
        throw new Error(
          "Uma ou mais opções da ficha técnica não pertencem a um grupo de acréscimos ativo ou não possuem estoque ativo.",
        );
      }

      if (option.product.stockItem.unit === "UNIT") {
        compositionOption.quantity = 1;
      }
    }
  }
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

async function assertComboSurchargeOptions(
  tx: Prisma.TransactionClient,
  alternatives: ComboChoiceAlternativeInput[],
) {
  const groupIds = [...new Set(alternatives.map((item) => item.surchargeGroupId))];
  const groups = await tx.productSurchargeGroup.findMany({
    where: { id: { in: groupIds } },
    include: {
      options: {
        include: {
          product: {
            select: {
              id: true,
              active: true,
              type: true,
              stockItem: { select: { active: true } },
            },
          },
        },
      },
    },
  });
  const groupsById = new Map(groups.map((group) => [group.id, group]));

  for (const alternative of alternatives) {
    const group = groupsById.get(alternative.surchargeGroupId);
    if (!group || !group.active) {
      throw new Error(
        `O grupo de acréscimos da alternativa "${alternative.name}" está inativo ou não existe.`,
      );
    }

    const validProductIds = new Set(
      group.options
        .filter(
          (option) =>
            option.product.active &&
            option.product.type !== "FRACTIONAL" &&
            option.product.type !== "COMBO" &&
            option.product.stockItem?.active,
        )
        .map((option) => option.productId),
    );

    if (
      alternative.options.length === 0 ||
      alternative.options.some(
        (option) => !validProductIds.has(option.componentProductId),
      )
    ) {
      throw new Error(
        `Os produtos da alternativa "${alternative.name}" não correspondem ao grupo de acréscimos selecionado.`,
      );
    }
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

export async function updateCategory(categoryId: string, rawName: string) {
  const name = rawName.trim();

  if (!categoryId) {
    throw new Error("Categoria inválida.");
  }

  if (name.length < 2) {
    throw new Error("Informe um nome válido para a categoria.");
  }

  const existing = await prisma.category.findFirst({
    where: {
      id: { not: categoryId },
      name: { equals: name, mode: "insensitive" },
    },
    select: { id: true },
  });

  if (existing) {
    throw new Error("Já existe outra categoria com esse nome.");
  }

  await prisma.category.update({
    where: { id: categoryId },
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
    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      throw new Error("Informe um preço-base de venda maior que zero.");
    }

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
    if (
      isRecipe &&
      fixedConsumptions.length === 0 &&
      compositionGroups.every(
        (group) =>
          group.options.length === 0 &&
          group.alternatives.length === 0,
      )
    ) {
      throw new Error(
        "Configure ao menos um consumo fixo ou uma escolha de produto para a dose.",
      );
    }

    const rawComboIds = getRepeatedTexts(
      formData,
      "comboProductId",
    );

    const rawComboQuantities = getRepeatedTexts(
      formData,
      "comboQuantity",
    );

    const comboChoiceGroups = isCombo
      ? parseComboChoiceGroups(formData)
      : [];

    if (isCombo && rawComboIds.length !== rawComboQuantities.length) {
      throw new Error("Adicione pelo menos um produto ao combo.");
    }

    const filledComboRows = isCombo
      ? rawComboIds
          .map((componentProductId, index) => ({
            componentProductId,
            rawQuantity: rawComboQuantities[index],
          }))
          .filter((row) => row.componentProductId.length > 0)
      : [];

    const comboIds = filledComboRows.map((row) => row.componentProductId);

    if (isCombo) {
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
      ? filledComboRows.map((row) => ({
          componentProductId: row.componentProductId,
          quantity: parseRepeatedNumber(
            row.rawQuantity,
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
        await validateAndNormalizeCompositionSurchargeOptions(
          tx,
          compositionGroups,
        );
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
                    kind: group.kind,
                    pricingKey: group.pricingKey,
                    minSelections: group.minSelections,
                    maxSelections: group.maxSelections,
                    position: group.position,
                    options: {
                      create: group.options,
                    },
                    alternatives: {
                      create: group.alternatives.map((alternative) => ({
                        priceAdjustment: alternative.priceAdjustment,
                        position: alternative.position,
                        surchargeGroup: {
                          connect: { id: alternative.surchargeGroupId },
                        },
                        options: {
                          create: alternative.options,
                        },
                      })),
                    },
                  })),
                },
              },
            },
          },
        });
      }

      if (isCombo) {
        await assertComboSurchargeOptions(
          tx,
          comboChoiceGroups.flatMap((group) => group.alternatives),
        );
        await assertComboComponents(tx, [
          ...comboItems.map((item) => item.componentProductId),
          ...comboChoiceGroups.flatMap((group) =>
            group.alternatives.flatMap((alternative) =>
              alternative.options.map((option) => option.componentProductId),
            ),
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
                kind: group.kind,
                position: group.position,
                alternatives: {
                  create: group.alternatives.map((alternative) => ({
                    name: alternative.name,
                    salePrice: 0,
                    purchaseCost: 0,
                    priceAdjustment: alternative.priceAdjustment,
                    surchargeGroup: {
                      connect: { id: alternative.surchargeGroupId },
                    },
                    minSelections: alternative.minSelections,
                    maxSelections: alternative.maxSelections,
                    position: alternative.position,
                    options: {
                      create: alternative.options,
                    },
                  })),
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

  const packagingSources = parsePackagingSources(formData, packagingMode);
  const packagingParentProductIds = packagingSources.map(
    (source) => source.parentProductId,
  );
  const packagingFactors = [
    packagingConversionFactor,
    ...packagingSources.map((source) => source.quantity),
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


  if (hasSelfPackaging) {
    if (!packagingName || packagingConversionFactor === null) {
      throw new Error(
        "Informe o nome e a quantidade por embalagem.",
      );
    }
  }

  if (packagingSources.length > 0) {
    if (hasSelfPackaging || unit !== "UNIT") {
      throw new Error(
        "Um produto originado de outra embalagem precisa utilizar estoque em unidades.",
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

  if (
    packagingMode === "CHILD" &&
    packagingSources.length === 0 &&
    !hasChildPackaging
  ) {
    throw new Error(
      "Configure pelo menos um produto de origem ou um produto gerado.",
    );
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
          isDraft: false,
          type: { in: ["STANDARD", "SUPPLY"] },
          stockItem: {
            is: {
              active: true,
              unit: "UNIT",
            },
          },
          stockPackagingId: null,
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (!childProduct) {
        throw new Error(
          "O produto gerado precisa estar ativo e possuir estoque próprio em unidades.",
        );
      }
    }

    let parentProducts: { id: string; name: string }[] = [];

    if (packagingSources.length > 0) {
      parentProducts = await tx.product.findMany({
        where: {
          id: { in: packagingParentProductIds },
          active: true,
          isDraft: false,
          type: { in: ["STANDARD", "SUPPLY"] },
          stockItem: {
            is: {
              active: true,
              unit: "UNIT",
            },
          },
          stockPackagingId: null,
          packagingConversionsAsParent: { none: {} },
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (parentProducts.length !== packagingSources.length) {
        throw new Error(
          "Um ou mais produtos de origem estão indisponíveis ou já geram outro produto.",
        );
      }
    }

    if (childProduct) {
      await assertNoPackagingCycle(
        tx,
        childProduct.id,
        packagingParentProductIds,
      );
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
      },
    });

    const packagingConversions = [
      ...packagingSources.map((source) => ({
        parentProductId: source.parentProductId,
        childProductId: newProduct.id,
        quantity: source.quantity,
      })),
      ...(hasChildPackaging
        ? [{
            parentProductId: newProduct.id,
            childProductId: childProduct!.id,
            quantity: packagingChildQuantity!,
          }]
        : []),
    ];

    if (packagingConversions.length > 0) {
      await tx.productPackagingConversion.createMany({
        data: packagingConversions,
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
  if (
    (type === "FRACTIONAL" || type === "COMBO") &&
    (!Number.isFinite(salePrice) || salePrice <= 0)
  ) {
    throw new Error("Informe um preço-base de venda maior que zero.");
  }

  const packagingSources = parsePackagingSources(formData, packagingMode);
  const packagingParentProductIds = packagingSources.map(
    (source) => source.parentProductId,
  );

  const packagingChildProductId =
    packagingMode === "CHILD"
      ? getText(formData, "packagingChildProductId")
      : "";

  const packagingChildQuantity = packagingChildProductId
    ? getOptionalNumber(formData, "packagingChildQuantity")
    : null;

  const packagingFactors = [
    packagingConversionFactor,
    ...packagingSources.map((source) => source.quantity),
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
          packagingConversionsAsParent: {
            select: { childProductId: true },
          },
          packagingConversionsAsChild: {
            select: { parentProductId: true },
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

    await tx.productPackagingConversion.deleteMany({
      where: {
        OR: [{ parentProductId: id }, { childProductId: id }],
      },
    });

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
      await tx.product.update({
        where: { id },
        data: {
          stockItemId: null,
          stockPackagingId: null,
        },
      });
    }

    if (packagingMode === "CHILD") {
      if (!nextIsStocked) {
        throw new Error(
          "Somente produtos comuns podem ter relações de embalagem.",
        );
      }

      if (packagingParentProductIds.includes(id) || packagingChildProductId === id) {
        throw new Error(
          "Um produto não pode ter relação de embalagem consigo mesmo.",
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

      if (packagingParentProductIds.includes(packagingChildProductId)) {
        throw new Error(
          "O produto de origem e o produto gerado não podem ser o mesmo.",
        );
      }

      if (packagingSources.length === 0 && !packagingChildProductId) {
        throw new Error(
          "Configure pelo menos um produto de origem ou um produto gerado.",
        );
      }

      const relatedProductIds = [
        ...packagingParentProductIds,
        packagingChildProductId,
      ].filter((productId): productId is string => Boolean(productId));

      const relatedProducts = await tx.product.findMany({
        where: {
          id: {
            in: relatedProductIds,
          },
          isDraft: false,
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

      const parentsWithChildren = await tx.product.findMany({
        where: {
          id: { in: packagingParentProductIds },
          packagingConversionsAsParent: { some: {} },
        },
        select: { name: true },
      });

      if (parentsWithChildren.length > 0) {
        throw new Error(
          `O produto de origem "${parentsWithChildren[0].name}" já gera outro produto.`,
        );
      }

      if (packagingChildProductId) {
        await assertNoPackagingCycle(
          tx,
          packagingChildProductId,
          packagingParentProductIds,
          id,
        );
      }
    }

    if (type === "FRACTIONAL") {
      const compositionGroups = parseCompositionGroups(formData);

      const fixedConsumptions = parseFixedConsumptions(formData);
      if (
        fixedConsumptions.length === 0 &&
        compositionGroups.every(
          (group) =>
            group.options.length === 0 &&
            group.alternatives.length === 0,
        )
      ) {
        throw new Error(
          "Configure ao menos um consumo fixo ou uma escolha de produto para a dose.",
        );
      }
      await validateAndNormalizeCompositionSurchargeOptions(
        tx,
        compositionGroups,
      );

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
        kind: group.kind,
        pricingKey: group.pricingKey,
        minSelections: group.minSelections,
        maxSelections: group.maxSelections,
        position: group.position,
        options: {
          create: group.options,
        },
        alternatives: {
          create: group.alternatives.map((alternative) => ({
            priceAdjustment: alternative.priceAdjustment,
            position: alternative.position,
            surchargeGroup: {
              connect: { id: alternative.surchargeGroupId },
            },
            options: {
              create: alternative.options,
            },
          })),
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

      await tx.fractionalVariation.deleteMany({
        where: { productId: id },
      });
    }

    if (type === "COMBO") {
      const rawComboIds = getRepeatedTexts(
        formData,
        "comboProductId",
      );

      const rawComboQuantities = getRepeatedTexts(
        formData,
        "comboQuantity",
      );

      if (rawComboIds.length !== rawComboQuantities.length) {
        throw new Error("Adicione pelo menos um produto ao combo.");
      }

      const filledComboRows = rawComboIds
        .map((componentProductId, index) => ({
          componentProductId,
          rawQuantity: rawComboQuantities[index],
        }))
        .filter((row) => row.componentProductId.length > 0);

      const comboIds = filledComboRows.map((row) => row.componentProductId);

      const comboChoiceGroups = parseComboChoiceGroups(formData);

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

      const comboItems = filledComboRows.map((row) => ({
        componentProductId: row.componentProductId,
        quantity: parseRepeatedNumber(
          row.rawQuantity,
          "produto do combo",
        ),
      }));

      await assertComboSurchargeOptions(
        tx,
        comboChoiceGroups.flatMap((group) => group.alternatives),
      );
      await assertComboComponents(
        tx,
        [
          ...comboItems.map((item) => item.componentProductId),
          ...comboChoiceGroups.flatMap((group) =>
            group.alternatives.flatMap((alternative) =>
              alternative.options.map((option) => option.componentProductId),
            ),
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
            kind: group.kind,
            position: group.position,
            alternatives: {
              create: group.alternatives.map((alternative) => ({
                name: alternative.name,
                salePrice: 0,
                purchaseCost: 0,
                priceAdjustment: alternative.priceAdjustment,
                surchargeGroup: {
                  connect: { id: alternative.surchargeGroupId },
                },
                minSelections: alternative.minSelections,
                maxSelections: alternative.maxSelections,
                position: alternative.position,
                options: {
                  create: alternative.options,
                },
              })),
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

      await tx.product.update({
        where: { id },
        data: {
          stockItemId,
          stockPackagingId:
            packagingMode === "SELF" ? stockPackagingId : null,
        },
      });

      if (packagingMode === "CHILD") {
        const conversions = [
          ...packagingSources.map((source) => ({
            parentProductId: source.parentProductId,
            childProductId: id,
            quantity: source.quantity,
          })),
          ...(packagingChildProductId
            ? [{
                parentProductId: id,
                childProductId: packagingChildProductId,
                quantity: packagingChildQuantity!,
              }]
            : []),
        ];

        if (conversions.length > 0) {
          await tx.productPackagingConversion.createMany({
            data: conversions,
          });
        }
      }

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