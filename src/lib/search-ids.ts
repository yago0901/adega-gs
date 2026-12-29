import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getSearchTerms, usesCompactMatch } from "@/lib/search-text";

/**
 * Versão no banco da regra de `src/lib/search-text.ts`: devolve os ids que
 * combinam com cada palavra, para usar em `id: { in: ids }` no Prisma.
 */

/** Só constantes deste arquivo entram como SQL; o texto digitado vai como parâmetro. */
const SOURCES = {
  product: Prisma.sql`
    SELECT p."id" AS id,
      concat_ws('|', p."name", p."code", p."barcode", p."description", c."name", sp."name") AS txt
    FROM "Product" p
    LEFT JOIN "Category" c ON c."id" = p."categoryId"
    LEFT JOIN "StockPackaging" sp ON sp."id" = p."stockPackagingId"`,
  customer: Prisma.sql`
    SELECT cu."id" AS id,
      concat_ws('|', cu."name", cu."phone", (
        SELECT string_agg(concat_ws('|', a."street", a."number", a."neighborhood", a."city"), '|')
        FROM "CustomerAddress" a
        WHERE a."customerId" = cu."id"
      )) AS txt
    FROM "Customer" cu`,
  customerContact: Prisma.sql`
    SELECT "id" AS id, concat_ws('|', "name", "phone") AS txt FROM "Customer"`,
  user: Prisma.sql`
    SELECT "id" AS id, "name" AS txt FROM "User"`,
  employee: Prisma.sql`
    SELECT "id" AS id, concat_ws('|', "name", "username", "email") AS txt FROM "User"`,
  motoboy: Prisma.sql`
    SELECT "id" AS id, concat_ws('|', "name", "phone", "notes") AS txt FROM "Motoboy"`,
  cashRegister: Prisma.sql`
    SELECT "id" AS id, "name" AS txt FROM "CashRegister"`,
  stockItem: Prisma.sql`
    SELECT "id" AS id, "name" AS txt FROM "StockItem"`,
  stockPackaging: Prisma.sql`
    SELECT "id" AS id, "name" AS txt FROM "StockPackaging"`,
  /** O "id" é o próprio bairro gravado na venda. */
  deliveryNeighborhood: Prisma.sql`
    SELECT DISTINCT "deliveryNeighborhood" AS id, "deliveryNeighborhood" AS txt
    FROM "Sale" WHERE "deliveryNeighborhood" IS NOT NULL`,
  /** O "id" é o próprio motivo; ficam de fora os automáticos com código de venda. */
  movementReason: Prisma.sql`
    SELECT DISTINCT "reason" AS id, "reason" AS txt
    FROM "StockMovement"
    WHERE "reason" IS NOT NULL AND "reason" !~ 'c[a-z0-9]{20,}'`,
} satisfies Record<string, Prisma.Sql>;

export type SearchSource = keyof typeof SOURCES;

const ACCENTED =
  "áàâãäåéèêëíìîïóòôõöúùûüçñýÁÀÂÃÄÅÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑÝ";
const PLAIN = "aaaaaaeeeeiiiiooooouuuucnyaaaaaaeeeeiiiiooooouuuucny";

/** Ids encontrados para cada palavra, na mesma ordem de `terms`. */
export async function findIdsByTerm(
  source: SearchSource,
  terms: string[],
): Promise<string[][]> {
  if (terms.length === 0) return [];

  const matches = terms.map((term, index) => {
    const column = usesCompactMatch(term)
      ? Prisma.sql`folded.compact`
      : Prisma.sql`folded.spaced`;
    return Prisma.sql`SELECT ${index}::int AS term, id FROM folded WHERE strpos(${column}, ${term}) > 0`;
  });

  const rows = await prisma.$queryRaw<{ term: number; id: string }[]>(
    Prisma.sql`
      WITH source AS (${SOURCES[source]}),
      plain AS (
        SELECT id, translate(lower(normalize(txt, NFC)), ${ACCENTED}, ${PLAIN}) AS txt
        FROM source
      ),
      folded AS MATERIALIZED (
        SELECT id,
          regexp_replace(
            translate(regexp_replace(txt, '[^a-z0-9|]+', '', 'g'), 'kyw', 'civ'),
            '([a-z])\\1+', '\\1', 'g'
          ) AS compact,
          regexp_replace(
            translate(regexp_replace(txt, '[^a-z0-9|]+', ' ', 'g'), 'kyw', 'civ'),
            '([a-z])\\1+', '\\1', 'g'
          ) AS spaced
        FROM plain
      )
      ${Prisma.join(matches, " UNION ALL ")}
    `,
  );

  const result: string[][] = terms.map(() => []);
  for (const row of rows) result[row.term].push(row.id);
  return result;
}

/** Ids em que todas as palavras aparecem; `null` quando não há o que buscar. */
export async function findMatchingIds(
  source: SearchSource,
  search: string,
): Promise<string[] | null> {
  const terms = getSearchTerms(search);
  if (terms.length === 0) return null;

  const [first, ...others] = await findIdsByTerm(source, terms);
  const sets = others.map((ids) => new Set(ids));
  return first.filter((id) => sets.every((set) => set.has(id)));
}

/**
 * Para listas que procuram em mais de um cadastro (ex.: cliente OU funcionário):
 * cada palavra precisa aparecer em pelo menos um deles.
 */
export async function buildSearchByTerm<Where>(
  search: string,
  relations: { source: SearchSource; where: (ids: string[]) => Where }[],
): Promise<{ OR: Where[] }[] | null> {
  const terms = getSearchTerms(search);
  if (terms.length === 0) return null;

  const idsByRelation = await Promise.all(
    relations.map((relation) => findIdsByTerm(relation.source, terms)),
  );

  return terms.map((_, termIndex) => ({
    OR: relations.map((relation, relationIndex) =>
      relation.where(idsByRelation[relationIndex][termIndex]),
    ),
  }));
}
