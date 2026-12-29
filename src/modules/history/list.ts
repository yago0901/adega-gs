import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPaginatedResult,
  normalizeListQuery,
  parseDateRange,
  type ListQueryInput,
  type PaginatedResult,
} from "@/lib/list-query";
import { buildSearchByTerm } from "@/lib/search-ids";

export type HistorySaleItem = {
  id: string;
  status: "PENDING_DELIVERY" | "COMPLETED" | "CANCELLED";
  isDelivery: boolean;
  payments: { paymentMethod: string; amount: number }[];
  deliveryPayments: {
    paymentMethod: string;
    amount: number;
    deliveryType?: "PREPAID" | "TO_COLLECT";
  }[];
  accountAmount: number;
  total: number;
  deliveryFee: number;
  cashReceived: number;
  changeAmount: number;
  createdAt: string;
  cancelledAt: string | null;
  employee: string;
  customer: { name: string; phone: string } | null;
  delivery: {
    status: "PENDING" | "OUT_FOR_DELIVERY" | "COMPLETED" | "CANCELLED";
    motoboyName: string | null;
    fee: number;
    address: string;
    dispatchedAt: string | null;
    returnedAt: string | null;
  } | null;
  items: {
    id: string;
    productName: string;
    productCode: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    total: number;
  }[];
};

export type HistoryMotoboySummaryItem = {
  motoboyId: string | null;
  motoboyName: string;
  deliveries: number;
  completed: number;
  cancelled: number;
  feeTotal: number;
};

export type HistoryCreditItem = {
  id: string;
  kind: "DEBT_RECEIPT" | "CANCELLATION_CREDIT";
  description: string | null;
  amount: number;
  createdAt: string;
  employee: string;
  customer: { name: string; phone: string };
  payments: { paymentMethod: string; amount: number }[];
  cashReceived: number;
  changeAmount: number;
};

export type HistoryCashRegisterItem = {
  id: string;
  status: "OPEN" | "CLOSED";
  openingAmount: number;
  expectedAmount: number | null;
  countedAmount: number | null;
  difference: number | null;
  openedAt: string;
  closedAt: string | null;
  name: string;
  openedBy: string;
  closedBy: string | null;
};

export type HistoryListInput = ListQueryInput & {
  status?: string;
  payment?: string;
  motoboyId?: string;
  tab?: "SALES" | "CREDITS" | "CASH_REGISTERS";
};

const saleInclude = {
  user: { select: { name: true } },
  customer: { select: { name: true, phone: true } },
  items: true,
  payments: true,
  delivery: {
    select: {
      status: true,
      fee: true,
      dispatchedAt: true,
      returnedAt: true,
      motoboy: { select: { name: true } },
      payments: {
        select: { type: true, method: true, amount: true },
      },
    },
  },
  accountMovements: {
    where: { type: "DEBIT" as const },
    select: { amount: true },
  },
} satisfies Prisma.SaleInclude;

function formatSale(
  sale: Prisma.SaleGetPayload<{ include: typeof saleInclude }>,
): HistorySaleItem {
  return {
    id: sale.id,
    status: sale.status,
    isDelivery: Boolean(sale.delivery),
    payments: sale.payments.map((payment) => ({
      paymentMethod: payment.paymentMethod,
      amount: Number(payment.amount),
    })),
    deliveryPayments:
      sale.delivery?.payments.map((payment) => ({
        paymentMethod: payment.method,
        amount: Number(payment.amount),
        deliveryType: payment.type as "PREPAID" | "TO_COLLECT",
      })) ?? [],
    accountAmount: sale.accountMovements.reduce(
      (sum, movement) => sum + Number(movement.amount),
      0,
    ),
    total: Number(sale.total),
    deliveryFee: Number(sale.deliveryFee),
    cashReceived: Number(sale.cashReceived),
    changeAmount: Number(sale.changeAmount),
    createdAt: sale.createdAt.toISOString(),
    cancelledAt: sale.cancelledAt?.toISOString() ?? null,
    employee: sale.user.name,
    delivery: sale.delivery
      ? {
          status: sale.delivery.status,
          motoboyName: sale.delivery.motoboy?.name ?? null,
          fee: Number(sale.delivery.fee),
          address: [
            [sale.deliveryStreet, sale.deliveryNumber]
              .filter(Boolean)
              .join(", "),
            sale.deliveryNeighborhood,
          ]
            .filter(Boolean)
            .join(" · "),
          dispatchedAt: sale.delivery.dispatchedAt?.toISOString() ?? null,
          returnedAt: sale.delivery.returnedAt?.toISOString() ?? null,
        }
      : null,
    items: sale.items.map((item) => ({
      id: item.id,
      productName: item.productName,
      productCode: item.productCode,
      quantity: Number(item.quantity),
      unit: item.unit,
      unitPrice: Number(item.unitPrice),
      total: Number(item.total),
    })),
    customer: sale.customer
      ? {
          name: sale.customer.name,
          phone: sale.customer.phone,
        }
      : null,
  };
}

async function buildHistorySalesWhere(
  input: HistoryListInput,
  query: ReturnType<typeof normalizeListQuery>,
): Promise<Prisma.SaleWhereInput> {
  const createdAt = parseDateRange(query.startDate, query.endDate);
  const where: Prisma.SaleWhereInput = {};

  if (createdAt) {
    where.createdAt = createdAt;
  }

  if (input.motoboyId === "NONE") {
    where.delivery = { is: { motoboyId: null } };
  } else if (input.motoboyId && input.motoboyId !== "ALL") {
    where.delivery = { is: { motoboyId: input.motoboyId } };
  } else if (input.status === "DELIVERY") {
    where.delivery = { isNot: null };
  }

  if (
    input.status === "COMPLETED" ||
    input.status === "CANCELLED" ||
    input.status === "PENDING_DELIVERY"
  ) {
    where.status = input.status;
  }

  if (query.search) {
    const searchTerm = query.search.trim().replace(/^#/, "");
    const byTerm = await buildSearchByTerm<Prisma.SaleWhereInput>(searchTerm, [
      { source: "user", where: (ids) => ({ userId: { in: ids } }) },
      { source: "customerContact", where: (ids) => ({ customerId: { in: ids } }) },
    ]);
    where.OR = [
      { id: { contains: searchTerm, mode: "insensitive" } },
      ...(byTerm ? [{ AND: byTerm }] : []),
    ];
  }

  if (input.payment === "FIADO") {
    where.accountMovements = { some: { type: "DEBIT" } };
  } else if (input.payment && input.payment !== "ALL") {
    const method = input.payment as
      | "CASH"
      | "PIX"
      | "PIX_DIRECT"
      | "CREDIT_CARD"
      | "DEBIT_CARD"
      | "DISCOUNT";

    where.AND = [
      ...(Array.isArray(where.AND)
        ? where.AND
        : where.AND
          ? [where.AND]
          : []),
      {
        OR: [
          { payments: { some: { paymentMethod: method } } },
          { delivery: { payments: { some: { method } } } },
        ],
      },
    ];
  }

  return where;
}

export async function listHistorySales(
  input: HistoryListInput = {},
): Promise<PaginatedResult<HistorySaleItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "createdAt",
    sortDir: input.sortDir ?? "desc",
  });

  const where = await buildHistorySalesWhere(input, query);

  const orderBy: Prisma.SaleOrderByWithRelationInput =
    query.sortBy === "total"
      ? { total: query.sortDir }
      : query.sortBy === "status"
        ? { status: query.sortDir }
        : query.sortBy === "employee"
          ? { user: { name: query.sortDir } }
          : query.sortBy === "motoboy"
            ? { delivery: { motoboy: { name: query.sortDir } } }
            : { createdAt: query.sortDir };

  const [total, sales] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      include: saleInclude,
      orderBy,
      skip: query.skip,
      take: query.take,
    }),
  ]);

  return buildPaginatedResult(
    sales.map(formatSale),
    total,
    query.page,
    query.pageSize,
  );
}

export async function getHistoryMotoboySummary(
  input: HistoryListInput = {},
): Promise<HistoryMotoboySummaryItem[]> {
  const query = normalizeListQuery(input);
  const saleWhere = await buildHistorySalesWhere(input, query);

  const groups = await prisma.delivery.groupBy({
    by: ["motoboyId", "status"],
    where: { sale: saleWhere },
    _count: { _all: true },
    _sum: { fee: true },
  });

  const motoboyIds = groups
    .map((group) => group.motoboyId)
    .filter((id): id is string => Boolean(id));
  const motoboys = motoboyIds.length
    ? await prisma.motoboy.findMany({
        where: { id: { in: motoboyIds } },
        select: { id: true, name: true },
      })
    : [];
  const names = new Map(motoboys.map((motoboy) => [motoboy.id, motoboy.name]));

  const summary = new Map<string, HistoryMotoboySummaryItem>();

  for (const group of groups) {
    const key = group.motoboyId ?? "NONE";
    const current = summary.get(key) ?? {
      motoboyId: group.motoboyId,
      motoboyName: group.motoboyId
        ? (names.get(group.motoboyId) ?? "Motoboy removido")
        : "Sem motoboy",
      deliveries: 0,
      completed: 0,
      cancelled: 0,
      feeTotal: 0,
    };
    const count = group._count._all;

    if (group.status === "CANCELLED") {
      current.cancelled += count;
    } else {
      current.deliveries += count;
      current.feeTotal += Number(group._sum.fee ?? 0);
      if (group.status === "COMPLETED") current.completed += count;
    }

    summary.set(key, current);
  }

  return Array.from(summary.values())
    .map((item) => ({
      ...item,
      feeTotal: Math.round(item.feeTotal * 100) / 100,
    }))
    .sort((a, b) => b.deliveries - a.deliveries);
}

export async function listHistoryCredits(
  input: HistoryListInput = {},
): Promise<PaginatedResult<HistoryCreditItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "createdAt",
    sortDir: input.sortDir ?? "desc",
  });

  const createdAt = parseDateRange(query.startDate, query.endDate);
  const where: Prisma.CustomerAccountMovementWhereInput = {
    type: "CREDIT",
  };

  if (createdAt) {
    where.createdAt = createdAt;
  }

  if (input.status === "CANCELLATION_CREDIT") {
    where.deliveryCreditForId = { not: null };
  } else if (input.status === "DEBT_RECEIPT") {
    where.deliveryCreditForId = null;
  }

  if (query.search) {
    const byTerm =
      await buildSearchByTerm<Prisma.CustomerAccountMovementWhereInput>(
        query.search,
        [
          { source: "user", where: (ids) => ({ userId: { in: ids } }) },
          {
            source: "customerContact",
            where: (ids) => ({ customerId: { in: ids } }),
          },
        ],
      );
    where.OR = [
      { id: { contains: query.search, mode: "insensitive" } },
      ...(byTerm ? [{ AND: byTerm }] : []),
    ];
  }

  if (
    input.payment &&
    input.payment !== "ALL" &&
    input.payment !== "FIADO"
  ) {
    where.payments = {
      some: {
        method: input.payment as
          | "CASH"
          | "PIX"
          | "PIX_DIRECT"
          | "CREDIT_CARD"
          | "DEBIT_CARD"
          | "DISCOUNT",
      },
    };
  }

  const orderBy: Prisma.CustomerAccountMovementOrderByWithRelationInput =
    query.sortBy === "amount"
      ? { amount: query.sortDir }
      : query.sortBy === "employee"
        ? { user: { name: query.sortDir } }
        : { createdAt: query.sortDir };

  const [total, movements] = await Promise.all([
    prisma.customerAccountMovement.count({ where }),
    prisma.customerAccountMovement.findMany({
      where,
      include: {
        user: { select: { name: true } },
        customer: { select: { name: true, phone: true } },
        payments: true,
      },
      orderBy,
      skip: query.skip,
      take: query.take,
    }),
  ]);

  return buildPaginatedResult(
    movements.map((movement) => ({
      id: movement.id,
      kind: movement.deliveryCreditForId
        ? ("CANCELLATION_CREDIT" as const)
        : ("DEBT_RECEIPT" as const),
      description: movement.description,
      amount: Number(movement.amount),
      createdAt: movement.createdAt.toISOString(),
      employee: movement.user.name,
      customer: {
        name: movement.customer.name,
        phone: movement.customer.phone,
      },
      payments: movement.payments.map((payment) => ({
        paymentMethod: payment.method,
        amount: Number(payment.amount),
      })),
      cashReceived: Number(movement.cashReceived),
      changeAmount: Number(movement.changeAmount),
    })),
    total,
    query.page,
    query.pageSize,
  );
}

export async function listHistoryCashRegisters(
  input: HistoryListInput = {},
): Promise<PaginatedResult<HistoryCashRegisterItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "openedAt",
    sortDir: input.sortDir ?? "desc",
  });

  const openedAt = parseDateRange(query.startDate, query.endDate);
  const where: Prisma.CashRegisterWhereInput = {};

  if (openedAt) {
    where.openedAt = openedAt;
  }

  if (query.search) {
    const byTerm = await buildSearchByTerm<Prisma.CashRegisterWhereInput>(
      query.search,
      [
        { source: "cashRegister", where: (ids) => ({ id: { in: ids } }) },
        { source: "user", where: (ids) => ({ openedById: { in: ids } }) },
      ],
    );
    where.OR = [
      { id: { contains: query.search, mode: "insensitive" } },
      ...(byTerm ? [{ AND: byTerm }] : []),
    ];
  }

  const orderBy: Prisma.CashRegisterOrderByWithRelationInput =
    query.sortBy === "openingAmount"
      ? { openingAmount: query.sortDir }
      : query.sortBy === "status"
        ? { status: query.sortDir }
        : { openedAt: query.sortDir };

  const [total, registers] = await Promise.all([
    prisma.cashRegister.count({ where }),
    prisma.cashRegister.findMany({
      where,
      include: {
        openedBy: { select: { name: true } },
        closedBy: { select: { name: true } },
      },
      orderBy,
      skip: query.skip,
      take: query.take,
    }),
  ]);

  return buildPaginatedResult(
    registers.map((register) => ({
      id: register.id,
      status: register.status,
      openingAmount: Number(register.openingAmount),
      expectedAmount:
        register.expectedAmount !== null
          ? Number(register.expectedAmount)
          : null,
      countedAmount:
        register.countedAmount !== null
          ? Number(register.countedAmount)
          : null,
      difference:
        register.difference !== null ? Number(register.difference) : null,
      openedAt: register.openedAt.toISOString(),
      closedAt: register.closedAt?.toISOString() ?? null,
      name: register.name,
      openedBy: register.openedBy.name,
      closedBy: register.closedBy?.name ?? null,
    })),
    total,
    query.page,
    query.pageSize,
  );
}
