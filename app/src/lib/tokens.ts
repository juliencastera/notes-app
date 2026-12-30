/** Jetons des todos (`due:`, `remind:`, `p:`), dans la même syntaxe que crates/core/src/todo.rs. */

export interface TodoTokens {
  due: string | null;
  remind: string | null;
  priority: string | null;
}

export type TokenKind = keyof TodoTokens | "tag";

export interface Token {
  kind: TokenKind;
  value: string;
  from: number;
  to: number;
}

const DAY = String.raw`\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2})?`;
const TOKEN = new RegExp(String.raw`(?<=^|\s)(?:due:(${DAY})|remind:(-\d+[mhdj]|${DAY})|p:([1-3])|#(\S+))(?=\s|$)`, "g");

export function findTokens(text: string): Token[] {
  return [...text.matchAll(TOKEN)].map((match) => {
    const [whole, due, remind, priority, tag] = match;
    const [kind, value] = due
      ? (["due", due] as const)
      : remind
        ? (["remind", remind] as const)
        : priority
          ? (["priority", priority] as const)
          : (["tag", tag!] as const);
    return { kind, value, from: match.index, to: match.index + whole.length };
  });
}

export function readTokens(text: string): TodoTokens {
  const value = (kind: TokenKind) => findTokens(text).findLast((token) => token.kind === kind)?.value ?? null;
  return { due: value("due"), remind: value("remind"), priority: value("priority") };
}

export function writeTokens({ due, remind, priority }: TodoTokens): string {
  return [priority && `p:${priority}`, due && `due:${due}`, remind && `remind:${remind}`].filter(Boolean).join(" ");
}

/** Les passages à retirer avant d'écrire de nouveaux jetons ; les tags restent en place. */
export function staleRanges(text: string): { from: number; to: number }[] {
  return findTokens(text)
    .filter((token) => token.kind !== "tag")
    .map(({ from, to }) => ({ from: from > 0 ? from - 1 : from, to }));
}

export function withoutTokens(text: string): string {
  let bare = text;
  for (const { from, to } of staleRanges(text).reverse()) bare = bare.slice(0, from) + bare.slice(to);
  return bare.trimEnd();
}

export function replaceTokens(text: string, tokens: TodoTokens): string {
  return [withoutTokens(text), writeTokens(tokens)].filter(Boolean).join(" ");
}

export function tokenLabel({ kind, value }: Pick<Token, "kind" | "value">): string {
  if (kind === "tag") return `#${value}`;
  if (kind === "priority") return `P${value}`;
  if (kind === "due") return formatDue(value);
  const relative = /^-(\d+)([mhdj])$/.exec(value);
  if (!relative) return `rappel ${formatDue(value)}`;
  const count = Number(relative[1]);
  if (count === 0) return "rappel à l'heure";
  const unit = { m: "min", h: "h", d: "j", j: "j" }[relative[2]!];
  return `rappel ${count} ${unit} avant`;
}

const dayFormat = new Intl.DateTimeFormat("fr", { weekday: "short", day: "numeric", month: "short" });
const dayYearFormat = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short", year: "numeric" });

export function formatDue(due: string, today = new Date()): string {
  const date = new Date(due.includes("T") ? due : `${due}T00:00`);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(date) - midnight(today)) / 86_400_000);
  const near: Record<number, string> = { [-1]: "hier", 0: "aujourd'hui", 1: "demain" };
  const day = near[days] ?? (Math.abs(days) < 180 ? dayFormat : dayYearFormat).format(date);
  return due.includes("T") ? `${day} ${due.slice(11)}` : day;
}

export function localMinute(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
