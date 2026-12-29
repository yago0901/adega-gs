/**
 * Regra única de busca do sistema (navegador e servidor).
 *
 * Ignora acento, maiúsculas, pontuação e espaços ("redbull" = "Red Bull",
 * "269ml" = "269 ml"), além de grafias equivalentes comuns nos cadastros:
 * k/c, y/i, w/v e letra repetida ("coco" = "Coko").
 *
 * A versão em SQL fica em `src/lib/search-ids.ts` e precisa seguir os mesmos passos.
 */

/** Separa um campo do outro para uma palavra não "vazar" entre campos. */
export const SEARCH_FIELD_SEPARATOR = "|";

const MAX_TERMS = 8;
const IGNORED_WORDS = new Set(["de", "do", "da", "dos", "das", "com", "e"]);

function foldLetters(value: string) {
  return value
    .replace(/k/g, "c")
    .replace(/y/g, "i")
    .replace(/w/g, "v")
    .replace(/([a-z])\1+/g, "$1");
}

function stripAccents(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Texto sem espaços: acha palavras escritas juntas ou separadas. */
export function foldCompact(value: string) {
  return foldLetters(stripAccents(value).replace(/[^a-z0-9|]+/g, ""));
}

/** Texto com espaços: usado em palavras curtas, para não casar no meio de duas. */
export function foldSpaced(value: string) {
  return foldLetters(stripAccents(value).replace(/[^a-z0-9|]+/g, " "));
}

/** Palavras da busca já normalizadas. Vazio = busca sem texto útil. */
export function getSearchTerms(query: string): string[] {
  const words = query
    .split(/\s+/)
    .map((word) => stripAccents(word).replace(/[^a-z0-9]+/g, ""))
    .filter(Boolean);

  const relevant = words.filter((word) => !IGNORED_WORDS.has(word));
  const chosen = relevant.length > 0 ? relevant : words;

  return Array.from(
    new Set(
      chosen.map((word) =>
        foldLetters(/^[a-z]{3,}s$/.test(word) ? word.replace(/s+$/, "") : word),
      ),
    ),
  )
    .filter(Boolean)
    .slice(0, MAX_TERMS);
}

/** Palavras curtas só valem dentro de uma palavra; números podem juntar (telefone). */
export function usesCompactMatch(term: string) {
  return term.length >= 4 || /^\d{3,}$/.test(term);
}

/** Todas as palavras precisam aparecer em algum dos campos. */
export function matchesSearch(
  query: string,
  ...fields: (string | null | undefined)[]
): boolean {
  const terms = getSearchTerms(query);
  if (terms.length === 0) return true;

  const text = fields.filter(Boolean).join(SEARCH_FIELD_SEPARATOR);
  const compact = foldCompact(text);
  const spaced = foldSpaced(text);

  return terms.every((term) =>
    (usesCompactMatch(term) ? compact : spaced).includes(term),
  );
}
