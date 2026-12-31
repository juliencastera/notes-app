import { Marked, type Token } from "marked";

/** Un titre de la note. `line` compte à partir de 1, comme pour les todos. */
export interface Heading {
  depth: number;
  text: string;
  line: number;
}

/** En dessous, un sommaire n'apprend rien. */
export const ENOUGH = 3;

const marked = new Marked({ gfm: true });

/** Ce qu'on lit d'un titre, sans ses marques de gras ou de lien ni ses balises HTML. */
function plain(tokens: Token[]): string {
  return tokens
    .map((token) => {
      if (token.type === "html") return "";
      if ("tokens" in token && token.tokens) return plain(token.tokens);
      return "text" in token ? String(token.text) : "";
    })
    .join("");
}

/** Les titres d'un corps de note, dans l'ordre. Vide s'il n'y en a pas assez pour un sommaire. */
export function outline(body: string): Heading[] {
  // Presque toutes les notes s'arrêtent ici, sans analyse.
  if ((body.match(/^ {0,3}(?:#{1,6}[ \t]|=+[ \t]*$|-+[ \t]*$)/gm)?.length ?? 0) < ENOUGH) return [];
  const headings: Heading[] = [];
  let line = 1;
  for (const token of marked.lexer(body)) {
    if (token.type === "heading") {
      const text = plain(token.tokens ?? []).trim();
      if (text) headings.push({ depth: token.depth as number, text, line });
    }
    line += token.raw.split("\n").length - 1;
  }
  return headings.length < ENOUGH ? [] : headings;
}
