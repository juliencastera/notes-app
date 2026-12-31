import { expect, test } from "vitest";

import { byDone, byDue, byNote, dayFrom, doneToday, leftLabel, leftOf, postponed, remindToken } from "../src/lib/todos";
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

test("ceux d'une note, dans l'ordre du texte", () => {
  const first = todo("un");
  const second = todo("deux", { done: true });
  const other = todo("ailleurs", { note_id: "b", done: true });
  const notes = byNote([second, other, first]);
  expect([...notes].map(([id, todos]) => [id, todos.map(({ text }) => text)])).toEqual([
    ["a", ["un", "deux"]],
    ["b", ["ailleurs"]],
  ]);
  expect(leftOf(notes.get("a")!)).toBe(1);
  expect([...notes.values()].map(leftLabel)).toEqual(["1 à faire", "Tout est fait"]);
  expect(notes.get("c")).toBeUndefined();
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

test("historique : jours récents, puis mois", () => {
  const done = (text: string, done_at: string | null) => todo(text, { done: true, done_at });
  // Un mercredi.
  const todos = [
    done("vieux", null),
    done("Noël", "2026-12-25T10:00"),
    done("jour de l'an", "2027-01-01T10:00"),
    done("lundi", "2027-01-04T10:00"),
    done("hier", "2027-01-05T10:00"),
    done("matin", "2027-01-06T08:00"),
    todo("ouvert"),
  ];
  expect(names(byDone(todos, NOW))).toEqual([
    "Aujourd'hui : matin",
    "Hier : hier",
    "Cette semaine : lundi",
    "Janvier 2027 : jour de l'an",
    "Décembre 2026 : Noël",
    "Plus anciens : vieux",
  ]);
  expect(names(byDone(todos, new Date(2027, 0, 11, 9)))[0]).toBe("Janvier 2027 : matin, hier, lundi, jour de l'an");
});

test("reporter, puis retrouver le rappel d'avant", () => {
  const now = "2027-01-06T10:00";
  expect(postponed("2027-01-02T14:00", "2027-01-06", now)).toBe("2027-01-06T14:00");
  expect(postponed("2027-01-02T08:00", "2027-01-06", now)).toBe("2027-01-06");
  expect(postponed("2027-01-02", "2027-01-07", now)).toBe("2027-01-07");
  const token = (due: string | null, remind_at: string | null) => remindToken(todo("a", { due, remind_at }));
  expect(token("2027-01-05T09:30", "2027-01-05T09:30")).toBe("-0m");
  expect(token("2027-01-05T09:30", "2027-01-05T08:45")).toBe("-45m");
  expect(token("2027-01-05T09:30", "2027-01-05T07:30")).toBe("-2h");
  expect(token("2027-01-05", "2027-01-04T09:00")).toBe("-1d");
  expect(token("2027-01-05", "2027-01-06T09:00")).toBe("2027-01-06T09:00");
  expect(token("2027-01-05", null)).toBeNull();
});
