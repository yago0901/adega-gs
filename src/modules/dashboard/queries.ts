import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPaginatedResult,
  normalizeListQuery,
  type ListQueryInput,
  type PaginatedResult,
} from "@/lib/list-query";
import { isLowStock } from "@/shared/stock";

export type DashboardCurrentUser = {
  role: string;
  active: boolean;
  accesses: { module: string }[];
};

export async function getDashboardCurrentUser(
  userId: string,
): Promise<DashboardCurrentUser | null> {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      active: true,
      accesses: {
        select: {
          module: true,
        },
      },
    },
  });
}

function startOfTodaySaoPaulo() {
  const today = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
  return new Date(`${today}T00:00:00-03:00`);
}

type StockSummaryItem = {
  id: string;
  name: string;
  unit: string;
  minStock: number;
  quantity: number;
  purchaseCost: number;
};

async function loadStockSummaries(): Promise<StockSummaryItem[]> {
  const stockItems = await prisma.stockItem.findMany({
    where: {
      active: true,
      OR: [
        // Insumos sem produto vinculado
        { products: { none: {} } },
        // Estoque só conta depois da aprovação do produto
        { products: { some: { active: true, isDraft: false } } },
      ],
    },
    select: {
      id: true,
      name: true,
      unit: true,
      minStock: true,
      purchaseCost: true,
      balance: {
        select: {
          quantity: true,
        },
      },
      packagings: {
        select: {
          conversionFactor: true,
          balance: {
            select: {
              quantity: true,
            },
          },
        },
      },
    },
  });

  return stockItems.map((item) => {
    const looseQuantity = item.balance?.quantity.toNumber() ?? 0;
    const packagedQuantity = item.packagings.reduce((total, packaging) => {
      const quantity = packaging.balance?.quantity.toNumber() ?? 0;
      return total + quantity * packaging.conversionFactor.toNumber();
    }, 0);

    return {
      id: item.id,
      name: item.name,
      unit: item.unit,
      minStock: item.minStock.toNumber(),
      quantity: looseQuantity + packagedQuantity,
      purchaseCost: item.purchaseCost.toNumber(),
    };
  });
}

export type DashboardSummary = {
  salesTodayCount: number;
  salesTodayRevenue: number;
  pendingDeliveries: number;
  openCashRegister: boolean;
  customersWithDebt: number;
  openDebtTotal: number;
  lowStockCount: number;
  draftProducts: number;
  catalogProducts: number;
  inventoryCost: number;
};

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const startOfDay = startOfTodaySaoPaulo();

  const [
    salesAgg,
    pendingDeliveries,
    openCash,
    draftProducts,
    catalogProducts,
    stockSummaries,
    debtCustomers,
  ] = await Promise.all([
    prisma.sale.aggregate({
      where: {
        status: "COMPLETED",
        createdAt: { gte: startOfDay },
      },
      _count: { _all: true },
      _sum: { total: true },
    }),
    prisma.delivery.count({
      where: {
        status: { in: ["PENDING", "OUT_FOR_DELIVERY"] },
      },
    }),
    prisma.cashRegister.findFirst({
      where: { status: "OPEN" },
      select: { id: true },
    }),
    prisma.product.count({
      where: { active: true, isDraft: true },
    }),
    prisma.product.count({
      where: { active: true, isDraft: false },
    }),
    loadStockSummaries(),
    prisma.customer.findMany({
      where: {
        active: true,
        accountMovements: {
          some: {
            type: "DEBIT",
            reversedBy: null,
          },
        },
      },
      select: {
        accountMovements: {
          where: {
            type: "DEBIT",
            reversedBy: null,
          },
          select: {
            amount: true,
            allocationsAsDebit: {
              select: { amount: true },
            },
          },
        },
      },
    }),
  ]);

  const lowStock = stockSummaries.filter((item) =>
    isLowStock(item.quantity, item.minStock),
  );

  const inventoryCost = stockSummaries.reduce(
    (total, item) => total + item.quantity * item.purchaseCost,
    0,
  );

  const customersWithDebt = debtCustomers
    .map((customer) => {
      const totalDebt = customer.accountMovements.reduce((total, movement) => {
        const paid = movement.allocationsAsDebit.reduce(
          (sum, allocation) => sum + Number(allocation.amount),
          0,
        );
        return total + Number(movement.amount) - paid;
      }, 0);
      return Math.max(0, totalDebt);
    })
    .filter((debt) => debt > 0);

  return {
    salesTodayCount: salesAgg._count._all,
    salesTodayRevenue: Number(salesAgg._sum.total ?? 0),
    pendingDeliveries,
    openCashRegister: Boolean(openCash),
    customersWithDebt: customersWithDebt.length,
    openDebtTotal: customersWithDebt.reduce((sum, debt) => sum + debt, 0),
    lowStockCount: lowStock.length,
    draftProducts,
    catalogProducts,
    inventoryCost,
  };
}

export type DashboardLowStockItem = {
  id: string;
  name: string;
  unit: string;
  minStock: number;
  quantity: number;
};

export async function listDashboardLowStock(
  input: ListQueryInput = {},
): Promise<PaginatedResult<DashboardLowStockItem>> {
  const query = normalizeListQuery({
    ...input,
    pageSize: input.pageSize ?? 8,
    sortBy: input.sortBy ?? "quantity",
    sortDir: input.sortDir ?? "asc",
  });

  const summaries = await loadStockSummaries();
  let items = summaries.filter((item) =>
    isLowStock(item.quantity, item.minStock),
  );

  if (query.search) {
    const term = query.search.toLowerCase();
    items = items.filter((item) => item.name.toLowerCase().includes(term));
  }

  items.sort((a, b) => {
    const dir = query.sortDir === "asc" ? 1 : -1;
    if (query.sortBy === "name") {
      return a.name.localeCompare(b.name, "pt-BR") * dir;
    }
    if (query.sortBy === "minStock") {
      return (a.minStock - b.minStock) * dir;
    }
    return (a.quantity - b.quantity) * dir;
  });

  const total = items.length;
  const pageItems = items.slice(query.skip, query.skip + query.take).map((item) => ({
    id: item.id,
    name: item.name,
    unit: item.unit,
    minStock: item.minStock,
    quantity: item.quantity,
  }));

  return buildPaginatedResult(pageItems, total, query.page, query.pageSize);
}

export type DashboardDeliveryItem = {
  id: string;
  status: "PENDING" | "OUT_FOR_DELIVERY";
  createdAt: string;
  saleCode: string;
  customerName: string | null;
  neighborhood: string | null;
  total: number;
  fee: number;
  motoboyName: string | null;
};

export async function listDashboardPendingDeliveries(
  input: ListQueryInput = {},
): Promise<PaginatedResult<DashboardDeliveryItem>> {
  const query = normalizeListQuery({
    ...input,
    pageSize: input.pageSize ?? 8,
    sortBy: input.sortBy ?? "createdAt",
    sortDir: input.sortDir ?? "desc",
  });

  const where: Prisma.DeliveryWhereInput = {
    status: { in: ["PENDING", "OUT_FOR_DELIVERY"] },
    ...(query.search
      ? {
          OR: [
            {
              sale: {
                customer: {
                  name: {
                    contains: query.search,
                    mode: "insensitive" as const,
                  },
                },
              },
            },
            {
              sale: {
                id: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
            },
            {
              sale: {
                deliveryNeighborhood: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
            },
            {
              motoboy: {
                name: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
            },
          ],
        }
      : {}),
  };

  const [total, deliveries] = await Promise.all([
    prisma.delivery.count({ where }),
    prisma.delivery.findMany({
      where,
      orderBy: { createdAt: query.sortDir },
      skip: query.skip,
      take: query.take,
      select: {
        id: true,
        status: true,
        createdAt: true,
        fee: true,
        motoboy: { select: { name: true } },
        sale: {
          select: {
            id: true,
            total: true,
            deliveryNeighborhood: true,
            customer: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  return buildPaginatedResult(
    deliveries.map((delivery) => ({
      id: delivery.id,
      status: delivery.status as "PENDING" | "OUT_FOR_DELIVERY",
      createdAt: delivery.createdAt.toISOString(),
      saleCode: delivery.sale.id.slice(-8).toUpperCase(),
      customerName: delivery.sale.customer?.name ?? null,
      neighborhood: delivery.sale.deliveryNeighborhood ?? null,
      total: Number(delivery.sale.total),
      fee: Number(delivery.fee),
      motoboyName: delivery.motoboy?.name ?? null,
    })),
    total,
    query.page,
    query.pageSize,
  );
}

export type DashboardSaleItem = {
  id: string;
  code: string;
  createdAt: string;
  total: number;
  customerName: string | null;
  isDelivery: boolean;
};

export async function listDashboardTodaySales(
  input: ListQueryInput = {},
): Promise<PaginatedResult<DashboardSaleItem>> {
  const query = normalizeListQuery({
    ...input,
    pageSize: input.pageSize ?? 8,
    sortBy: input.sortBy ?? "createdAt",
    sortDir: input.sortDir ?? "desc",
  });

  const startOfDay = startOfTodaySaoPaulo();

  const where = {
    status: "COMPLETED" as const,
    createdAt: { gte: startOfDay },
    ...(query.search
      ? {
          OR: [
            {
              customer: {
                name: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
            },
            {
              id: {
                contains: query.search,
                mode: "insensitive" as const,
              },
            },
          ],
        }
      : {}),
  };

  const [total, sales] = await Promise.all([
    prisma.sale.count({ where }),
    prisma.sale.findMany({
      where,
      orderBy: { createdAt: query.sortDir },
      skip: query.skip,
      take: query.take,
      select: {
        id: true,
        createdAt: true,
        total: true,
        delivery: { select: { id: true } },
        customer: { select: { name: true } },
      },
    }),
  ]);

  return buildPaginatedResult(
    sales.map((sale) => ({
      id: sale.id,
      code: sale.id.slice(-8).toUpperCase(),
      createdAt: sale.createdAt.toISOString(),
      total: Number(sale.total),
      customerName: sale.customer?.name ?? null,
      isDelivery: Boolean(sale.delivery),
    })),
    total,
    query.page,
    query.pageSize,
  );
}
