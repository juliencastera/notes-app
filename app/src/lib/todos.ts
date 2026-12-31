/** Range les todos par échéance, par note, et ceux qui sont terminés par date de fin. */
import { localMinute } from "./tokens";
import type { TodoRow } from "./types";

export interface Group {
  name: string;
  todos: TodoRow[];
}

/** Le jour (`AAAA-MM-JJ`) à `offset` jours de maintenant. */
export function dayFrom(offset: number, now = new Date()): string {
  return localMinute(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)).slice(0, 10);
}

export const LATE = "En retard";

export function byDue(todos: TodoRow[], now = new Date()): Group[] {
  const [today, week] = [dayFrom(0, now), dayFrom(7, now)];
  const groups: Group[] = [LATE, "Aujourd'hui", "Dans les 7 jours", "Plus tard", "Sans échéance"].map((name) => ({
    name,
    todos: [],
  }));
  for (const todo of todos) {
    const date = todo.due?.slice(0, 10);
    groups[!date ? 4 : date < today ? 0 : date === today ? 1 : date <= week ? 2 : 3]!.todos.push(todo);
  }
  return groups.filter((group) => group.todos.length);
}

/** Ceux de chaque note, dans l'ordre du texte. */
export function byNote(todos: readonly TodoRow[]): Map<string, TodoRow[]> {
  const notes = new Map<string, TodoRow[]>();
  for (const todo of todos) {
    const own = notes.get(todo.note_id);
    if (own) own.push(todo);
    else notes.set(todo.note_id, [todo]);
  }
  for (const own of notes.values()) own.sort((a, b) => a.line - b.line);
  return notes;
}

export const leftOf = (todos: readonly TodoRow[]): number => todos.filter((todo) => !todo.done).length;

export function leftLabel(todos: readonly TodoRow[]): string {
  const left = leftOf(todos);
  return left ? `${left} à faire` : "Tout est fait";
}

const latestFirst = (a: TodoRow, b: TodoRow) => (b.done_at ?? "").localeCompare(a.done_at ?? "");

export function doneToday(todos: TodoRow[], now = new Date()): TodoRow[] {
  const today = dayFrom(0, now);
  return todos.filter((todo) => todo.done && todo.done_at?.slice(0, 10) === today).sort(latestFirst);
}

const monthFormat = new Intl.DateTimeFormat("fr", { month: "long", year: "numeric" });

/** Aujourd'hui, hier, le reste de la semaine depuis lundi, puis mois par mois. */
export function byDone(todos: TodoRow[], now = new Date()): Group[] {
  const [today, yesterday, monday] = [0, -1, -((now.getDay() + 6) % 7)].map((offset) => dayFrom(offset, now));
  const nameOf = (at: string | null) => {
    if (!at) return "Plus anciens";
    const date = at.slice(0, 10);
    // L'horloge d'un autre PC peut avancer un peu.
    if (date >= today!) return "Aujourd'hui";
    if (date === yesterday) return "Hier";
    if (date >= monday!) return "Cette semaine";
    const month = monthFormat.format(new Date(`${date}T00:00`));
    return month[0]!.toUpperCase() + month.slice(1);
  };
  const groups = new Map<string, TodoRow[]>();
  for (const todo of todos.filter(({ done }) => done).sort(latestFirst)) {
    const name = nameOf(todo.done_at);
    const group = groups.get(name);
    if (group) group.push(todo);
    else groups.set(name, [todo]);
  }
  return [...groups].map(([name, todos]) => ({ name, todos }));
}

/** L'échéance reportée au jour `to` : même heure, sauf si elle est déjà passée. Même règle dans crates/core/src/todo.rs. */
export function postponed(due: string, to: string, now = localMinute(new Date())): string {
  const next = to + due.slice(10);
  return next.length > 10 && next <= now ? to : next;
}

/** Le jeton `remind:` qui donne cette alerte : la liste n'en connaît que la date. */
export function remindToken({ due, remind_at }: TodoRow): string | null {
  if (!remind_at || !due) return remind_at;
  const utc = (moment: string) => Date.parse(`${moment}:00Z`);
  // Sans heure, une échéance compte comme 9 h.
  const minutes = (utc(due.length > 10 ? due : `${due}T09:00`) - utc(remind_at)) / 60_000;
  if (minutes < 0) return remind_at;
  if (minutes && minutes % 1440 === 0) return `-${minutes / 1440}d`;
  return minutes && minutes % 60 === 0 ? `-${minutes / 60}h` : `-${minutes}m`;
}
