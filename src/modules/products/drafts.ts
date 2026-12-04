import "server-only";

import { prisma } from "@/lib/prisma";
import {
  buildPaginatedResult,
  normalizeListQuery,
  type ListQueryInput,
  type PaginatedResult,
} from "@/lib/list-query";

export type DraftProductListItem = {
  id: string;
  name: string;
  code: string;
  type: string;
  salePrice: number;
  categoryName: string;
};

export async function countDraftProducts(): Promise<number> {
  return prisma.product.count({
    where: {
      active: true,
      isDraft: true,
    },
  });
}

export type DraftListInput = ListQueryInput & {
  categoryId?: string;
  productType?: "ALL" | "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";
};

const DRAFT_PRODUCT_TYPES = [
  "STANDARD",
  "SUPPLY",
  "FRACTIONAL",
  "COMBO",
] as const;

export async function listDraftProducts(
  input: DraftListInput = {},
): Promise<PaginatedResult<DraftProductListItem>> {
  const query = normalizeListQuery({
    ...input,
    sortBy: input.sortBy ?? "name",
    sortDir: input.sortDir ?? "asc",
    pageSize: input.pageSize ?? 50,
  });

  const productType = (DRAFT_PRODUCT_TYPES as readonly string[]).includes(
    input.productType ?? "",
  )
    ? (input.productType as (typeof DRAFT_PRODUCT_TYPES)[number])
    : undefined;

  const where = {
    active: true,
    isDraft: true,
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(productType ? { type: productType } : {}),
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" as const } },
            { code: { contains: query.search, mode: "insensitive" as const } },
            {
              category: {
                name: { contains: query.search, mode: "insensitive" as const },
              },
            },
          ],
        }
      : {}),
  };

  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: { category: { select: { name: true } } },
      orderBy: { name: query.sortDir },
      skip: query.skip,
      take: query.take,
    }),
  ]);

  return buildPaginatedResult(
    products.map((product) => ({
      id: product.id,
      name: product.name,
      code: product.code,
      type: product.type,
      salePrice: Number(product.salePrice),
      categoryName: product.category.name,
    })),
    total,
    query.page,
    query.pageSize,
  );
}

export type DraftReviewSortDir = "asc" | "desc";

export async function getFirstDraftProductId(
  afterId?: string | null,
  sortDir: DraftReviewSortDir = "asc",
): Promise<string | null> {
  if (afterId) {
    const current = await prisma.product.findUnique({
      where: { id: afterId },
      select: { name: true },
    });

    if (current) {
      const next = await prisma.product.findFirst({
        where: {
          active: true,
          isDraft: true,
          name:
            sortDir === "asc"
              ? { gt: current.name }
              : { lt: current.name },
        },
        orderBy: { name: sortDir },
        select: { id: true },
      });

      // Sem “voltar ao início”: cada direção esgota o próprio lado da fila.
      return next?.id ?? null;
    }
  }

  const first = await prisma.product.findFirst({
    where: { active: true, isDraft: true },
    orderBy: { name: sortDir },
    select: { id: true },
  });

  return first?.id ?? null;
}

export async function approveDraftProduct(id: string) {
  const product = await prisma.product.findFirst({
    where: { id, active: true, isDraft: true },
    select: { id: true },
  });

  if (!product) {
    throw new Error("Rascunho não encontrado ou já aprovado.");
  }

  await prisma.product.update({
    where: { id },
    data: { isDraft: false },
  });
}
