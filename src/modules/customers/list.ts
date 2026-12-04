import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  buildPaginatedResult,
  normalizeListQuery,
  type ListQueryInput,
  type PaginatedResult,
  type SortDirection,
} from "@/lib/list-query";

export type CustomerStatusFilter = "ACTIVE" | "INACTIVE" | "ALL";

export type CustomerListItem = {
  id: string;
  name: string;
  phone: string;
  active: boolean;
  addressesCount: number;
  defaultAddress: {
    street: string;
    number: string;
    neighborhood: string;
    city: string;
    state: string;
    deliveryFee: number;
  } | null;
};

export type CustomerListInput = ListQueryInput & {
  deliveryFeeFilter?: "ALL" | "ZERO";
  /** Situação do cadastro. Padrão: ativos e desativados (o PDV filtra só os ativos). */
  status?: CustomerStatusFilter;
};

const customerInclude = {
  addresses: {
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  },
} satisfies Prisma.CustomerInclude;

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Ids dos clientes ordenados pelo endereço padrão (rua, bairro, cidade e número),
 * com paginação feita no banco. Os filtros espelham o `where` usado no restante
 * da listagem (ativo, taxa zero e busca por nome, telefone ou endereço).
 */
async function listCustomerIdsOrderedByAddress(params: {
  search: string;
  deliveryFeeFilter?: "ALL" | "ZERO";
  status: CustomerStatusFilter;
  sortDir: SortDirection;
  skip: number;
  take: number;
}) {
  const conditions: Prisma.Sql[] = [];

  if (params.status !== "ALL") {
    conditions.push(Prisma.sql`c."active" = ${params.status === "ACTIVE"}`);
  }

  if (conditions.length === 0) {
    conditions.push(Prisma.sql`TRUE`);
  }

  if (params.deliveryFeeFilter === "ZERO") {
    conditions.push(
      Prisma.sql`EXISTS (
        SELECT 1 FROM "CustomerAddress" za
        WHERE za."customerId" = c."id" AND za."deliveryFee" = 0
      )`,
    );
  }

  if (params.search) {
    const pattern = `%${escapeLike(params.search)}%`;

    conditions.push(
      Prisma.sql`(
        c."name" ILIKE ${pattern}
        OR c."phone" ILIKE ${pattern}
        OR EXISTS (
          SELECT 1 FROM "CustomerAddress" sa
          WHERE sa."customerId" = c."id"
            AND (
              sa."city" ILIKE ${pattern}
              OR sa."street" ILIKE ${pattern}
              OR sa."neighborhood" ILIKE ${pattern}
            )
        )
      )`,
    );
  }

  const direction = params.sortDir === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;

  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT c."id"
    FROM "Customer" c
    LEFT JOIN LATERAL (
      SELECT a."street", a."neighborhood", a."city", a."number"
      FROM "CustomerAddress" a
      WHERE a."customerId" = c."id"
      ORDER BY a."isDefault" DESC, a."createdAt" ASC
      LIMIT 1
    ) d ON TRUE
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY
      lower(btrim(d."street")) ${direction} NULLS LAST,
      lower(btrim(d."neighborhood")) ${direction} NULLS LAST,
      lower(btrim(d."city")) ${direction} NULLS LAST,
      NULLIF(regexp_replace(d."number", '[^0-9]', '', 'g'), '')::numeric ${direction} NULLS LAST,
      d."number" ${direction} NULLS LAST,
      c."name" ASC,
      c."id" ASC
    LIMIT ${params.take} OFFSET ${params.skip}
  `);

  return rows.map((row) => row.id);
}

export async function listCustomers(
  input: CustomerListInput = {},
): Promise<PaginatedResult<CustomerListItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "address",
    sortDir: input.sortDir ?? "asc",
  });

  const status: CustomerStatusFilter = input.status ?? "ALL";

  const where: Prisma.CustomerWhereInput = {};

  if (status !== "ALL") {
    where.active = status === "ACTIVE";
  }

  if (input.deliveryFeeFilter === "ZERO") {
    where.addresses = {
      some: {
        deliveryFee: 0,
      },
    };
  }

  if (query.search) {
    where.OR = [
      { name: { contains: query.search, mode: "insensitive" } },
      { phone: { contains: query.search, mode: "insensitive" } },
      {
        addresses: {
          some: {
            OR: [
              { city: { contains: query.search, mode: "insensitive" } },
              { street: { contains: query.search, mode: "insensitive" } },
              { neighborhood: { contains: query.search, mode: "insensitive" } },
            ],
          },
        },
      },
    ];
  }

  const loadCustomers = async () => {
    if (query.sortBy === "address") {
      const ids = await listCustomerIdsOrderedByAddress({
        search: query.search,
        deliveryFeeFilter: input.deliveryFeeFilter,
        status,
        sortDir: query.sortDir,
        skip: query.skip,
        take: query.take,
      });

      const found = await prisma.customer.findMany({
        where: { id: { in: ids } },
        include: customerInclude,
      });

      const byId = new Map(found.map((customer) => [customer.id, customer]));

      return ids.flatMap((id) => {
        const customer = byId.get(id);
        return customer ? [customer] : [];
      });
    }

    const orderBy: Prisma.CustomerOrderByWithRelationInput =
      query.sortBy === "phone"
        ? { phone: query.sortDir }
        : { name: query.sortDir };

    return prisma.customer.findMany({
      where,
      include: customerInclude,
      orderBy,
      skip: query.skip,
      take: query.take,
    });
  };

  const [total, customers] = await Promise.all([
    prisma.customer.count({ where }),
    loadCustomers(),
  ]);

  return buildPaginatedResult(
    customers.map((customer) => {
      const defaultAddress =
        customer.addresses.find((address) => address.isDefault) ??
        customer.addresses[0] ??
        null;

      return {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        active: customer.active,
        addressesCount: customer.addresses.length,
        defaultAddress: defaultAddress
          ? {
              street: defaultAddress.street,
              number: defaultAddress.number,
              neighborhood: defaultAddress.neighborhood,
              city: defaultAddress.city,
              state: defaultAddress.state,
              deliveryFee: Number(defaultAddress.deliveryFee),
            }
          : null,
      };
    }),
    total,
    query.page,
    query.pageSize,
  );
}
