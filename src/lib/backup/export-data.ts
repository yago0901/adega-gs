import { gzipSync } from "zlib";

import { prisma } from "@/lib/prisma";
import { BACKUP_FILE_PREFIX } from "@/lib/backup/google-drive";

function jsonReplacer(_key: string, value: unknown) {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (
    value !== null &&
    typeof value === "object" &&
    "toFixed" in value &&
    typeof (value as { toFixed: unknown }).toFixed === "function"
  ) {
    return String(value);
  }

  return value;
}

/** Exporta dados de negócio (sem sessões, senhas nem token do Google). */
export async function buildBackupPayload() {
  const [
    categories,
    products,
    productPackagingConversions,
    stockItems,
    stockBalances,
    stockPackagings,
    stockPackagingBalances,
    productCompositions,
    productFixedConsumptions,
    compositionGroups,
    compositionOptions,
    compositionAlternatives,
    compositionAlternativeOptions,
    fractionalVariations,
    comboItems,
    comboChoiceGroups,
    comboChoiceAlternatives,
    comboChoiceOptions,
    productSurchargeGroups,
    productSurchargeOptions,
    stockMovements,
    sales,
    saleItems,
    saleItemCompositionSelections,
    salePayments,
    cashRegisters,
    cashMovements,
    customers,
    customerAddresses,
    motoboys,
    customerAccountMovements,
    customerAccountAllocations,
    customerAccountMovementPayments,
    deliveries,
    deliveryPayments,
    paymentMethodFees,
    users,
    userModuleAccesses,
  ] = await Promise.all([
    prisma.category.findMany(),
    prisma.product.findMany(),
    prisma.productPackagingConversion.findMany(),
    prisma.stockItem.findMany(),
    prisma.stockBalance.findMany(),
    prisma.stockPackaging.findMany(),
    prisma.stockPackagingBalance.findMany(),
    prisma.productComposition.findMany(),
    prisma.productFixedConsumption.findMany(),
    prisma.compositionGroup.findMany(),
    prisma.compositionOption.findMany(),
    prisma.compositionAlternative.findMany(),
    prisma.compositionAlternativeOption.findMany(),
    prisma.fractionalVariation.findMany(),
    prisma.comboItem.findMany(),
    prisma.comboChoiceGroup.findMany(),
    prisma.comboChoiceAlternative.findMany(),
    prisma.comboChoiceOption.findMany(),
    prisma.productSurchargeGroup.findMany(),
    prisma.productSurchargeOption.findMany(),
    prisma.stockMovement.findMany(),
    prisma.sale.findMany(),
    prisma.saleItem.findMany(),
    prisma.saleItemCompositionSelection.findMany(),
    prisma.salePayment.findMany(),
    prisma.cashRegister.findMany(),
    prisma.cashMovement.findMany(),
    prisma.customer.findMany(),
    prisma.customerAddress.findMany(),
    prisma.motoboy.findMany(),
    prisma.customerAccountMovement.findMany(),
    prisma.customerAccountAllocation.findMany(),
    prisma.customerAccountMovementPayment.findMany(),
    prisma.delivery.findMany(),
    prisma.deliveryPayment.findMany(),
    prisma.paymentMethodFee.findMany(),
    prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        image: true,
        active: true,
        createdAt: true,
        updatedAt: true,
        username: true,
        displayUsername: true,
        role: true,
      },
    }),
    prisma.userModuleAccess.findMany(),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    app: "adega-gs",
    tables: {
      categories,
      products,
      productPackagingConversions,
      stockItems,
      stockBalances,
      stockPackagings,
      stockPackagingBalances,
      productCompositions,
      productFixedConsumptions,
      compositionGroups,
      compositionOptions,
      compositionAlternatives,
      compositionAlternativeOptions,
      fractionalVariations,
      comboItems,
      comboChoiceGroups,
      comboChoiceAlternatives,
      comboChoiceOptions,
      productSurchargeGroups,
      productSurchargeOptions,
      stockMovements,
      sales,
      saleItems,
      saleItemCompositionSelections,
      salePayments,
      cashRegisters,
      cashMovements,
      customers,
      customerAddresses,
      motoboys,
      customerAccountMovements,
      customerAccountAllocations,
      customerAccountMovementPayments,
      deliveries,
      deliveryPayments,
      paymentMethodFees,
      users,
      userModuleAccesses,
    },
  };
}

export function buildBackupFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${BACKUP_FILE_PREFIX}${stamp}.json.gz`;
}

export async function buildCompressedBackup(): Promise<{
  fileName: string;
  body: Buffer;
  byteLength: number;
}> {
  const payload = await buildBackupPayload();
  const json = JSON.stringify(payload, jsonReplacer);
  const body = gzipSync(Buffer.from(json, "utf8"));
  const fileName = buildBackupFileName();
  return { fileName, body, byteLength: body.byteLength };
}
