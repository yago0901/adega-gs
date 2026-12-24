"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { requireModuleAccess, requireCashRegisterManagement } from "@/lib/permissions";
import type { ListQueryInput } from "@/lib/list-query";
import {
  closeCashRegisterRecord,
  openCashRegisterRecord,
  registerCashSupplyRecord,
  registerCashWithdrawalRecord,
} from "@/modules/pos/cash-register.service";
import {
  cancelDeliveryRecord,
  completeDeliveryRecord,
  dispatchDeliveryRecord,
} from "@/modules/pos/delivery.service";
import type { DeliveryCancellationResolution } from "@/modules/pos/types";
import { searchPosProducts } from "@/modules/pos/product-search";
import { cancelSaleRecord, finalizeSaleRecord } from "@/modules/pos/sale.service";
import type {
  Opening,
  SalePaymentRequest,
  SaleRequestItem,
  SaleResult,
} from "@/modules/pos/types";
import type { DeliveryPaymentRequest } from "@/modules/pos/types";

export type { SaleResult } from "@/modules/pos/types";

export async function searchPosProductsAction(input: ListQueryInput = {}) {
  await requireModuleAccess("POS");
  return searchPosProducts(input);
}

export async function openCashRegister(name: string, openingAmount: string) {
  const session = await requireCashRegisterManagement();
  const result = await openCashRegisterRecord(
    name,
    openingAmount,
    session.user.id,
  );
  if (result.success) {
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard");
  }
  return result;
}

export async function closeCashRegister(
  cashRegisterId: string,
  countedAmounts: {
    cash: string;
    pix: string;
    creditCard: string;
    debitCard: string;
  },
) {
  const session = await requireModuleAccess("POS");
  const result = await closeCashRegisterRecord(
    cashRegisterId,
    countedAmounts,
    session.user.id,
  );
  if (result.success) {
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/history");
  }
  return result;
}

export async function finalizeSale(
  cashRegisterId: string,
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
    const session = await requireModuleAccess("POS");
  const result = await finalizeSaleRecord(
    session.user.id,
    cashRegisterId,
    items,
    payments,
    confirmOpenings,
    confirmedOpenings,
    customerId,
    accountAmount,
    isDelivery,
    deliveryAddress,
    deliveryPayments,
  );

  if (
    result.success &&
    !("confirmationRequired" in result && result.confirmationRequired)
  ) {
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/stock");
    revalidatePath("/dashboard/stock/movements");
    revalidatePath("/dashboard/products");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/history");
  }

  return result;
}

export async function cancelSale(saleId: string) {
    const session = await requireModuleAccess("POS");
  const result = await cancelSaleRecord(session.user.id, saleId);
  if (result.success) {
    revalidatePath("/dashboard/history");
    revalidatePath("/dashboard/stock");
    revalidatePath("/dashboard/stock/movements");
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard");
  }
  return result;
}

export async function registerCashSupply(
  cashRegisterId: string,
  amountInput: string,
  description?: string,
) {
  const session = await requireCashRegisterManagement();
  const result = await registerCashSupplyRecord(
    cashRegisterId,
    amountInput,
    session.user.id,
    description,
  );
  if (result.success) {
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/history");
  }
  return result;
}

export async function registerCashWithdrawal(
  cashRegisterId: string,
  amountInput: string,
  description?: string,
) {
  const session = await requireCashRegisterManagement();
  const result = await registerCashWithdrawalRecord(
    cashRegisterId,
    amountInput,
    session.user.id,
    description,
  );
  if (result.success) {
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/history");
  }
  return result;
}

export async function dispatchDelivery(
  deliveryId: string,
  motoboyId: string,
) {
  const session = await requireModuleAccess("POS");
  const result = await dispatchDeliveryRecord(
    session.user.id,
    deliveryId,
    motoboyId,
  );
  if (result.success) {
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/history");
  }
  return result;
}

export async function completeDelivery(
  cashRegisterId: string,
  deliveryId: string,
  confirmedPayments?: {
    type: "PREPAID" | "TO_COLLECT";
    method:
      | "CASH"
      | "PIX"
      | "PIX_DIRECT"
      | "CREDIT_CARD"
      | "DEBIT_CARD"
      | "DISCOUNT";
    amount: string;
  }[],
) {
  const session = await requireModuleAccess("POS");
  const result = await completeDeliveryRecord(
    session.user.id,
    cashRegisterId,
    deliveryId,
    confirmedPayments,
  );
  if (result.success) {
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/history");
  }
  return result;
}

export async function cancelDelivery(
  deliveryId: string,
  resolution: DeliveryCancellationResolution,
  reason: string,
  applyCreditToDebts = false,
) {
  const session = await requireModuleAccess("POS");
  const result = await cancelDeliveryRecord(
    session.user.id,
    deliveryId,
    resolution,
    reason,
    applyCreditToDebts,
  );
  if (result.success) {
    revalidatePath("/dashboard/pos");
    revalidatePath("/dashboard/history");
    revalidatePath("/dashboard/stock");
    revalidatePath("/dashboard/stock/movements");
    revalidatePath("/dashboard/fiados");
  }
  return result;
}

export async function saveDeliveryDraft(input: {
  id?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  selectedAddressId?: string | null;
  temporaryAddress?: unknown;
  items: unknown[];
}) {
  const session = await requireModuleAccess("POS");

  try {
    if (!Array.isArray(input.items) || input.items.length === 0) {
      return {
        success: false as const,
        error: "Adicione ao menos um item para criar o rascunho.",
      };
    }

    const data = {
      customerId: input.customerId || null,
      customerName: input.customerName?.trim() || null,
      customerPhone: input.customerPhone?.trim() || null,
      selectedAddressId: input.selectedAddressId || null,
      temporaryAddress:
        input.temporaryAddress !== undefined && input.temporaryAddress !== null
          ? (input.temporaryAddress as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      items: input.items as Prisma.InputJsonValue,
    };

    const draft = input.id
      ? await prisma.deliveryDraft.update({
          where: { id: input.id },
          data,
          select: { id: true },
        })
      : await prisma.deliveryDraft.create({
          data: {
            ...data,
            createdById: session.user.id,
          },
          select: { id: true },
        });

    revalidatePath("/dashboard/pos");
    return { success: true as const, id: draft.id };
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível salvar o rascunho de entrega.",
    };
  }
}

export async function deleteDeliveryDraft(id: string) {
  await requireModuleAccess("POS");

  try {
    await prisma.deliveryDraft.deleteMany({
      where: { id },
    });
    revalidatePath("/dashboard/pos");
    return { success: true as const };
  } catch (error) {
    return {
      success: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Não foi possível excluir o rascunho.",
    };
  }
}
