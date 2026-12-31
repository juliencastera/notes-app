/** Jetons des todos (`due:`, `remind:`, `every:`, `p:`, `done:`), dans la même syntaxe que crates/core/src/todo.rs. */

import { LOCALE, t } from "./lang";

export interface TodoTokens {
  due: string | null;
  remind: string | null;
  priority: string | null;
  /** `day`, `week` ou `month`. */
  every: string | null;
}

export type TokenKind = keyof TodoTokens | "done" | "tag";

export interface Token {
  kind: TokenKind;
  value: string;
  from: number;
  to: number;
}

const DAY = String.raw`\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?`;
const TOKEN = new RegExp(
  String.raw`(?<=^|\s)(?:due:(?<due>${DAY})|remind:(?<remind>-\d+[mhdj]|${DAY})|p:(?<priority>[1-3])|every:(?<every>day|week|month)|done:(?<done>${DAY})|#(?<tag>\S+))(?=\s|$)`,
  "g",
);

export function findTokens(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map((match) => {
    const [kind, value] = Object.entries(match.groups!).find(([, value]) => value !== undefined) as [TokenKind, string];
    return { kind, value, from: match.index, to: match.index + match[0].length };
  });
}

export function readTokens(text: string): TodoTokens {
  const value = (kind: TokenKind) => findTokens(text).findLast((token) => token.kind === kind)?.value ?? null;
  return { due: value("due"), remind: value("remind"), priority: value("priority"), every: value("every") };
}

export function writeTokens({ due, remind, priority, every }: TodoTokens): string {
  const tokens = { p: priority, due, remind, every };
  return Object.entries(tokens)
    .flatMap(([name, value]) => value && `${name}:${value}`)
    .filter(Boolean)
    .join(" ");
}

/** Les passages à retirer avant d'écrire de nouveaux jetons ; les tags et la date de fin restent en place. */
export function staleRanges(text: string, keep: TokenKind[] = ["tag", "done"]): { from: number; to: number }[] {
  return findTokens(text)
    .filter((token) => !keep.includes(token.kind))
    .map(({ from, to }) => ({ from: from > 0 ? from - 1 : from, to }));
}

export function withoutTokens(text: string, keep?: TokenKind[]): string {
  let bare = text;
  for (const { from, to } of staleRanges(text, keep).reverse()) bare = bare.slice(0, from) + bare.slice(to);
  return bare.trimEnd();
}

export function replaceTokens(text: string, tokens: TodoTokens): string {
  return [withoutTokens(text), writeTokens(tokens)].filter(Boolean).join(" ");
}

export const REPEATS: readonly [every: string, label: string][] = [
  ["day", t("Chaque jour", "Every day")],
  ["week", t("Chaque semaine", "Every week")],
  ["month", t("Chaque mois", "Every month")],
];

export function tokenLabel({ kind, value }: Pick<Token, "kind" | "value">): string {
  if (kind === "tag") return `#${value}`;
  if (kind === "priority") return `P${value}`;
  if (kind === "due") return formatDue(value);
  if (kind === "done") return t(`fait ${formatDue(value)}`, `done ${formatDue(value)}`);
  if (kind === "every") return REPEATS.find(([every]) => every === value)![1].toLowerCase();
  const relative = /^-(\d+)([mhdj])$/.exec(value);
  if (!relative) return t(`rappel ${formatDue(value)}`, `reminder ${formatDue(value)}`);
  const count = Number(relative[1]);
  if (count === 0) return t("rappel à l'heure", "reminder on time");
  const unit = { m: "min", h: "h", d: t("j", "d"), j: t("j", "d") }[relative[2]!];
  return t(`rappel ${count} ${unit} avant`, `reminder ${count} ${unit} before`);
}

/** Les cases d'un texte rendu par `inWords`. */
export const UNDONE = "☐";
export const DONE = "☑";

/**
 * Le texte d'une note, avec ses échéances en français : « due:2027-01-05 » se lit « mar. 5 janv. ». Un todo y commence
 * par sa case, après son numéro s'il en a un.
 */
export function inWords(text: string): string {
  return text.replace(/^[ \t]*(?:[-*+]|\d+[.)]) +\[[ xX]\](?=\s|$).*$/gm, (line) =>
    findTokens(line)
      .reverse()
      .reduce((line, token) => line.slice(0, token.from) + tokenLabel(token) + line.slice(token.to), line)
      .replace(/(?:[-*+] +)?\[([ xX])\]/, (_, mark: string) => (mark === " " ? UNDONE : DONE)),
  );
}

const dayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "numeric", month: "short" });
const dayYearFormat = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric" });

export function formatDue(due: string, today = new Date()): string {
  const date = new Date(due.includes("T") ? due : `${due}T00:00`);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(date) - midnight(today)) / 86_400_000);
  const near: Record<number, string> = { [-1]: t("hier", "yesterday"), 0: t("aujourd'hui", "today"), 1: t("demain", "tomorrow") };
  const day = near[days] ?? (Math.abs(days) < 180 ? dayFormat : dayYearFormat).format(date);
  return due.includes("T") ? `${day} ${due.slice(11)}` : day;
}

export function localMinute(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
