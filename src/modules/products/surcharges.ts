import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getText } from "@/shared/form";

type SurchargeOptionInput = {
  productId: string;
  priceSurcharge: number;
  position: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseSurchargeOptions(formData: FormData): SurchargeOptionInput[] {
  const raw = getText(formData, "options");
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Os produtos e acréscimos contêm dados inválidos.");
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("Adicione pelo menos um produto ao grupo.");
  }

  const options = parsed.map((value, position) => {
    if (!isRecord(value)) {
      throw new Error("Uma das opções do grupo é inválida.");
    }

    const productId = value.productId;
    const priceSurcharge = Number(value.priceSurcharge);

    if (typeof productId !== "string" || !productId.trim()) {
      throw new Error("Selecione um produto para cada acréscimo.");
    }

    if (
      !Number.isFinite(priceSurcharge) ||
      priceSurcharge < 0 ||
      Number(priceSurcharge.toFixed(2)) !== priceSurcharge
    ) {
      throw new Error(
        "Os acréscimos devem ser valores não negativos com até duas casas decimais.",
      );
    }

    return {
      productId,
      priceSurcharge,
      position,
    };
  });

  if (new Set(options.map((option) => option.productId)).size !== options.length) {
    throw new Error("Um produto não pode aparecer duas vezes no mesmo grupo.");
  }

  return options;
}

async function assertActiveStockProducts(
  tx: Prisma.TransactionClient,
  productIds: string[],
) {
  const products = await tx.product.findMany({
    where: {
      id: { in: productIds },
      active: true,
      isDraft: false,
      type: { in: ["STANDARD", "SUPPLY"] },
      stockItemId: { not: null },
      stockItem: { is: { active: true } },
    },
    select: { id: true },
  });

  if (products.length !== productIds.length) {
    throw new Error(
      "Um ou mais produtos não estão ativos ou não possuem vínculo com estoque.",
    );
  }
}

export async function listProductSurchargeGroups() {
  return prisma.productSurchargeGroup.findMany({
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
      _count: {
        select: {
          comboChoiceAlternatives: true,
          compositionAlternatives: true,
        },
      },
    },
  });
}

export async function createProductSurchargeGroup(formData: FormData) {
  const name = getText(formData, "name").trim();

  if (!name) {
    throw new Error("Informe o nome do grupo de acréscimos.");
  }

  const options = parseSurchargeOptions(formData);
  const productIds = options.map((option) => option.productId);

  await prisma.$transaction(async (tx) => {
    await assertActiveStockProducts(tx, productIds);
    await tx.productSurchargeGroup.create({
      data: {
        name,
        options: {
          create: options,
        },
      },
    });
  });
}

export async function updateProductSurchargeGroup(
  id: string,
  formData: FormData,
) {
  const name = getText(formData, "name").trim();

  if (!id || !name) {
    throw new Error("Informe o grupo de acréscimos e seu nome.");
  }

  const options = parseSurchargeOptions(formData);
  const productIds = options.map((option) => option.productId);

  await prisma.$transaction(async (tx) => {
    const existing = await tx.productSurchargeGroup.findUnique({
      where: { id },
      include: { options: true },
    });

    if (!existing) {
      throw new Error("Grupo de acréscimos não encontrado.");
    }

    await assertActiveStockProducts(tx, productIds);

    const retainedProductIds = new Set(productIds);
    const removedOptions = existing.options.filter(
      (option) => !retainedProductIds.has(option.productId),
    );

    if (removedOptions.length > 0) {
      const usedOptions = await tx.compositionAlternativeOption.findMany({
        where: {
          surchargeOptionId: {
            in: removedOptions.map((option) => option.id),
          },
        },
        select: {
          surchargeOption: {
            select: {
              product: { select: { name: true } },
            },
          },
        },
      });

      if (usedOptions.length > 0) {
        const names = [
          ...new Set(
            usedOptions.map((item) => item.surchargeOption.product.name),
          ),
        ];
        throw new Error(
          `Não é possível remover ${names.join(", ")}: o produto está usado na ficha técnica de uma ou mais doses.`,
        );
      }

      const comboUses = await tx.comboChoiceAlternative.findMany({
        where: {
          surchargeGroupId: id,
          options: {
            some: {
              componentProductId: {
                in: removedOptions.map((option) => option.productId),
              },
            },
          },
        },
        select: {
          options: {
            where: {
              componentProductId: {
                in: removedOptions.map((option) => option.productId),
              },
            },
            select: {
              componentProduct: { select: { name: true } },
            },
          },
        },
      });

      if (comboUses.length > 0) {
        const names = [
          ...new Set(
            comboUses.flatMap((alternative) =>
              alternative.options.map((option) => option.componentProduct.name),
            ),
          ),
        ];
        throw new Error(
          `Não é possível remover ${names.join(", ")}: o produto está usado em um ou mais combos.`,
        );
      }
    }

    await tx.productSurchargeGroup.update({
      where: { id },
      data: { name },
    });

    for (const [position, option] of options.entries()) {
      const existingOption = existing.options.find(
        (item) => item.productId === option.productId,
      );

      if (existingOption) {
        await tx.productSurchargeOption.update({
          where: { id: existingOption.id },
          data: {
            priceSurcharge: option.priceSurcharge,
            position,
          },
        });
      } else {
        await tx.productSurchargeOption.create({
          data: {
            groupId: id,
            ...option,
          },
        });
      }
    }

    if (removedOptions.length > 0) {
      await tx.productSurchargeOption.deleteMany({
        where: { id: { in: removedOptions.map((option) => option.id) } },
      });
    }

    const comboAlternatives = await tx.comboChoiceAlternative.findMany({
      where: { surchargeGroupId: id },
      include: {
        options: {
          select: { id: true, componentProductId: true },
        },
      },
    });

    for (const alternative of comboAlternatives) {
      const existingProductIds = new Set(
        alternative.options.map((option) => option.componentProductId),
      );
      for (const option of options) {
        const existing = alternative.options.find(
          (item) => item.componentProductId === option.productId,
        );
        if (existing) {
          await tx.comboChoiceOption.update({
            where: { id: existing.id },
            data: { position: option.position },
          });
        }
      }

      const newProducts = options.filter(
        (option) => !existingProductIds.has(option.productId),
      );

      if (newProducts.length > 0) {
        await tx.comboChoiceOption.createMany({
          data: newProducts.map((option) => ({
            alternativeId: alternative.id,
            componentProductId: option.productId,
            quantity: 1,
            position: option.position,
          })),
        });
      }
    }
  });
}

export async function setProductSurchargeGroupActive(
  id: string,
  active: boolean,
) {
  if (!id) {
    throw new Error("Grupo de acréscimos inválido.");
  }

  await prisma.productSurchargeGroup.update({
    where: { id },
    data: { active },
  });
}

export async function deleteProductSurchargeGroup(id: string) {
  if (!id) {
    throw new Error("Grupo de acréscimos inválido.");
  }

  const group = await prisma.productSurchargeGroup.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          comboChoiceAlternatives: true,
          compositionAlternatives: true,
        },
      },
    },
  });

  if (!group) {
    throw new Error("Grupo de acréscimos não encontrado.");
  }

  if (
    group._count.comboChoiceAlternatives > 0 ||
    group._count.compositionAlternatives > 0
  ) {
    throw new Error(
      "Este grupo está vinculado a combos ou doses. Desative-o para impedir novas seleções sem afetar os cadastros existentes.",
    );
  }

  await prisma.productSurchargeGroup.delete({ where: { id } });
}
