/** Un todo de la mini-démo, lu et écrit par le code de l'application. Sert à la construction de la page, puis dans la page. */
import { readSpoken, withoutSpoken } from "../../app/src/lib/spoken.ts";
import { findTokens, localMinute, tokenLabel, type TokenKind } from "../../app/src/lib/tokens.ts";

export interface Todo {
  /** Le texte de la ligne, avec ses jetons. */
  text: string;
  done: string | null;
}

export type Piece = { text: string; kind?: TokenKind };

export const PHRASE = "Rappeler le menuisier demain 9h";
export const EXAMPLES = ["Arroser les plantes dans 3 jours", "Dîner chez Léa samedi 20h", "Renouveler le passeport le 12 mars"];

export const day = (ago = 0) => localMinute(new Date(Date.now() - ago * 86_400_000)).slice(0, 10);

/** Ce que la phrase devient, comme dans « Ajouter un todo ». */
export function understand(phrase: string): { todo: Todo; from: number; to: number } {
  const spoken = readSpoken(phrase);
  const text = (spoken ? `${withoutSpoken(phrase, spoken)} due:${spoken.due}` : phrase).trim();
  return { todo: { text, done: null }, from: spoken?.from ?? 0, to: spoken?.to ?? 0 };
}

const whole = ({ text, done }: Todo) => (done ? `${text} done:${done}` : text);

function pieces(text: string, label: (kind: TokenKind, value: string) => string): Piece[] {
  const list: Piece[] = [];
  let at = 0;
  for (const { kind, value, from, to } of findTokens(text)) {
    if (from > at) list.push({ text: text.slice(at, from) });
    list.push({ text: label(kind, value), kind });
    at = to;
  }
  if (at < text.length) list.push({ text: text.slice(at) });
  return list;
}

export const onScreen = (todo: Todo) => pieces(whole(todo), (kind, value) => tokenLabel({ kind, value }));

export function inFile(todo: Todo): Piece[] {
  const names: Partial<Record<TokenKind, string>> = { priority: "p:", tag: "#" };
  return [{ text: `- [${todo.done ? "x" : " "}] ` }, ...pieces(whole(todo), (kind, value) => `${names[kind] ?? `${kind}:`}${value}`)];
}

export const START: readonly Todo[] = [
  { text: "Acheter les équerres #maison", done: null },
  { text: "Mesurer le mur", done: day(1) },
];
