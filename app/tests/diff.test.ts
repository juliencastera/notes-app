import { expect, test } from "vitest";

import { assemble, carry, compare, compareWords } from "../src/lib/diff";

const theirs = "\n# Titre\n\nrendez-vous mardi\n\nmilieu\n\n- [ ] pain\n";
const ours = "\n# Titre\n\nrendez-vous jeudi\n\nmilieu\n\n- [ ] pain\n- [ ] lait\n";

test("isole les passages différents", () => {
  expect(compare(theirs, ours)).toEqual([
    { same: "\n# Titre\n\n" },
    { theirs: "rendez-vous mardi\n", ours: "rendez-vous jeudi\n" },
    { same: "\nmilieu\n\n- [ ] pain\n" },
    { theirs: "", ours: "- [ ] lait\n" },
  ]);
  expect(compare(ours, ours)).toEqual([{ same: ours }]);
  expect(compare("", "")).toEqual([]);
});

test("tout garder d'un côté redonne ce côté, octet pour octet", () => {
  for (const [a, b] of [
    [theirs, ours],
    ["a", "b"],
    ["", ours],
    ["a\nb\nc", "c\nb\na"],
  ] as const) {
    const pieces = compare(a, b);
    const count = pieces.length;
    expect(assemble(pieces, Array(count).fill("theirs"))).toBe(a);
    expect(assemble(pieces, Array(count).fill("ours"))).toBe(b);
  }
});

test("garder les deux ne colle jamais deux lignes", () => {
  expect(assemble(compare("fin a", "fin b"), ["both"])).toBe("fin a\nfin b");
  expect(assemble(compare(theirs, ours), ["both", "ours"])).toContain("mardi\nrendez-vous jeudi\n");
});

test("montre les mots changés, accents compris", () => {
  expect(compareWords("été à midi", "été à minuit")).toEqual([{ same: "été à " }, { theirs: "midi", ours: "minuit" }]);
});

test("reste rapide sur deux longues notes sans rien de commun", () => {
  const long = (word: string) => Array.from({ length: 5000 }, (_, i) => `${word} ${i}\n`).join("");
  const start = performance.now();
  expect(compare(long("a"), long("b"))).toHaveLength(1);
  expect(performance.now() - start).toBeLessThan(500);
});

test("le curseur suit son texte", () => {
  const before = "un\ndeux\ntrois";
  expect(carry(4, before, "un\ndeux\ntrois\nquatre")).toBe(4);
  expect(carry(9, before, "zéro\nun\ndeux\ntrois")).toBe(14);
  expect(carry(5, before, "un\ntrois")).toBeLessThanOrEqual(8);
  expect(carry(3, before, before)).toBe(3);
});
