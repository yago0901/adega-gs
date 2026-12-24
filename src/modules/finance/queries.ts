import "server-only";

import type { PaymentMethod } from "@/generated/prisma/client";
import {
  getBusinessDayRange,
  getCurrentBusinessDate,
  type BusinessDayRange,
} from "@/lib/business-day";
import { prisma } from "@/lib/prisma";
import {
  calcFeeAmount,
  calcNetAmount,
  getPaymentFeeMap,
  type PaymentFeeMap,
} from "./fees";

const PAYMENT_METHODS: PaymentMethod[] = [
  "CASH",
  "PIX",
  "PIX_DIRECT",
  "CREDIT_CARD",
  "DEBIT_CARD",
];

type MovementGroupRow = {
  type: string;
  _sum: { amount: unknown };
};

function sumCashMovementType(
  rows: MovementGroupRow[],
  type: "SUPPLY" | "WITHDRAWAL",
): number {
  const row = rows.find((item) => item.type === type);

  return row?._sum.amount != null ? Number(row._sum.amount) : 0;
}

export type FinanceCashMovementSummary = {
  source: "OPEN_REGISTER" | "DAY_TOTAL";
  supplyTotal: number;
  withdrawalTotal: number;
  openRegisterCount?: number;
};

export type FinancePaymentBreakdownRow = {
  method: PaymentMethod;
  salesAmount: number;
  fiadoReceiptAmount: number;
  total: number;
  feePercent: number;
  feeAmount: number;
  netTotal: number;
};

export type FinanceOverview = {
  period: BusinessDayRange;
  currentBusinessDate: string;
  completedSalesTotal: number;
  completedSalesCount: number;
  fiadoReceiptsTotal: number;
  fiadoReceiptsCount: number;
  cashMovements: FinanceCashMovementSummary;
  paymentBreakdown: FinancePaymentBreakdownRow[];
  paymentFees: PaymentFeeMap;
  feesTotal: number;
  netReceivedTotal: number;
};

export async function getFinanceOverview(input?: {
  startDate?: string;
  endDate?: string;
}): Promise<FinanceOverview> {
  const now = new Date();
  const currentBusinessDate = getCurrentBusinessDate(now);
  const period = getBusinessDayRange(input?.startDate, input?.endDate, now);
  const dateFilter = { gte: period.start, lt: period.end };

  const [
    salesAgg,
    salesCount,
    fiadoAgg,
    fiadoCount,
    openRegisters,
    salePaymentsToday,
    fiadoPaymentsToday,
    dayCashMovements,
    paymentFees,
  ] = await Promise.all([
    prisma.sale.aggregate({
      where: {
        status: "COMPLETED",
        createdAt: dateFilter,
      },
      _sum: { total: true },
    }),

    prisma.sale.count({
      where: {
        status: "COMPLETED",
        createdAt: dateFilter,
      },
    }),

    prisma.customerAccountMovement.aggregate({
      where: {
        type: "CREDIT",
        deliveryCreditForId: null,
        createdAt: dateFilter,
      },
      _sum: { amount: true },
    }),

    prisma.customerAccountMovement.count({
      where: {
        type: "CREDIT",
        deliveryCreditForId: null,
        createdAt: dateFilter,
      },
    }),

    prisma.cashRegister.findMany({
      where: { status: "OPEN" },
      select: { id: true },
    }),

    prisma.salePayment.groupBy({
      by: ["paymentMethod"],
      where: {
        sale: {
          status: "COMPLETED",
          createdAt: dateFilter,
        },
      },
      _sum: { amount: true },
    }),

    prisma.customerAccountMovementPayment.groupBy({
      by: ["method"],
      where: {
        movement: {
          type: "CREDIT",
          deliveryCreditForId: null,
          createdAt: dateFilter,
        },
      },
      _sum: { amount: true },
    }),

    prisma.cashMovement.groupBy({
      by: ["type"],
      where: { createdAt: dateFilter },
      _sum: { amount: true },
    }),

    getPaymentFeeMap(),
  ]);

  let cashMovements: FinanceCashMovementSummary;

  if (period.isCurrentBusinessDay && openRegisters.length > 0) {
    const registerMovements = await prisma.cashMovement.groupBy({
      by: ["type"],
      where: {
        cashRegisterId: { in: openRegisters.map((register) => register.id) },
      },
      _sum: { amount: true },
    });

    cashMovements = {
      source: "OPEN_REGISTER",
      openRegisterCount: openRegisters.length,
      supplyTotal: sumCashMovementType(registerMovements, "SUPPLY"),
      withdrawalTotal: sumCashMovementType(registerMovements, "WITHDRAWAL"),
    };
  } else {
    cashMovements = {
      source: "DAY_TOTAL",
      supplyTotal: sumCashMovementType(dayCashMovements, "SUPPLY"),
      withdrawalTotal: sumCashMovementType(dayCashMovements, "WITHDRAWAL"),
    };
  }

  const paymentBreakdown = PAYMENT_METHODS.map((method) => {
    const salesAmount = Number(
      salePaymentsToday.find((row) => row.paymentMethod === method)?._sum
        .amount ?? 0,
    );

    const fiadoReceiptAmount = Number(
      fiadoPaymentsToday.find((row) => row.method === method)?._sum.amount ?? 0,
    );

    const total = salesAmount + fiadoReceiptAmount;
    const feePercent = paymentFees[method] ?? 0;
    const feeAmount = calcFeeAmount(total, feePercent);
    const netTotal = calcNetAmount(total, feePercent);

    return {
      method,
      salesAmount,
      fiadoReceiptAmount,
      total,
      feePercent,
      feeAmount,
      netTotal,
    };
  });

  const feesTotal = paymentBreakdown.reduce(
    (sum, row) => sum + row.feeAmount,
    0,
  );
  const grossReceivedTotal = paymentBreakdown.reduce(
    (sum, row) => sum + row.total,
    0,
  );
  const netReceivedTotal =
    Math.round((grossReceivedTotal - feesTotal) * 100) / 100;

  return {
    period,
    currentBusinessDate,
    completedSalesTotal: Number(salesAgg._sum.total ?? 0),
    completedSalesCount: salesCount,
    fiadoReceiptsTotal: Number(fiadoAgg._sum.amount ?? 0),
    fiadoReceiptsCount: fiadoCount,
    cashMovements,
    paymentBreakdown,
    paymentFees,
    feesTotal: Math.round(feesTotal * 100) / 100,
    netReceivedTotal,
  };
}