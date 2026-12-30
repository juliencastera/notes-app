/** Les passages d'un texte qui répondent à une recherche. */

export interface Search {
  query: string;
  /** Chaque mot compte, dès son début, comme dans la liste. Sinon la saisie se cherche telle quelle. */
  words: boolean;
}

export interface Range {
  from: number;
  to: number;
}

export type Matcher = (text: string) => Range[];

/** Sans accents ni majuscules, sans jamais changer la longueur : les positions restent celles du texte. */
export function flat(text: string): string {
  const one = (char: string) => {
    const plain = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return plain.length === char.length ? plain : char;
  };
  return text.replace(/[A-Z]+/g, (part) => part.toLowerCase()).replace(/[^\0-\x7f]/gu, one);
}

export function matcher({ query, words }: Search): Matcher {
  const parts = flat(query).split(/\s+/).filter(Boolean).map((part) => part.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"));
  if (!parts.length) return () => [];
  const pattern = words
    ? `(?<![\\p{L}\\p{N}])(?:${parts.sort((a, b) => b.length - a.length).join("|")})`
    : parts.join("\\s+");
  const regex = new RegExp(pattern, "gu");
  return (text) => [...flat(text).matchAll(regex)].map(({ index, 0: found }) => ({ from: index, to: index + found.length }));
}

/** Découpe un texte pour y surligner ce qui répond. */
export function pieces(text: string, match: Matcher): { text: string; hit: boolean }[] {
  const found: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (const { from, to } of match(text)) {
    if (from > at) found.push({ text: text.slice(at, from), hit: false });
    found.push({ text: text.slice(from, to), hit: true });
    at = to;
  }
  if (at < text.length) found.push({ text: text.slice(at), hit: false });
  return found;
}

/** Le passage à montrer d'abord : le premier de ceux qui réunissent le plus de mots cherchés. */
export function bestOf(ranges: Range[], wordAt: (range: Range) => string): number {
  const words = ranges.map((range) => flat(wordAt(range)));
  let best = 0;
  let most = 0;
  for (let i = 0; i < ranges.length; i++) {
    const near = new Set<string>();
    for (let j = i; j < ranges.length && ranges[j]!.from - ranges[i]!.from < 300; j++) near.add(words[j]!);
    if (near.size > most) [best, most] = [i, near.size];
  }
  return best;
}
