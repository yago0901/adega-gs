import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { getBusinessDayRange, getCurrentBusinessDate } from "@/lib/business-day";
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
  return getBusinessDayRange(getCurrentBusinessDate()).start;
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

export type DashboardTopProduct = {
  productId: string;
  name: string;
  quantity: number;
  revenue: number;
};

export type DashboardPeakHoursHeatmap = {
  days: string[];
  hours: number[];
  cells: Array<{
    dayIndex: number;
    hour: number;
    count: number;
    revenue: number;
  }>;
  maxCount: number;
  peakLabel: string | null;
};

export type DashboardSummary = {
  salesTodayCount: number;
  salesTodayRevenue: number;
  averageTicket: number;
  fiadoTotal: number;
  avistaTotal: number;
  fiadoPercent: number;
  avistaPercent: number;
  deliverySalesCount: number;
  deliverySalesRevenue: number;
  counterSalesCount: number;
  counterSalesRevenue: number;
  deliveryPercent: number;
  counterPercent: number;
  topProducts: DashboardTopProduct[];
  peakHoursHeatmap: DashboardPeakHoursHeatmap;
  pendingDeliveries: number;
  openCashRegisterCount: number;
  customersWithDebt: number;
  openDebtTotal: number;
  lowStockCount: number;
  draftProducts: number;
  catalogProducts: number;
  inventoryCost: number;
};

const HEATMAP_DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const HEATMAP_HOURS = [
  11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5,
];

function getSaoPauloWeekdayAndHour(date: Date): { dayIndex: number; hour: number } {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    hour12: false,
  }).format(date);
  const hour = Number(hourStr) % 24;

  // Se for madrugada (00h–05h), pertence ao expediente do dia anterior.
  const shifted = hour < 6 ? new Date(date.getTime() - 6 * 60 * 60 * 1000) : date;
  const weekdayShort = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
  }).format(shifted);

  const map: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };

  return { dayIndex: map[weekdayShort] ?? 0, hour };
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const startOfDay = startOfTodaySaoPaulo();
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    salesAgg,
    deliveryBreakdown,
    fiadoAgg,
    topItemsRaw,
    heatmapSales,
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
    prisma.sale.aggregate({
      where: {
        status: "COMPLETED",
        createdAt: { gte: startOfDay },
        delivery: { isNot: null },
      },
      _count: { _all: true },
      _sum: { total: true },
    }),
    prisma.customerAccountMovement.aggregate({
      where: {
        type: "DEBIT",
        reversedBy: null,
        sale: {
          status: "COMPLETED",
          createdAt: { gte: startOfDay },
        },
      },
      _sum: { amount: true },
    }),
    prisma.saleItem.groupBy({
      by: ["productId", "productName"],
      where: {
        sale: {
          status: "COMPLETED",
          createdAt: { gte: startOfDay },
        },
      },
      _sum: { quantity: true, total: true },
      orderBy: [
        { _sum: { quantity: "desc" } },
        { _sum: { total: "desc" } },
      ],
      take: 10,
    }),
    prisma.sale.findMany({
      where: {
        status: "COMPLETED",
        createdAt: { gte: thirtyDaysAgo },
      },
      select: {
        createdAt: true,
        total: true,
      },
    }),
    prisma.delivery.count({
      where: {
        status: { in: ["PENDING", "OUT_FOR_DELIVERY"] },
      },
    }),
    prisma.cashRegister.count({
      where: { status: "OPEN" },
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

  const salesTodayCount = salesAgg._count._all;
  const salesTodayRevenue = Number(salesAgg._sum.total ?? 0);
  const averageTicket =
    salesTodayCount > 0 ? salesTodayRevenue / salesTodayCount : 0;

  const fiadoTotal = Math.min(
    salesTodayRevenue,
    Number(fiadoAgg._sum.amount ?? 0),
  );
  const avistaTotal = Math.max(0, salesTodayRevenue - fiadoTotal);
  const fiadoPercent =
    salesTodayRevenue > 0 ? (fiadoTotal / salesTodayRevenue) * 100 : 0;
  const avistaPercent =
    salesTodayRevenue > 0 ? (avistaTotal / salesTodayRevenue) * 100 : 0;

  const deliverySalesCount = deliveryBreakdown._count._all;
  const deliverySalesRevenue = Number(deliveryBreakdown._sum.total ?? 0);
  const counterSalesCount = Math.max(0, salesTodayCount - deliverySalesCount);
  const counterSalesRevenue = Math.max(
    0,
    salesTodayRevenue - deliverySalesRevenue,
  );
  const deliveryPercent =
    salesTodayCount > 0 ? (deliverySalesCount / salesTodayCount) * 100 : 0;
  const counterPercent =
    salesTodayCount > 0 ? (counterSalesCount / salesTodayCount) * 100 : 0;

  const topProducts: DashboardTopProduct[] = topItemsRaw.map((item) => ({
    productId: item.productId,
    name: item.productName,
    quantity: Number(item._sum.quantity ?? 0),
    revenue: Number(item._sum.total ?? 0),
  }));

  const cellMap = new Map<string, { count: number; revenue: number }>();
  for (const sale of heatmapSales) {
    const { dayIndex, hour } = getSaoPauloWeekdayAndHour(sale.createdAt);
    const key = `${dayIndex}:${hour}`;
    const current = cellMap.get(key) ?? { count: 0, revenue: 0 };
    current.count += 1;
    current.revenue += Number(sale.total);
    cellMap.set(key, current);
  }

  let maxCount = 0;
  let peakCell: { dayIndex: number; hour: number; count: number } | null = null;
  const cells: DashboardPeakHoursHeatmap["cells"] = [];

  for (let dayIndex = 0; dayIndex < HEATMAP_DAYS.length; dayIndex++) {
    for (const hour of HEATMAP_HOURS) {
      const data = cellMap.get(`${dayIndex}:${hour}`) ?? {
        count: 0,
        revenue: 0,
      };
      if (data.count > maxCount) {
        maxCount = data.count;
        peakCell = { dayIndex, hour, count: data.count };
      }
      cells.push({
        dayIndex,
        hour,
        count: data.count,
        revenue: data.revenue,
      });
    }
  }

  const peakLabel = peakCell
    ? `${HEATMAP_DAYS[peakCell.dayIndex]} às ${String(peakCell.hour).padStart(2, "0")}h (${peakCell.count} ${peakCell.count === 1 ? "venda" : "vendas"})`
    : null;

  return {
    salesTodayCount,
    salesTodayRevenue,
    averageTicket,
    fiadoTotal,
    avistaTotal,
    fiadoPercent,
    avistaPercent,
    deliverySalesCount,
    deliverySalesRevenue,
    counterSalesCount,
    counterSalesRevenue,
    deliveryPercent,
    counterPercent,
    topProducts,
    peakHoursHeatmap: {
      days: HEATMAP_DAYS,
      hours: HEATMAP_HOURS,
      cells,
      maxCount,
      peakLabel,
    },
    pendingDeliveries,
    openCashRegisterCount: openCash,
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
