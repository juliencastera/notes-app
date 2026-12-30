/** Range les todos par échéance, et ceux qui sont terminés par date de fin. */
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
