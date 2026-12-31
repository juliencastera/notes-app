import { Marked, type Token, type Tokens } from "marked";

/** Un bloc Markdown de premier niveau, avec ses octets d'origine. */
export interface Block {
  text: string;
  /** Lignes vides qui suivent le bloc. */
  gap: string;
  token: Token;
}

export interface Blocks {
  /** Lignes vides avant le premier bloc. */
  lead: string;
  blocks: Block[];
}

const marked = new Marked({ gfm: true });

/**
 * Découpe un corps de note en blocs. Garantie : lead + (text + gap)… redonne la source exacte.
 * Rend `null` si cette garantie ne tient pas : la note ne s'ouvre alors qu'en mode Markdown.
 */
export function splitBlocks(source: string): Blocks | null {
  let lead = "";
  const blocks: Block[] = [];
  for (const token of marked.lexer(source).flatMap(splitList)) {
    const previous = blocks.at(-1);
    if (token.type === "space") {
      if (previous) previous.gap += token.raw;
      else lead += token.raw;
      continue;
    }
    const text = token.raw.replace(/\s+$/, "");
    if (!text) return null;
    blocks.push({ text, gap: token.raw.slice(text.length), token });
  }
  return joinBlocks({ lead, blocks }) === source ? { lead, blocks } : null;
}

/**
 * Des puces suivies de todos, ou des todos séparés par des lignes vides, forment une seule liste en Markdown mais
 * plusieurs dans l'éditeur riche. On la coupe aux mêmes endroits que lui.
 */
function splitList(token: Token): Token[] {
  if (token.type !== "list" || token.ordered) return [token];
  const list = token as Tokens.List;
  const items = list.items.map((item) => item.raw).join("");
  if (!list.raw.startsWith(items) || list.raw.slice(items.length).trim()) return [token];
  const parts: Tokens.List[] = [];
  for (const item of list.items) {
    const part = parts.at(-1);
    const spaced = item.task && /\n[ \t]*\n$/.test(part?.items.at(-1)!.raw ?? "");
    if (part && part.items[0]!.task === item.task && !spaced) {
      part.items.push(item);
      part.raw += item.raw;
    } else parts.push({ ...list, items: [item], raw: item.raw });
  }
  // Le dernier élément arrive sans son saut de ligne final.
  parts.at(-1)!.raw += list.raw.slice(items.length);
  return parts;
}

export function joinBlocks({ lead, blocks }: Blocks): string {
  return lead + blocks.map((block) => block.text + block.gap).join("");
}

export function containsHtml(token: Token): boolean {
  if (token.type === "html") return true;
  const { tokens, items, header, rows } = token as {
    tokens?: Token[];
    items?: Token[];
    header?: { tokens: Token[] }[];
    rows?: { tokens: Token[] }[][];
  };
  const cells = [...(header ?? []), ...(rows ?? []).flat()].flatMap((cell) =>
    // Seul moyen d'aller à la ligne dans une cellule, et l'éditeur riche le comprend.
    cell.tokens.filter(({ type, raw }) => type !== "html" || !/^<br\s*\/?>$/i.test(raw)),
  );
  return [...(tokens ?? []), ...(items ?? []), ...cells].some(containsHtml);
}
