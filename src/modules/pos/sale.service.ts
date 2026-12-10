import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { openCommercialPackagingInTransaction } from "@/modules/stock/open-commercial-packaging";
import { openStockBottleInTransaction } from "@/modules/stock/open-stock-bottle";
import type {
  Consumption,
  DeliveryPaymentRequest,
  Opening,
  SalePaymentRequest,
  SaleRequestItem,
  SaleResult,
  SelectedCompositionOption,
} from "./types";

const componentProductInclude = {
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
  stockPackaging: true,
} satisfies Prisma.ProductInclude;

export async function finalizeSaleRecord(
  userId: string,
  items: SaleRequestItem[],
  payments: SalePaymentRequest[],
  confirmOpenings = false,
  confirmedOpenings: Opening[] = [],
  customerId: string | null = null,
  accountAmount = "0",
  isDelivery = false,
  deliveryAddress: {
    zipCode: string;
    street: string;
    number: string;
    complement: string;
    neighborhood: string;
    city: string;
    state: string;
    reference: string;
    deliveryFee: string;
  } | null = null,
  deliveryPayments: DeliveryPaymentRequest[] = [],
): Promise<SaleResult> {
  try {
    if (!Array.isArray(items) || items.length === 0) {
      return { success: false, error: "Adicione produtos à venda." };
    }

    if (items.length > 100) {
      return { success: false, error: "Limite de 100 itens por venda." };
    }

    if (!Array.isArray(payments)) {
      return {
        success: false,
        error: "Dados de pagamento inválidos.",
      };
    }

    if (payments.length > 4) {
      return {
        success: false,
        error: "Limite de 4 formas de pagamento por venda.",
      };
    }

    if (!Array.isArray(deliveryPayments)) {
      return {
        success: false,
        error: "Dados dos pagamentos da entrega inválidos.",
      };
    }

    if (deliveryPayments.length > 4) {
      return {
        success: false,
        error: "Limite de 4 formas de pagamento por entrega.",
      };
    }

    if (!isDelivery && deliveryPayments.length > 0) {
      return {
        success: false,
        error: "Pagamentos de entrega não podem ser informados em uma venda comum.",
      };
    }

    if (
      typeof accountAmount !== "string" ||
      !/^\d+(\.\d{1,2})?$/.test(accountAmount.trim())
    ) {
      return {
        success: false,
        error: "O valor do fiado é inválido.",
      };
    }

    if (typeof isDelivery !== "boolean") {
      return {
        success: false,
        error: "Tipo de venda inválido.",
      };
    }

    if (isDelivery) {
      if (!customerId) {
        return {
          success: false,
          error: "Selecione um cliente para realizar uma entrega.",
        };
      }

      if (!deliveryAddress || typeof deliveryAddress !== "object") {
        return {
          success: false,
          error: "Informe o endereço de entrega.",
        };
      }

      for (const field of ["street", "number"] as const) {
        if (
          typeof deliveryAddress[field] !== "string" ||
          !deliveryAddress[field].trim()
        ) {
          return {
            success: false,
            error: "Preencha a rua e o número do endereço de entrega.",
          };
        }
      }

      for (const field of [
        "zipCode",
        "neighborhood",
        "city",
        "state",
      ] as const) {
        if (typeof deliveryAddress[field] !== "string") {
          return {
            success: false,
            error: "Os dados do endereço de entrega são inválidos.",
          };
        }
      }

      if (
        typeof deliveryAddress.complement !== "string" ||
        typeof deliveryAddress.reference !== "string"
      ) {
        return {
          success: false,
          error: "Os dados complementares do endereço são inválidos.",
        };
      }

      if (
        deliveryAddress.state.trim() &&
        deliveryAddress.state.trim().length !== 2
      ) {
        return {
          success: false,
          error: "Informe uma UF válida para o endereço de entrega.",
        };
      }

      if (
        typeof deliveryAddress.deliveryFee !== "string" ||
        !/^\d+(\.\d{1,2})?$/.test(deliveryAddress.deliveryFee.trim().replace(",", "."))
      ) {
        return {
          success: false,
          error: "Informe uma taxa de entrega válida.",
        };
      }
    }

    const accountValue = new Prisma.Decimal(accountAmount.trim());

    if (accountValue.lt(0) || accountValue.gt("9999999999.99")) {
      return {
        success: false,
        error: "O valor do fiado é inválido.",
      };
    }

    const paymentMethods = new Set<string>();

    const validPaymentMethods = [
      "CASH",
      "PIX",
      "CREDIT_CARD",
      "DEBIT_CARD",
    ] as const;

    for (const payment of payments) {
      if (
        !payment ||
        !validPaymentMethods.includes(
          payment.paymentMethod as (typeof validPaymentMethods)[number],
        ) ||
        typeof payment.amount !== "string" ||
        !/^\d+(\.\d{1,2})?$/.test(payment.amount.trim())
      ) {
        return {
          success: false,
          error: "Um dos pagamentos possui dados inválidos.",
        };
      }

      if (paymentMethods.has(payment.paymentMethod)) {
        return {
          success: false,
          error: "Não repita a mesma forma de pagamento.",
        };
      }

      paymentMethods.add(payment.paymentMethod);

      const amount = new Prisma.Decimal(payment.amount);

      if (amount.lte(0) || amount.gt("9999999999.99")) {
        return {
          success: false,
          error: "O valor de um dos pagamentos é inválido.",
        };
      }
    }

    for (const item of items) {
      if (
        typeof item.productId !== "string" ||
        !item.productId ||
        typeof item.quantity !== "number" ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0
      ) {
        return {
          success: false,
          error: "Um dos itens possui quantidade inválida.",
        };
      }

      if (
        item.selections !== undefined &&
        (!Array.isArray(item.selections) ||
          item.selections.some(
            (selection) =>
              !selection ||
              typeof selection.groupId !== "string" ||
              !selection.groupId ||
              typeof selection.optionId !== "string" ||
              !selection.optionId ||
              (selection.quantity !== undefined &&
                (!Number.isSafeInteger(selection.quantity) ||
                  selection.quantity <= 0)),
          ))
      ) {
        return {
          success: false,
          error: "As escolhas de composição são inválidas.",
        };
      }
    }

    const sale = await prisma.$transaction(async (tx) => {
      const [lockedCashRegister] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "CashRegister"
        WHERE "status" = 'OPEN'
        LIMIT 1
        FOR UPDATE
      `;

      if (!lockedCashRegister) {
        throw new Error(
          "É necessário que o caixa da adega esteja aberto para registrar uma venda.",
        );
      }

      const cashRegister = lockedCashRegister;

      if (customerId !== null) {
        if (typeof customerId !== "string" || !customerId.trim()) {
          throw new Error("Cliente inválido.");
        }

        const customer = await tx.customer.findFirst({
          where: {
            id: customerId,
            active: true,
          },
          select: {
            id: true,
          },
        });

        if (!customer) {
          throw new Error(
            "Cliente não encontrado ou inativo. Atualize a página e tente novamente.",
          );
        }
      }

      const products = await tx.product.findMany({
        where: {
          active: true,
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
          packagingConversionsAsChild: {
            include: {
              parentProduct: {
                include: {
                  stockItem: {
                    include: {
                      balance: true,
                    },
                  },
                },
              },
            },
          },
          packagingConversionsAsParent: {
            select: {
              childProductId: true,
            },
          },
          composition: {
            include: {
              groups: {
                include: {
                  options: {
                    include: {
                      stockItem: {
                        include: {
                          balance: true,
                        },
                      },
                    },
                  },
                  alternatives: {
                    include: {
                      surchargeGroup: {
                        include: {
                          options: true,
                        },
                      },
                      options: {
                        include: {
                          surchargeOption: {
                            include: {
                              product: {
                                include: {
                                  stockItem: {
                                    include: {
                                      balance: true,
                                      packagings: true,
                                    },
                                  },
                                  stockPackaging: true,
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
          fractionalVariations: true,
          comboItems: {
            include: {
              componentProduct: {
                include: componentProductInclude,
              },
            },
          },
          fixedConsumptions: {
            include: {
              componentProduct: {
                include: componentProductInclude,
              },
            },
          },
          comboChoiceGroups: {
            include: {
              alternatives: {
                include: {
                  surchargeGroup: {
                    include: {
                      options: true,
                    },
                  },
                  options: {
                    include: {
                      componentProduct: {
                        include: componentProductInclude,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      const productMap = new Map(
        products.map((product) => [product.id, product]),
      );

      function getProductCost(
        component: {
          stockItem: { purchaseCost: Prisma.Decimal } | null;
          stockPackaging: { conversionFactor: Prisma.Decimal } | null;
        },
        consumedQuantity: Prisma.Decimal,
      ) {
        const unitCost = component.stockItem?.purchaseCost ?? new Prisma.Decimal(0);
        const conversionFactor =
          component.stockPackaging?.conversionFactor ?? new Prisma.Decimal(1);

        return unitCost.mul(conversionFactor).mul(consumedQuantity);
      }

      const saleItems = items.map((request) => {
        const product = productMap.get(request.productId);

        if (!product) {
          throw new Error(
            "Um ou mais produtos não estão disponíveis para venda.",
          );
        }

        const quantity = new Prisma.Decimal(String(request.quantity));
        const selections = request.selections ?? [];
        let unitPrice = new Prisma.Decimal(product.salePrice);
        let unitCost = new Prisma.Decimal(0);
        let compositionSelections: {
          groupName: string;
          optionName: string;
          stockItemId: string;
          stockItemName: string;
          quantity: Prisma.Decimal;
          unit: "UNIT" | "ML" | "GRAM";
          unitPrice: Prisma.Decimal;
          purchaseCost: Prisma.Decimal;
        }[] = [];

        if (
          product.type !== "FRACTIONAL" &&
          product.type !== "COMBO" &&
          selections.length > 0
        ) {
          throw new Error(
            `O produto ${product.name} não aceita escolhas de composição.`,
          );
        }

        if (product.type === "COMBO") {
          compositionSelections = selections.map((selection, index) => {
            const group = product.comboChoiceGroups.find(
              (item) => item.id === selection.groupId,
            );
            const alternative = group?.alternatives.find(
              (item) => item.id === selection.alternativeId,
            );
            const option = alternative?.options.find(
              (item) => item.id === selection.optionId,
            );

            if (!group || !alternative || !option) {
              throw new Error(`Escolha inválida no combo ${product.name}.`);
            }

            const component = option.componentProduct;
            const selectedCount = new Prisma.Decimal(
              String(selection.quantity ?? 1),
            );
            const consumedQuantity = option.quantity.mul(selectedCount);
            const surchargeOption = alternative.surchargeGroup.options.find(
              (item) => item.productId === component.id,
            );

            if (!alternative.surchargeGroup.active || !surchargeOption) {
              throw new Error(
                `A opção ${component.name} não está ativa no grupo de acréscimos.`,
              );
            }

            const firstForAlternative = !selections
              .slice(0, index)
              .some(
                (previous) =>
                  previous.groupId === group.id &&
                  previous.alternativeId === alternative.id,
              );
            const alternativeAdjustment = firstForAlternative
              ? alternative.priceAdjustment
              : new Prisma.Decimal(0);
            const selectedSurcharge = surchargeOption.priceSurcharge.mul(
              selectedCount,
            );
            const stockItem = component.stockItem;

            return {
              groupName: `${group.name} — ${alternative.name}`,
              optionName: component.name,
              stockItemId: component.stockItemId ?? "",
              stockItemName: stockItem?.name ?? component.name,
              quantity: consumedQuantity,
              unit: component.stockPackagingId
                ? ("UNIT" as const)
                : (stockItem?.unit ?? ("UNIT" as const)),
              unitPrice: alternativeAdjustment.plus(selectedSurcharge),
              purchaseCost: getProductCost(component, consumedQuantity),
            };
          });
          unitPrice = unitPrice.plus(
            compositionSelections.reduce(
              (sum, selection) => sum.plus(selection.unitPrice),
              new Prisma.Decimal(0),
            ),
          );
          unitCost = product.comboItems.reduce(
            (sum, item) =>
              sum.plus(
                getProductCost(
                  item.componentProduct,
                  item.quantity,
                ),
              ),
            new Prisma.Decimal(0),
          );
          unitCost = unitCost.plus(
            compositionSelections.reduce(
              (sum, selection) => sum.plus(selection.purchaseCost),
              new Prisma.Decimal(0),
            ),
          );
        }

        if (product.type === "FRACTIONAL") {
          const composition = product.composition;
          if (!composition) {
            throw new Error(
              `O produto ${product.name} não possui composição cadastrada.`,
            );
          }

          compositionSelections = selections.map((selection, index) => {
            const group = composition.groups.find(
              (item) => item.id === selection.groupId,
            );
            const alternative = group?.alternatives.find(
              (item) => item.id === selection.alternativeId,
            );
            const option = alternative?.options.find(
              (item) => item.id === selection.optionId,
            );

            if (!group || !alternative || !option) {
              throw new Error(
                `Escolha inválida na composição de ${product.name}.`,
              );
            }

            const component = option.surchargeOption.product;
            const selectedCount = new Prisma.Decimal(
              String(selection.quantity ?? 1),
            );
            const optionQuantity =
              component.stockItem?.unit === "UNIT"
                ? new Prisma.Decimal(1)
                : option.quantity;
            const consumedQuantity = optionQuantity.mul(selectedCount);
            const firstForAlternative = !selections
              .slice(0, index)
              .some(
                (previous) =>
                  previous.groupId === group.id &&
                  previous.alternativeId === alternative.id,
              );
            const alternativeAdjustment = firstForAlternative
              ? alternative.priceAdjustment
              : new Prisma.Decimal(0);

            if (!alternative.surchargeGroup.active || !component.active) {
              throw new Error(
                `A opção ${component.name} está inativa e não pode ser vendida.`,
              );
            }

            return {
              groupName: `${group.name} — ${alternative.surchargeGroup.name}`,
              optionName: component.name,
              stockItemId: component.stockItemId ?? "",
              stockItemName: component.stockItem?.name ?? component.name,
              quantity: consumedQuantity,
              unit: component.stockItem?.unit ?? ("UNIT" as const),
              unitPrice: alternativeAdjustment.plus(
                option.surchargeOption.priceSurcharge.mul(selectedCount),
              ),
              purchaseCost: (component.stockItem?.purchaseCost ??
                new Prisma.Decimal(0)).mul(consumedQuantity),
            };
          });
          unitPrice = unitPrice.plus(
            compositionSelections.reduce(
              (sum, selection) => sum.plus(selection.unitPrice),
              new Prisma.Decimal(0),
            ),
          );
          unitCost = product.fixedConsumptions.reduce(
            (sum, fixed) =>
              sum.plus(
                (fixed.componentProduct.stockItem?.purchaseCost ??
                  new Prisma.Decimal(0)).mul(fixed.quantity),
              ),
            new Prisma.Decimal(0),
          );
          unitCost = unitCost.plus(
            compositionSelections.reduce(
              (sum, selection) => sum.plus(selection.purchaseCost),
              new Prisma.Decimal(0),
            ),
          );
        }

        const itemTotal = unitPrice.mul(quantity);
        const totalCost = unitCost.mul(quantity);

        return {
          product,
          quantity,
          unitPrice,
          unitCost,
          itemTotal,
          totalCost,
          selections,
          compositionSelections,
        };
      });

      const itemsTotal = saleItems.reduce(
        (sum, item) => sum.plus(item.itemTotal),
        new Prisma.Decimal(0),
      );

      const deliveryFee = isDelivery
        ? new Prisma.Decimal(
            deliveryAddress!.deliveryFee.trim().replace(",", "."),
          )
        : new Prisma.Decimal(0);

      if (deliveryFee.lt(0) || deliveryFee.gt("9999999999.99")) {
        throw new Error("A taxa de entrega informada é inválida.");
      }

      const total = itemsTotal.plus(deliveryFee);

      if (isDelivery && payments.length > 0) {
        throw new Error(
          "Vendas para entrega não podem utilizar as formas de pagamento de balcão.",
        );
      }

      if (!isDelivery && deliveryPayments.length > 0) {
        throw new Error(
          "Pagamentos de entrega não podem ser utilizados em vendas comuns.",
        );
      }

      if (accountValue.gt(0) && !customerId) {
        throw new Error(
          "Selecione um cliente para registrar uma venda com fiado.",
        );
      }

      let deliveryCashReceived = new Prisma.Decimal(0);
      let deliveryChangeAmount = new Prisma.Decimal(0);

      if (isDelivery) {
        if (deliveryPayments.length === 0 && accountValue.lte(0)) {
          throw new Error(
            "Informe ao menos uma forma de pagamento ou um valor de fiado.",
          );
        }

        const deliveryPaymentsTotal = deliveryPayments.reduce(
          (sum, payment) => sum.plus(payment.amount.trim()),
          new Prisma.Decimal(0),
        );

        const nonCashPaymentsTotal = deliveryPayments.reduce(
          (sum, payment) =>
            payment.type === "PREPAID" || payment.method !== "CASH"
              ? sum.plus(payment.amount.trim())
              : sum,
          new Prisma.Decimal(0),
        );

        deliveryCashReceived = deliveryPayments.reduce(
          (sum, payment) =>
            payment.type === "TO_COLLECT" && payment.method === "CASH"
              ? sum.plus(payment.amount.trim())
              : sum,
          new Prisma.Decimal(0),
        );

        const deliveryDistributedTotal =
          deliveryPaymentsTotal.plus(accountValue);

        if (nonCashPaymentsTotal.gt(total)) {
          throw new Error(
            "Os pagamentos antecipados e os pagamentos sem dinheiro não podem ultrapassar o total da venda.",
          );
        }

        if (deliveryDistributedTotal.lt(total)) {
          throw new Error(
            "A soma dos pagamentos e do fiado deve corresponder ao total da venda, considerando o troco em dinheiro.",
          );
        }

        deliveryChangeAmount = deliveryDistributedTotal.minus(total);

        if (deliveryChangeAmount.gt(deliveryCashReceived)) {
          throw new Error(
            "O troco só pode ser devolvido a partir do dinheiro que o motoboy receberá na entrega.",
          );
        }
      }

      const paymentsTotal = isDelivery
        ? new Prisma.Decimal(0)
        : payments.reduce(
          (sum, payment) => sum.plus(payment.amount.trim()),
          new Prisma.Decimal(0),
        );

      const distributedTotal = paymentsTotal.plus(
        isDelivery ? new Prisma.Decimal(0) : accountValue,
      );

      if (!isDelivery && distributedTotal.lt(total)) {
        throw new Error(
          "O valor recebido e o fiado não podem ser inferiores ao total da venda.",
        );
      }

      const cashReceived = isDelivery
        ? new Prisma.Decimal(0)
        : payments.reduce(
          (sum, payment) =>
            payment.paymentMethod === "CASH"
              ? sum.plus(payment.amount.trim())
              : sum,
          new Prisma.Decimal(0),
        );

      const changeAmount = isDelivery
        ? new Prisma.Decimal(0)
        : distributedTotal.minus(total);

      if (
        !isDelivery &&
        changeAmount.gt(0) &&
        (cashReceived.lte(0) || changeAmount.gt(cashReceived))
      ) {
        throw new Error(
          "O troco só pode ser devolvido em dinheiro. Verifique os valores informados.",
        );
      }

      const cashApplied = cashReceived.minus(changeAmount);

      const normalizedPayments = isDelivery
        ? []
        : payments.flatMap((payment) => {
          const amount =
            payment.paymentMethod === "CASH"
              ? cashApplied
              : new Prisma.Decimal(payment.amount.trim());

          if (amount.lte(0)) {
            return [];
          }

          return [
            {
              paymentMethod: payment.paymentMethod,
              amount,
            },
          ];
        });

      const consumptions: Consumption[] = [];

      function addConsumption(
        stockItemId: string,
        stockPackagingId: string | null,
        quantity: Prisma.Decimal,
        unit: "UNIT" | "ML" | "GRAM",
        name: string,
        productId?: string,
      ) {
        if (quantity.lte(0)) {
          throw new Error("Quantidade de consumo inválida.");
        }

        consumptions.push({
          productId,
          stockItemId,
          stockPackagingId,
          quantity,
          unit,
          name,
        });
      }

      function consumeProduct(
        product: (typeof products)[number],
        quantity: Prisma.Decimal,
        selections: SelectedCompositionOption[] = [],
      ) {
        if (product.type === "COMBO") {
          if (
            product.comboItems.length === 0 &&
            product.comboChoiceGroups.length === 0
          ) {
            throw new Error(
              `O combo ${product.name} não possui componentes cadastrados.`,
            );
          }

          for (const comboItem of product.comboItems) {
            const component = comboItem.componentProduct;
            const componentQuantity = quantity.mul(comboItem.quantity);

            if (component.type === "COMBO") {
              throw new Error("Combos aninhados ainda não são suportados.");
            }

            consumeComponent(component, componentQuantity);
          }

          const choiceSelections = selections.filter((selection) =>
            product.comboChoiceGroups.some(
              (group) => group.id === selection.groupId,
            ),
          );

          if (choiceSelections.length !== selections.length) {
            throw new Error(
              "Uma ou mais escolhas não pertencem ao combo.",
            );
          }

          const selectedPriceAlternativeCount =
            product.comboChoiceGroups.flatMap((group) =>
              group.kind === "PRICE_VARIANT"
                ? group.alternatives.filter((alternative) =>
                    choiceSelections.some(
                      (selection) =>
                        selection.groupId === group.id &&
                        selection.alternativeId === alternative.id &&
                        (selection.quantity ?? 1) > 0,
                    ),
                  )
                : [],
            ).length;

          if (selectedPriceAlternativeCount !== 1) {
            throw new Error(
              `Selecione exatamente uma alternativa de preço para o combo ${product.name}.`,
            );
          }

          for (const group of product.comboChoiceGroups) {
            const groupSelections = selections.filter(
              (selection) => selection.groupId === group.id,
            );
            const knownAlternativeIds = new Set(
              group.alternatives.map((alternative) => alternative.id),
            );

            if (
              groupSelections.some(
                (selection) =>
                  !selection.alternativeId ||
                  !knownAlternativeIds.has(selection.alternativeId),
              )
            ) {
              throw new Error(
                `Uma ou mais alternativas não pertencem a "${group.name}" do combo ${product.name}.`,
              );
            }

            for (const alternative of group.alternatives) {
              const alternativeSelections = groupSelections.filter(
                (selection) => selection.alternativeId === alternative.id,
              );
              const alternativeUnits = alternativeSelections.reduce(
                (sum, selection) => sum + (selection.quantity ?? 1),
                0,
              );

              const minimum =
                group.kind === "PRICE_VARIANT"
                  ? alternativeUnits > 0
                    ? Math.max(1, alternative.minSelections)
                    : 0
                  : alternative.minSelections;

              if (
                alternativeUnits > alternative.maxSelections ||
                alternativeUnits < minimum
              ) {
                throw new Error(
                  `A escolha "${alternative.name}" do combo ${product.name} precisa ter entre ${minimum} e ${alternative.maxSelections} unidade(s).`,
                );
              }

              if (!alternative.surchargeGroup.active) {
                throw new Error(
                  `O grupo de acréscimos "${alternative.name}" do combo ${product.name} está inativo.`,
                );
              }

              if (
                new Set(
                  alternativeSelections.map((selection) => selection.optionId),
                ).size !== alternativeSelections.length
              ) {
                throw new Error(
                  `Um mesmo sabor aparece duas vezes em "${alternative.name}". Some as quantidades em uma única linha.`,
                );
              }

              for (const selection of alternativeSelections) {
                const option = alternative.options.find(
                  (item) => item.id === selection.optionId,
                );

                if (!option) {
                  throw new Error(
                    `Opção inválida em "${alternative.name}" do combo ${product.name}.`,
                  );
                }

                if (
                  !alternative.surchargeGroup.options.some(
                    (surchargeOption) =>
                      surchargeOption.productId ===
                      option.componentProductId,
                  )
                ) {
                  throw new Error(
                    `A opção ${option.componentProduct.name} não pertence mais ao grupo "${alternative.name}".`,
                  );
                }

                if (
                  !option.quantity.isInteger() ||
                  option.quantity.lte(0)
                ) {
                  throw new Error(
                    `A quantidade de ${option.componentProduct.name} no combo ${product.name} deve ser um número inteiro positivo.`,
                  );
                }

                if (option.componentProduct.type === "COMBO") {
                  throw new Error("Combos aninhados ainda não são suportados.");
                }

                consumeComponent(
                  option.componentProduct,
                  quantity
                    .mul(option.quantity)
                    .mul(selection.quantity ?? 1),
                );
              }
            }
          }

          return;
        }

        if (product.type === "FRACTIONAL") {
          if (!product.composition) {
            throw new Error(
              `O produto ${product.name} não possui composição cadastrada.`,
            );
          }

          const selectedOptions = product.composition.groups.flatMap((group) => {
            const groupSelections = selections.filter(
              (selection) => selection.groupId === group.id,
            );
            const groupUnits = groupSelections.reduce(
              (sum, selection) => sum + (selection.quantity ?? 1),
              0,
            );
            const selectedAlternatives = new Set(
              groupSelections.map((selection) => selection.alternativeId),
            );
            if (
              groupUnits < group.minSelections ||
              groupUnits > group.maxSelections
            ) {
              throw new Error(
                `O grupo ${group.name} do produto ${product.name} precisa ter entre ${group.minSelections} e ${group.maxSelections} seleção(ões).`,
              );
            }

            if (selectedAlternatives.size > 1) {
              throw new Error(
                `Selecione apenas uma alternativa para o grupo ${group.name} do produto ${product.name}.`,
              );
            }

            if (
              new Set(groupSelections.map((selection) => selection.optionId))
                .size !== groupSelections.length
            ) {
              throw new Error(
                `Um mesmo item aparece duas vezes em ${group.name}. Some as quantidades em uma única linha.`,
              );
            }

            return groupSelections.map((selection) => {
              if (!selection.alternativeId) {
                throw new Error(
                  `Selecione uma alternativa para o grupo ${group.name} do produto ${product.name}.`,
                );
              }

              const alternative = group.alternatives.find(
                (item) => item.id === selection.alternativeId,
              );
              const option = alternative?.options.find(
                (item) => item.id === selection.optionId,
              );

              if (!alternative || !option) {
                throw new Error(
                  `Opção inválida no grupo ${group.name}.`,
                );
              }

              if (
                !alternative.surchargeGroup.active ||
                !option.surchargeOption.product.active
              ) {
                throw new Error(
                  `A opção selecionada no grupo ${group.name} está inativa.`,
                );
              }

              if (option.quantity.lte(0)) {
                throw new Error(
                  `A quantidade da opção ${option.surchargeOption.product.name} na composição do produto ${product.name} deve ser positiva.`,
                );
              }

              return {
                group,
                alternative,
                option,
                selection,
              };
            });
          });

          if (selections.length !== selectedOptions.length) {
            throw new Error("Uma ou mais escolhas não pertencem à composição.");
          }

          for (const { option, selection } of selectedOptions) {
            const component = option.surchargeOption.product;
            const stockItem = component.stockItem;

            if (!stockItem || !stockItem.active) {
              throw new Error(
                `O estoque vinculado a ${component.name} está inativo ou não configurado.`,
              );
            }

            addConsumption(
              stockItem.id,
              null,
              quantity
                .mul(
                  stockItem.unit === "UNIT"
                    ? new Prisma.Decimal(1)
                    : option.quantity,
                )
                .mul(selection.quantity ?? 1),
              stockItem.unit,
              stockItem.name,
              component.stockPackagingId ? undefined : component.id,
            );
          }

          for (const fixed of product.fixedConsumptions) {
            const component = fixed.componentProduct;
            if (!component.stockItem) {
              throw new Error(
                `O insumo fixo ${component.name} não possui vínculo com o estoque.`,
              );
            }

            addConsumption(
              component.stockItem.id,
              null,
              quantity.mul(fixed.quantity),
              component.stockItem.unit,
              component.stockItem.name,
              component.stockPackagingId
                ? undefined
                : component.id,
            );
          }

          return;
        }

        if (product.stockPackagingId && product.stockItem) {
          addConsumption(
            product.stockItem.id,
            product.stockPackagingId,
            quantity,
            "UNIT",
            product.name,
            product.id,
          );

          return;
        }

        if (product.stockItem) {
          addConsumption(
            product.stockItem.id,
            null,
            quantity,
            product.stockItem.unit,
            product.stockItem.name,
            product.id,
          );

          return;
        }

        throw new Error(
          `O produto ${product.name} não possui vínculo com o estoque.`,
        );
      }

      function consumeComponent(
        component: {
          id: string;
          name: string;
          type: string;
          active: boolean;
          stockItemId: string | null;
          stockPackagingId: string | null;
          stockItem: {
            id: string;
            name: string;
            active: boolean;
            unit: "UNIT" | "ML" | "GRAM";
          } | null;
        },
        quantity: Prisma.Decimal,
      ) {
        if (!component.active) {
          throw new Error(
            `O componente ${component.name} está inativo e não pode ser vendido.`,
          );
        }

        if (
          component.stockItem &&
          !component.stockItem.active
        ) {
          throw new Error(
            `O estoque vinculado ao componente ${component.name} está inativo.`,
          );
        }

        if (component.type === "FRACTIONAL") {
          throw new Error(
            `O componente ${component.name} é uma dose e não pode ser utilizado diretamente em combos.`,
          );
        }

        if (component.stockPackagingId && component.stockItem) {
          addConsumption(
            component.stockItem.id,
            component.stockPackagingId,
            quantity,
            "UNIT",
            component.name,
            component.id,
          );

          return;
        }

        if (component.stockItem) {
          addConsumption(
            component.stockItem.id,
            null,
            quantity,
            component.stockItem.unit,
            component.stockItem.name,
            component.id,
          );

          return;
        }

        throw new Error(
          `O componente ${component.name} não possui vínculo com o estoque.`,
        );
      }

      for (const item of saleItems) {
        consumeProduct(
          item.product,
          item.quantity,
          item.selections,
        );
      }

      const groupedConsumptions = new Map<string, Consumption>();

      for (const consumption of consumptions) {
        const baseKey = `${consumption.stockItemId}:${consumption.stockPackagingId ?? "OPEN"}`;

        const key =
          !consumption.stockPackagingId &&
            consumption.unit === "UNIT" &&
            consumption.productId
            ? `${baseKey}:${consumption.productId}`
            : baseKey;

        const existing = groupedConsumptions.get(key);

        if (existing) {
          existing.quantity = existing.quantity.plus(
            consumption.quantity,
          );
        } else {
          groupedConsumptions.set(key, { ...consumption });
        }
      }

      const finalConsumptions = Array.from(groupedConsumptions.values());
      const openings: Opening[] = [];

      for (const consumption of finalConsumptions) {
        if (consumption.stockPackagingId || consumption.unit !== "ML") {
          continue;
        }

        const stockItem = products.find(
          (product) => product.stockItemId === consumption.stockItemId,
        )?.stockItem;

        if (!stockItem?.balance) {
          throw new Error(
            `Saldo de estoque não encontrado para ${consumption.name}.`,
          );
        }

        const available = new Prisma.Decimal(stockItem.balance.quantity);

        const shortage = consumption.quantity.minus(available);

        if (shortage.lte(0)) {
          continue;
        }

        const packagingProducts = products.filter(
          (product) =>
            product.stockItemId === consumption.stockItemId &&
            product.stockPackagingId &&
            (product.type === "STANDARD" || product.type === "SUPPLY") &&
            product.packagingConversionsAsParent.length === 0,
        );

        const packagingIds = Array.from(
          new Set(
            packagingProducts.map((product) => product.stockPackagingId!),
          ),
        );

        if (packagingIds.length !== 1) {
          throw new Error(
            `Não foi possível identificar uma embalagem única para ${consumption.name}.`,
          );
        }

        const packaging = stockItem.packagings.find(
          (item) => item.id === packagingIds[0],
        );

        if (!packaging) {
          throw new Error(
            `Embalagem não encontrada para ${consumption.name}.`,
          );
        }

        const conversionFactor = new Prisma.Decimal(
          packaging.conversionFactor,
        );

        if (
          conversionFactor.lte(0) ||
          !conversionFactor.isInteger()
        ) {
          throw new Error(
            `Conversão inválida na embalagem de ${consumption.name}.`,
          );
        }

        const quantityToOpen = shortage.div(conversionFactor).ceil();

        if (!packaging.balance) {
          throw new Error(
            `Saldo de embalagens não encontrado para ${consumption.name}.`,
          );
        }

        if (packaging.balance.quantity.lt(quantityToOpen)) {
          throw new Error(
            `Não será possível a venda: não há garrafas fechadas suficientes de ${consumption.name} para converter em ml abertos.`,
          );
        }

        const volume = conversionFactor.mul(quantityToOpen);

        const packagingProduct = packagingProducts.find(
          (product) => product.stockPackagingId === packaging.id,
        );

        if (!packagingProduct) {
          throw new Error(
            `Produto de embalagem não encontrado para ${consumption.name}.`,
          );
        }

        openings.push({
          kind: "BOTTLE",
          productId: packagingProduct.id,
          stockItemId: stockItem.id,
          stockItemName: stockItem.name,
          stockPackagingId: packaging.id,
          packagingName: packaging.name,
          quantity: quantityToOpen.toNumber(),
          volume: volume.toString(),
        });
      }

      for (const consumption of finalConsumptions) {
        if (
          consumption.stockPackagingId ||
          consumption.unit !== "UNIT" ||
          !consumption.productId
        ) {
          continue;
        }

        const childProduct = productMap.get(consumption.productId);

        if (!childProduct) {
          throw new Error(
            `Produto não encontrado para o consumo de ${consumption.name}.`,
          );
        }

        if (
          childProduct.type !== "STANDARD" &&
          childProduct.type !== "SUPPLY"
        ) {
          continue;
        }

        if (
          !childProduct.active ||
          !childProduct.stockItem ||
          !childProduct.stockItem.active ||
          childProduct.stockItem.unit !== "UNIT" ||
          childProduct.stockPackagingId !== null ||
          !childProduct.stockItem.balance
        ) {
          throw new Error(
            `O estoque de ${childProduct.name} não está configurado corretamente para abertura comercial.`,
          );
        }

        const available = new Prisma.Decimal(
          childProduct.stockItem.balance.quantity,
        );

        const shortage = consumption.quantity.minus(available);

        if (shortage.lte(0)) {
          continue;
        }

        const sourceConversions = childProduct.packagingConversionsAsChild;
        const invalidSource = sourceConversions.find((conversion) => {
          const parent = conversion.parentProduct;

          return (
            !parent.active ||
            parent.isDraft ||
            (parent.type !== "STANDARD" && parent.type !== "SUPPLY") ||
            !parent.stockItem ||
            !parent.stockItem.active ||
            parent.stockItem.unit !== "UNIT" ||
            parent.stockPackagingId !== null ||
            !parent.stockItem.balance ||
            conversion.quantity.lte(0) ||
            !conversion.quantity.isInteger()
          );
        });

        if (invalidSource) {
          throw new Error(
            `A configuração da embalagem de origem ${invalidSource.parentProduct.name} é inválida.`,
          );
        }

        const sourceOptions = sourceConversions
          .map((conversion) => {
            const parent = conversion.parentProduct;
            const conversionFactor = conversion.quantity;
            if (!parent.stockItem?.balance) {
              throw new Error(
                `Saldo da embalagem de origem ${parent.name} não encontrado.`,
              );
            }

            return {
              productId: parent.id,
              name: parent.name,
              conversionFactor,
              available: parent.stockItem.balance.quantity,
            };
          })
          .sort((left, right) =>
            left.conversionFactor.comparedTo(right.conversionFactor),
          );

        const individualOptions = sourceOptions
          .flatMap((source) => {
            const quantityToOpen = shortage
              .div(source.conversionFactor)
              .ceil();
            if (source.available.lt(quantityToOpen)) return [];

            const generatedQuantity = quantityToOpen.mul(
              source.conversionFactor,
            );
            return [{
              productId: source.productId,
              name: source.name,
              quantity: quantityToOpen.toNumber(),
              generatedQuantity: generatedQuantity.toString(),
              overage: generatedQuantity.minus(shortage),
            }];
          })
          .sort((left, right) => left.overage.comparedTo(right.overage));

        const confirmedCommercialOpenings = confirmOpenings
          ? confirmedOpenings.filter(
              (opening) =>
                opening.kind === "COMMERCIAL" &&
                opening.childProductId === childProduct.id,
            )
          : [];

        if (confirmedCommercialOpenings.length === 1) {
          const selectedSource = individualOptions.find(
            (source) =>
              source.productId === confirmedCommercialOpenings[0].productId,
          );
          if (!selectedSource) {
            throw new Error(
              `A embalagem de origem selecionada para ${childProduct.name} não está mais disponível.`,
            );
          }

          openings.push({
            kind: "COMMERCIAL",
            productId: selectedSource.productId,
            childProductId: childProduct.id,
            productName: childProduct.name,
            parentProductName: selectedSource.name,
            quantity: selectedSource.quantity,
            generatedQuantity: selectedSource.generatedQuantity,
            childProductName: childProduct.name,
            sources: individualOptions.map((source) => ({
              productId: source.productId,
              name: source.name,
              quantity: source.quantity,
              generatedQuantity: source.generatedQuantity,
            })),
          });
          continue;
        }

        if (!confirmOpenings && individualOptions.length > 0) {
          const selectedSource = individualOptions[0];
          openings.push({
            kind: "COMMERCIAL",
            productId: selectedSource.productId,
            childProductId: childProduct.id,
            productName: childProduct.name,
            parentProductName: selectedSource.name,
            quantity: selectedSource.quantity,
            generatedQuantity: selectedSource.generatedQuantity,
            childProductName: childProduct.name,
            sources: individualOptions.map((source) => ({
              productId: source.productId,
              name: source.name,
              quantity: source.quantity,
              generatedQuantity: source.generatedQuantity,
            })),
          });
          continue;
        }

        let remainingShortage = shortage;
        const totalAvailable = sourceOptions.reduce(
          (total, source) =>
            total.plus(source.available.mul(source.conversionFactor)),
          new Prisma.Decimal(0),
        );

        for (const source of sourceOptions) {
          if (remainingShortage.lte(0)) break;
          const needed = remainingShortage.div(source.conversionFactor).ceil();
          const quantityToOpen = Prisma.Decimal.min(needed, source.available);
          if (quantityToOpen.lte(0)) continue;

          const generatedQuantity = quantityToOpen.mul(source.conversionFactor);
          openings.push({
            kind: "COMMERCIAL",
            productId: source.productId,
            childProductId: childProduct.id,
            productName: childProduct.name,
            parentProductName: source.name,
            quantity: quantityToOpen.toNumber(),
            generatedQuantity: generatedQuantity.toString(),
            childProductName: childProduct.name,
            sources: [],
          });
          remainingShortage = remainingShortage.minus(generatedQuantity);
        }

        if (remainingShortage.gt(0)) {
          throw new Error(
            totalAvailable.gte(shortage)
              ? `Não foi possível calcular a abertura comercial de ${childProduct.name}.`
              : `Estoque insuficiente nas embalagens de origem para gerar ${childProduct.name}.`,
          );
        }
      }

      if (openings.length > 0 && !confirmOpenings) {
        return {
          confirmationRequired: true as const,
          openings,
        };
      }

      if (confirmOpenings) {
        if (openings.length === 0) {
          throw new Error(
            "Não há abertura de estoque pendente para confirmar.",
          );
        }

        if (!Array.isArray(confirmedOpenings)) {
          throw new Error("Dados de confirmação inválidos.");
        }

        function getOpeningKey(opening: Opening): string {
          if (opening.kind === "BOTTLE") {
            return JSON.stringify([
              opening.kind,
              opening.productId,
              opening.stockItemId,
              opening.stockItemName,
              opening.stockPackagingId,
              opening.packagingName,
              opening.quantity,
              opening.volume,
            ]);
          }

          return JSON.stringify([
            opening.kind,
            opening.productId,
            opening.childProductId,
            opening.productName,
            opening.parentProductName,
            opening.quantity,
            opening.generatedQuantity,
            opening.childProductName,
          ]);
        }

        const currentOpeningKeys = openings
          .map(getOpeningKey)
          .sort();

        const confirmedOpeningKeys = confirmedOpenings
          .map(getOpeningKey)
          .sort();

        const openingsMatch =
          currentOpeningKeys.length === confirmedOpeningKeys.length &&
          currentOpeningKeys.every(
            (key, index) => key === confirmedOpeningKeys[index],
          );

        if (!openingsMatch) {
          throw new Error(
            "O estoque mudou desde a prévia das aberturas. Revise as quantidades e tente novamente.",
          );
        }

        for (const opening of openings) {
          if (opening.kind === "BOTTLE") {
            await openStockBottleInTransaction(
              tx,
              opening.productId,
              new Prisma.Decimal(opening.quantity),
              userId,
            );
          } else {
            await openCommercialPackagingInTransaction(
              tx,
              opening.productId,
              new Prisma.Decimal(opening.quantity),
              userId,
            );
          }
        }
      }

      for (const consumption of finalConsumptions) {
        if (consumption.stockPackagingId) {
          const updated = await tx.stockPackagingBalance.updateMany({
            where: {
              stockPackagingId: consumption.stockPackagingId,
              quantity: {
                gte: consumption.quantity,
              },
            },
            data: {
              quantity: {
                decrement: consumption.quantity,
              },
            },
          });

          if (updated.count !== 1) {
            throw new Error(
              `Estoque insuficiente de ${consumption.name}.`,
            );
          }
        } else {
          const updated = await tx.stockBalance.updateMany({
            where: {
              stockItemId: consumption.stockItemId,
              quantity: {
                gte: consumption.quantity,
              },
            },
            data: {
              quantity: {
                decrement: consumption.quantity,
              },
            },
          });

          if (updated.count !== 1) {
            throw new Error(
              `Estoque insuficiente de ${consumption.name}.`,
            );
          }
        }
      }

      const createdSale = await tx.sale.create({
        data: {
          status: isDelivery ? "PENDING_DELIVERY" : "COMPLETED",
          total,
          customerId,
          userId: userId,
          cashRegisterId: cashRegister.id,
          cashReceived,
          changeAmount,

          deliveryZipCode: isDelivery ? deliveryAddress!.zipCode.trim() : null,
          deliveryStreet: isDelivery ? deliveryAddress!.street.trim() : null,
          deliveryNumber: isDelivery ? deliveryAddress!.number.trim() : null,
          deliveryComplement: isDelivery
            ? deliveryAddress!.complement.trim() || null
            : null,
          deliveryNeighborhood: isDelivery
            ? deliveryAddress!.neighborhood.trim()
            : null,
          deliveryCity: isDelivery ? deliveryAddress!.city.trim() : null,
          deliveryState: isDelivery
            ? deliveryAddress!.state.trim().toUpperCase()
            : null,
          deliveryReference: isDelivery
            ? deliveryAddress!.reference.trim() || null
            : null,
          deliveryFee,

          payments: {
            create: normalizedPayments,
          },

          items: {
            create: saleItems.map((item) => ({
              productId: item.product.id,
              productName: item.product.name,
              productCode: item.product.code,
              unit: "UNIT",
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              total: item.itemTotal,
              unitCost: item.unitCost,
              totalCost: item.totalCost,

              compositionSelections:
                item.compositionSelections.length > 0
                  ? {
                    create: item.compositionSelections,
                  }
                  : undefined,
            })),
          },
        },
      });

      if (isDelivery) {
        await tx.delivery.create({
          data: {
            saleId: createdSale.id,
            fee: deliveryFee,
            predictedCashReceived: deliveryCashReceived,
            predictedChangeAmount: deliveryChangeAmount,
            payments: {
              create: deliveryPayments.map((payment) => ({
                type: payment.type,
                method: payment.method,
                amount: new Prisma.Decimal(payment.amount.trim()),
              })),
            },
          },
        });
      }

      if (accountValue.gt(0)) {
        await tx.customerAccountMovement.create({
          data: {
            type: "DEBIT",
            amount: accountValue,
            description: `Fiado da venda ${createdSale.id}`,
            customerId: customerId!,
            userId: userId,
            saleId: createdSale.id,
            cashRegisterId: cashRegister.id,
          },
        });
      }

      await tx.stockMovement.createMany({
        data: finalConsumptions.map((consumption) => ({
          type: "SALE",
          quantity: consumption.quantity.negated(),
          unit: consumption.unit,
          reason: `Venda ${createdSale.id}`,
          reference: createdSale.id,
          saleId: createdSale.id,
          stockItemId: consumption.stockItemId,
          stockPackagingId: consumption.stockPackagingId,
          userId: userId,
        })),
      });

      return createdSale;
    });

    if ("confirmationRequired" in sale) {
      return {
        success: true,
        confirmationRequired: true,
        openings: sale.openings,
      };
    }





    return {
      success: true,
      saleId: sale.id,
      total: sale.total.toString(),
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível finalizar a venda.",
    };
  }
}

export async function cancelSaleRecord(userId: string, saleId: string) {
  try {
    if (!saleId) {
      return {
        success: false,
        error: "Venda inválida.",
      };
    }

    await prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findUnique({
        where: {
          id: saleId,
        },
      });

      if (!sale) {
        throw new Error("Venda não encontrada.");
      }

      if (!sale.cashRegisterId) {
        throw new Error(
          "Esta venda não está vinculada a uma sessão de caixa e não pode ser cancelada.",
        );
      }

      const [lockedCashRegister] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id"
        FROM "CashRegister"
        WHERE "id" = ${sale.cashRegisterId}
        FOR UPDATE
      `;

      if (!lockedCashRegister) {
        throw new Error("A sessão de caixa desta venda não foi encontrada.");
      }

      const cashRegister = await tx.cashRegister.findUnique({
        where: {
          id: sale.cashRegisterId,
        },
        select: {
          status: true,
        },
      });

      if (cashRegister?.status !== "OPEN") {
        throw new Error(
          "Não é possível cancelar esta venda porque o caixa já foi fechado.",
        );
      }

      if (sale.status === "CANCELLED") {
        throw new Error("Esta venda já foi cancelada.");
      }

      const movements = await tx.stockMovement.findMany({
        where: {
          saleId: sale.id,
          type: "SALE",
        },
      });

      if (movements.length === 0) {
        throw new Error(
          "Não foram encontradas movimentações de estoque para esta venda. O cancelamento automático foi interrompido.",
        );
      }

      const cancellation = await tx.sale.updateMany({
        where: {
          id: sale.id,
          status: "COMPLETED",
        },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
        },
      });

      if (cancellation.count !== 1) {
        throw new Error(
          "Esta venda já foi alterada. Atualize a página e tente novamente.",
        );
      }

      for (const movement of movements) {
        if (movement.quantity.greaterThanOrEqualTo(0)) {
          throw new Error(
            "Foi encontrada uma movimentação de venda com quantidade inválida.",
          );
        }

        const quantityToRestore = movement.quantity.negated();

        if (movement.stockPackagingId) {
          const result = await tx.stockPackagingBalance.updateMany({
            where: {
              stockPackagingId: movement.stockPackagingId,
            },
            data: {
              quantity: {
                increment: quantityToRestore,
              },
            },
          });

          if (result.count !== 1) {
            throw new Error(
              `Não foi possível restaurar o estoque da embalagem ${movement.stockPackagingId}.`,
            );
          }
        } else {
          const result = await tx.stockBalance.updateMany({
            where: {
              stockItemId: movement.stockItemId,
            },
            data: {
              quantity: {
                increment: quantityToRestore,
              },
            },
          });

          if (result.count !== 1) {
            throw new Error(
              `Não foi possível restaurar o estoque do item ${movement.stockItemId}.`,
            );
          }
        }

        await tx.stockMovement.create({
          data: {
            type: "REVERSAL",
            quantity: quantityToRestore,
            unit: movement.unit,
            userId: userId,
            reason: "Cancelamento de venda",
            reference: sale.id,
            stockItemId: movement.stockItemId,
            stockPackagingId: movement.stockPackagingId,
            saleId: sale.id,
          },
        });
      }
    });




    return {
      success: true,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível cancelar a venda.",
    };
  }
}
