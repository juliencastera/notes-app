/** Un todo de la mini-démo, lu et écrit par le code de l'application. Sert à la construction de la page, puis dans la page. */
import { readSpoken, withoutSpoken } from "../../app/src/lib/spoken.ts";
import { findTokens, localMinute, tokenLabel, type TokenKind } from "../../app/src/lib/tokens.ts";

export interface Todo {
  /** Le texte de la ligne, avec ses jetons. */
  text: string;
  done: string | null;
}

export type Piece = { text: string; kind?: TokenKind; value?: string; words?: boolean };

/** L'exemple à côté du titre, puis celui de l'essai. */
export const HOOK = "Rappeler le menuisier demain 9h";
export const PHRASE = "Appeler le dentiste lundi 9h";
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
    list.push({ text: label(kind, value), kind, value });
    at = to;
  }
  if (at < text.length) list.push({ text: text.slice(at) });
  return list;
}

/** La classe d'un morceau ; aucune pour le reste de la ligne. Dans l'application, chaque priorité a sa teinte. */
export const look = ({ kind, value, words }: Piece) =>
  !kind ? (words ? "words" : "") : `token ${kind}${kind === "priority" ? ` p${value}` : ""}`;

/** L'espace avant une pastille reste à part : un todo coché ne la raye pas. */
export const onScreen = (todo: Todo) =>
  pieces(whole(todo), (kind, value) => tokenLabel({ kind, value })).flatMap((piece): Piece[] => {
    if (piece.kind) return [piece];
    const words = piece.text.trim();
    return words ? [{ text: words, words: true }, { text: " " }] : [piece];
  });

export function inFile(todo: Todo): Piece[] {
  const names: Partial<Record<TokenKind, string>> = { priority: "p:", tag: "#" };
  return [{ text: `- [${todo.done ? "x" : " "}] ` }, ...pieces(whole(todo), (kind, value) => `${names[kind] ?? `${kind}:`}${value}`)];
}

export const START: readonly Todo[] = [
  { text: `Payer le loyer due:${day(-4)} every:month remind:-1d`, done: null },
  { text: `Confirmer la chambre p:1 due:${day(-3)}T18:00 #famille`, done: null },
  { text: "Mesurer le mur", done: day(1) },
];
