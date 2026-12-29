import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { findIdsByTerm } from "@/lib/search-ids";
import { getSearchTerms } from "@/lib/search-text";

type ProductTypeValue = "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";

const TYPE_KEYWORDS: { prefix: string; type: ProductTypeValue }[] = [
  { prefix: "dose", type: "FRACTIONAL" },
  { prefix: "fracion", type: "FRACTIONAL" },
  { prefix: "combo", type: "COMBO" },
  { prefix: "insumo", type: "SUPPLY" },
  { prefix: "descartave", type: "SUPPLY" },
  { prefix: "comum", type: "STANDARD" },
];

/**
 * Cada palavra da busca precisa aparecer em algum campo do produto
 * (nome, código, código de barras, descrição, categoria, embalagem ou tipo),
 * sem diferenciar acento, espaço ou grafia parecida (ver `lib/search-text.ts`).
 */
export async function buildProductSearchWhere(
  search: string,
): Promise<Prisma.ProductWhereInput | null> {
  const terms = getSearchTerms(search);
  if (terms.length === 0) return null;

  const idsByTerm = await findIdsByTerm("product", terms);

  return {
    AND: terms.map((term, index) => {
      const types = TYPE_KEYWORDS.filter(
        (keyword) =>
          term.length >= 3 &&
          (keyword.prefix.startsWith(term) || term.startsWith(keyword.prefix)),
      ).map((keyword) => keyword.type);

      const or: Prisma.ProductWhereInput[] = [{ id: { in: idsByTerm[index] } }];

      if (types.length > 0) {
        or.push({ type: { in: Array.from(new Set(types)) } });
      }

      return { OR: or };
    }),
  };
}
