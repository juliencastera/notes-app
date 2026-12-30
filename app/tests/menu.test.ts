import { expect, test } from "vitest";

import { headsFor } from "../src/lib/menu.svelte";

const side = { left: 200, right: 400, top: 100, bottom: 300 };
const exit = { x: 100, y: 115 };

test("une diagonale vers le sous-menu traverse les autres éléments", () => {
  expect(headsFor(exit, exit, { x: 104, y: 124 }, side)).toBe(true);
  expect(headsFor(exit, { x: 140, y: 150 }, { x: 150, y: 170 }, side)).toBe(true);
});

test("descendre dans le menu, ou reculer, n'y va pas", () => {
  expect(headsFor(exit, exit, { x: 100, y: 145 }, side)).toBe(false);
  expect(headsFor(exit, { x: 150, y: 150 }, { x: 140, y: 160 }, side)).toBe(false);
});

test("un sous-menu ouvert à gauche", () => {
  const left = { left: 0, right: 80, top: 100, bottom: 300 };
  expect(headsFor({ x: 180, y: 115 }, { x: 140, y: 140 }, { x: 130, y: 150 }, left)).toBe(true);
  expect(headsFor({ x: 180, y: 115 }, { x: 130, y: 150 }, { x: 140, y: 150 }, left)).toBe(false);
});
