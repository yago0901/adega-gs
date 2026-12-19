"use server";

import { revalidatePath } from "next/cache";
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
    method: "CASH" | "PIX" | "CREDIT_CARD" | "DEBIT_CARD";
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
