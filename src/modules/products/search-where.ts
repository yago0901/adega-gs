import type { Prisma } from "@/generated/prisma/client";

type ProductTypeValue = "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";

const TYPE_KEYWORDS: { prefix: string; type: ProductTypeValue }[] = [
  { prefix: "dose", type: "FRACTIONAL" },
  { prefix: "fracion", type: "FRACTIONAL" },
  { prefix: "combo", type: "COMBO" },
  { prefix: "insumo", type: "SUPPLY" },
  { prefix: "descartave", type: "SUPPLY" },
  { prefix: "comum", type: "STANDARD" },
];

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Cada palavra da busca precisa aparecer em algum campo do produto
 * (nome, código, código de barras, descrição, categoria, embalagem ou tipo).
 */
export function buildProductSearchWhere(
  search: string,
): Prisma.ProductWhereInput | null {
  const terms = search
    .trim()
    .replace(/^#/, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);

  if (terms.length === 0) return null;

  return {
    AND: terms.map((term) => {
      const normalized = normalize(term);
      const types = TYPE_KEYWORDS.filter(
        (keyword) =>
          normalized.length >= 3 &&
          (keyword.prefix.startsWith(normalized) ||
            normalized.startsWith(keyword.prefix)),
      ).map((keyword) => keyword.type);

      const or: Prisma.ProductWhereInput[] = [
        { name: { contains: term, mode: "insensitive" } },
        { code: { contains: term, mode: "insensitive" } },
        { barcode: { contains: term, mode: "insensitive" } },
        { description: { contains: term, mode: "insensitive" } },
        { category: { name: { contains: term, mode: "insensitive" } } },
        { stockPackaging: { name: { contains: term, mode: "insensitive" } } },
      ];

      if (types.length > 0) {
        or.push({ type: { in: Array.from(new Set(types)) } });
      }

      return { OR: or };
    }),
  };
}
