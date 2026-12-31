import { expect, test } from "vitest";

import { spanName } from "../src/lib/dates";
import { HEAD, listing, ROW, windowOf } from "../src/lib/listing";
import type { NoteRow } from "../src/lib/types";

// Un mercredi.
const now = new Date(2027, 0, 13, 10);
const at = (year: number, month: number, day: number, hour = 12) => new Date(year, month - 1, day, hour).toISOString();
const note = (id: string, updated: string, pinned = false) => ({ id, updated, pinned }) as NoteRow;

test("les repères s'élargissent en remontant le temps", () => {
  const spans = [at(2027, 1, 13, 23), at(2027, 1, 13, 0), at(2027, 1, 12), at(2027, 1, 11, 0), at(2027, 1, 10, 23), at(2026, 12, 31), at(2025, 8, 2)];
  expect(spans.map((iso) => spanName(iso, now))).toEqual([
    "Aujourd'hui",
    "Aujourd'hui",
    "Hier",
    "Cette semaine",
    "Janvier",
    "Décembre 2026",
    "Août 2025",
  ]);
  // Un lundi, hier est dans la semaine d'avant : « Cette semaine » n'a rien à montrer.
  expect(spanName(at(2027, 1, 9), new Date(2027, 0, 11, 9))).toBe("Janvier");
});

const notes = [note("p", at(2025, 8, 2), true), note("a", at(2027, 1, 13, 9)), note("b", at(2027, 1, 13, 8)), note("c", at(2026, 12, 31))];

test("les épinglées restent en tête sans repère, une recherche n'en a pas", () => {
  const { lines, tops, height } = listing(notes, true, now);
  expect(lines.map((line) => ("head" in line ? line.head : line.note.id))).toEqual(["p", "Aujourd'hui", "a", "b", "Décembre 2026", "c"]);
  expect(tops).toEqual([0, ROW, 2 * ROW + HEAD, 3 * ROW + HEAD]);
  expect(height).toBe(4 * ROW + 2 * HEAD);
  expect(listing(notes, false, now).lines).toHaveLength(4);
});

test("seules les lignes proches de l'écran sont dessinées, sans trou", () => {
  const many = Array.from({ length: 5000 }, (_, i) => note(`n${i}`, new Date(now.getTime() - i * 3_600_000).toISOString()));
  const whole = listing(many, true, now);
  for (const top of [0, 1, 40_000, 123_456, whole.height - 800]) {
    const shown = windowOf(whole, top, 800);
    expect(shown.length).toBeLessThan(40);
    expect(shown[0]!.top).toBeLessThanOrEqual(top);
    const last = shown.at(-1)!;
    expect(last.top + ("head" in last ? HEAD : ROW)).toBeGreaterThanOrEqual(Math.min(top + 800, whole.height));
    shown.slice(1).forEach((line, i) => expect(line.top - shown[i]!.top).toBe("head" in shown[i]! ? HEAD : ROW));
  }
});
