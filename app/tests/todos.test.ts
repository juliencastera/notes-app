import { expect, test } from "vitest";

import { byDue, dayFrom, doneToday } from "../src/lib/todos";
import type { TodoRow } from "../src/lib/types";

const NOW = new Date(2027, 0, 6, 10, 0);

let line = 0;
const todo = (text: string, change: Partial<TodoRow> = {}): TodoRow => ({
  note_id: "a",
  note_title: "Note",
  line: ++line,
  done: change.done_at !== undefined,
  text,
  priority: null,
  due: null,
  remind_at: null,
  every: null,
  done_at: null,
  tags: [],
  notebook: null,
  ...change,
});
const names = (groups: { name: string; todos: TodoRow[] }[]) =>
  groups.map(({ name, todos }) => `${name} : ${todos.map(({ text }) => text).join(", ")}`);

test("par échéance", () => {
  const due = (text: string, date: string) => todo(text, { due: date });
  const todos = [todo("libre"), due("demain", "2027-01-07"), due("hier", "2027-01-05T09:00"), due("soir", "2027-01-06T20:00")];
  expect(names(byDue([...todos, due("loin", "2027-01-14")], NOW))).toEqual([
    "En retard : hier",
    "Aujourd'hui : soir",
    "Dans les 7 jours : demain",
    "Plus tard : loin",
    "Sans échéance : libre",
  ]);
  expect(dayFrom(-6, NOW)).toBe("2026-12-31");
});

test("terminés aujourd'hui, le dernier d'abord", () => {
  const todos = [
    todo("tôt", { done_at: "2027-01-06T08:00" }),
    todo("tard", { done_at: "2027-01-06T09:30" }),
    todo("hier", { done_at: "2027-01-05T23:59" }),
    todo("sans date", { done: true, done_at: null }),
    todo("ouvert"),
  ];
  expect(doneToday(todos, NOW).map(({ text }) => text)).toEqual(["tard", "tôt"]);
});
