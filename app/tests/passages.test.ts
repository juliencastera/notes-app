import { expect, test } from "vitest";

import { bestOf, flat, matcher, pieces } from "../src/lib/passages";

const found = (query: string, text: string, words = true) =>
  matcher({ query, words })(text).map(({ from, to }) => text.slice(from, to));

test("accents, majuscules et caractères spéciaux", () => {
  expect(found("ete", "Été, l'été, cétera")).toEqual(["Été", "été"]);
  expect(found("c++ (x)", "du C++ et (X)")).toEqual(["C++", "(X)"]);
  expect(found("rendez-vous 1/2 [a]", "Rendez-vous 1/2 [A]")).toEqual(["Rendez-vous", "1/2", "[A]"]);
  expect(found("  ", "rien")).toEqual([]);
  for (const text of ["İstanbul ŒUVRE ﬁn", "👩‍💻 Noël"]) expect(flat(text)).toHaveLength(text.length);
});

test("par mots, dès leur début ; ou telle quelle", () => {
  expect(found("app pel", "appeler un rappel, pelle")).toEqual(["app", "pel"]);
  expect(found("pel", "appeler un rappel", false)).toEqual(["pel", "pel"]);
  expect(found("devis plombier", "Le devis  plombier, un devis", false)).toEqual(["devis  plombier"]);
});

test("le texte découpé se recolle", () => {
  const text = "Devis du plombier";
  const cut = pieces(text, matcher({ query: "plomb dev", words: true }));
  expect(cut.map(({ text }) => text).join("")).toBe(text);
  expect(cut.filter(({ hit }) => hit).map(({ text }) => text)).toEqual(["Dev", "plomb"]);
});

test("le passage qui réunit le plus de mots", () => {
  const text = `devis ${"x ".repeat(300)}plombier et devis`;
  const ranges = matcher({ query: "devis plombier", words: true })(text);
  expect(bestOf(ranges, ({ from, to }) => text.slice(from, to))).toBe(1);
});
