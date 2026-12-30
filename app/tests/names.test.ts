import { expect, test } from "vitest";

import { nameOf, restOf } from "../src/lib/names";

const LONG = "Appeler le plombier demain matin pour la fuite sous l'évier, puis passer chez Paul";

test("sans titre, une note porte le début de son texte", () => {
  expect(nameOf({ title: "Courses", excerpt: "pain" })).toBe("Courses");
  expect(nameOf({ title: "Sans titre", excerpt: "" })).toBe("Sans titre");
  expect(nameOf({ title: "Sans titre", excerpt: "pain" })).toBe("pain");
  const note = { title: "Sans titre", excerpt: LONG };
  expect(nameOf(note)).toBe("Appeler le plombier demain matin pour la fuite…");
  expect(`${nameOf(note).slice(0, -1)} ${restOf(note)}`).toBe(LONG);
  expect(restOf({ title: "Courses", excerpt: "pain" })).toBe("pain");
  expect(nameOf({ title: "Sans titre", excerpt: "x".repeat(100) })).toHaveLength(49);
});
