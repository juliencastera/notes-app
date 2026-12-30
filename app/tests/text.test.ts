import { expect, test } from "vitest";

import { hrefTo, newId, noteIdOf } from "../src/lib/links";
import { findTokens, formatDue, localMinute, readTokens, replaceTokens, tokenLabel } from "../src/lib/tokens";

test("identifiants triables, au format du cœur, et liens réversibles", () => {
  const id = newId(Date.UTC(2026, 11, 30));
  expect(id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
  expect(newId(Date.UTC(2027, 0, 1)) > id).toBe(true);
  expect(hrefTo(id)).toBe(`../2026/${id}.md`);
  expect(noteIdOf(hrefTo(id))).toBe(id);
  expect(noteIdOf("https://example.com/a.md")).toBeNull();
});

test("remplacer l'échéance garde le texte et les tags", () => {
  const line = "Appeler p:1 due:2027-01-05 #maison remind:-1h vite";
  expect(readTokens(line)).toEqual({ due: "2027-01-05", remind: "-1h", priority: "1", every: null });
  const next = replaceTokens(line, { due: "2027-02-01T09:00", remind: "-0m", priority: null, every: null });
  expect(next).toBe("Appeler #maison vite due:2027-02-01T09:00 remind:-0m");
  expect(replaceTokens(next, { due: null, remind: null, priority: null, every: null })).toBe("Appeler #maison vite");
});

test("un jeton mal formé n'est pas reconnu, comme dans le cœur", () => {
  expect(findTokens("due:demain p:9 xdue:2027-01-05 remind:-1x")).toEqual([]);
});

test("libellés", () => {
  const today = new Date(2027, 0, 4, 15);
  expect(formatDue("2027-01-05T09:30", today)).toBe("demain 09:30");
  expect(formatDue("2027-01-04", today)).toBe("aujourd'hui");
  expect(formatDue("2028-03-01", today)).toBe("1 mars 2028");
  // À quelques jours près, le jour de la semaine sert plus que l'année.
  expect(formatDue("2027-01-02", new Date(2026, 11, 30))).toBe("sam. 2 janv.");
  expect(tokenLabel({ kind: "remind", value: "-1h" })).toBe("rappel 1 h avant");
  expect(localMinute(today)).toBe("2027-01-04T15:00");
});
