/** Cocher et décocher un todo : date de fin, et passage au suivant s'il se répète. Même règle dans crates/core/src/todo.rs. */
import { findTokens, localMinute, readTokens, type Token, type TokenKind, withoutTokens } from "./tokens";

/** Remplace un passage du texte. */
export interface Edit {
  from: number;
  to: number;
  insert: string;
}

export function apply(text: string, edits: Edit[]): string {
  let result = text;
  for (const { from, to, insert } of edits.toSorted((a, b) => b.from - a.from)) {
    result = result.slice(0, from) + insert + result.slice(to);
  }
  return result;
}

/** En temps universel : un changement d'heure ne décale pas une échéance. */
const utc = (moment: string) => new Date(`${moment.includes("T") ? moment : `${moment}T09:00`}:00Z`);
const minute = (date: Date) => date.toISOString().slice(0, 16);

/** La première échéance après aujourd'hui : cochée en retard, une tâche quotidienne ne rattrape pas les jours manqués. */
export function nextDue(due: string, every: string, today: string): string | null {
  const start = utc(due);
  if (Number.isNaN(start.getTime())) return null;
  for (let count = 1; ; count++) {
    const date = new Date(start);
    if (every === "month") {
      date.setUTCMonth(start.getUTCMonth() + count);
      // Le 31 d'un mois plus court déborde sur le suivant : on revient à son dernier jour.
      if (date.getUTCDate() !== start.getUTCDate()) date.setUTCDate(0);
    } else date.setUTCDate(start.getUTCDate() + count * (every === "week" ? 7 : 1));
    const next = minute(date).slice(0, due.length);
    if (next.slice(0, 10) > today.slice(0, 10)) return next;
  }
}

const remove = (text: string, kind: TokenKind): Edit[] =>
  findTokens(text)
    .filter((token) => token.kind === kind)
    .map(({ from, to }) => ({ from: from > 0 ? from - 1 : from, to, insert: "" }));

/** Ce qu'il faut changer au todo coché, et à sa copie qui devient le suivant ; `next` à `null` s'il ne se répète pas. */
export function complete(text: string, now = localMinute(new Date())): { edits: Edit[]; next: Edit[] | null } {
  const tokens = findTokens(text);
  if (tokens.some(({ kind }) => kind === "done")) return { edits: [], next: null };
  const end = text.trimEnd().length;
  const stamp = { from: end, to: text.length, insert: ` done:${now}` };
  const { due, every } = readTokens(text);
  const following = due && every && nextDue(due, every, now);
  if (!following) return { edits: [stamp], next: null };
  const shift = utc(following).getTime() - utc(due).getTime();
  const next = ({ kind, value, from, to }: Token): Edit[] => {
    if (kind === "due") return [{ from, to, insert: `due:${following}` }];
    if (kind !== "remind" || value.startsWith("-")) return [];
    return [{ from, to, insert: `remind:${minute(new Date(utc(value).getTime() + shift))}` }];
  };
  // La répétition passe au suivant : recocher celui-ci n'en crée pas un second.
  return { edits: [...remove(text, "every"), stamp], next: tokens.flatMap(next) };
}

const sameTodo = (a: string, b: string) => {
  const words = (text: string) => text.split(/\s+/).filter(Boolean).sort().join(" ");
  return words(a) === words(b);
};

/** `above` : le todo encore ouvert juste au-dessus. S'il est né en cochant celui-ci, `born` dit de le retirer. */
export function reopen(text: string, above: string | null): { edits: Edit[]; born: boolean } {
  const edits = remove(text, "done");
  const every = above && readTokens(above).every;
  const doneAt = findTokens(text).find(({ kind }) => kind === "done")?.value;
  if (every && doneAt) {
    const open = `${apply(text, edits)} every:${every}`;
    const { next } = complete(open, doneAt);
    if (next && sameTodo(apply(open, next), above)) {
      return { edits: [...edits, { from: text.length, to: text.length, insert: ` every:${every}` }], born: true };
    }
  }
  return { edits, born: false };
}

/** Le texte d'un todo tel que la liste l'affiche. */
export const bareText = (text: string) => withoutTokens(text, []).trim();
