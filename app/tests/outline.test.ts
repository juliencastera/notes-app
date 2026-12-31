import { expect, test } from "vitest";

import { outline } from "../src/lib/outline";

const lineOf = (body: string, line: number) => body.split("\n")[line - 1];

test("le sommaire donne les titres, leur niveau et leur ligne", () => {
  const body = "\n# Un\n\ntexte\n\n## **Deux** et [lien](https://exemple.fr) `code`\n- a\n- b\n\nTrois\n---\n\n### Quatre <b>gras</b> ###\n";
  const found = outline(body);
  expect(found.map(({ depth, text }) => [depth, text])).toEqual([
    [1, "Un"],
    [2, "Deux et lien code"],
    [2, "Trois"],
    [3, "Quatre gras"],
  ]);
  expect(found.map(({ line }) => lineOf(body, line))).toEqual(["# Un", "## **Deux** et [lien](https://exemple.fr) `code`", "Trois", "### Quatre <b>gras</b> ###"]);
});

test("un croisillon qui n'est pas un titre ne compte pas", () => {
  expect(outline("# Un\n\n```sh\n# a\n# b\n# c\n```\n\n#tag\n\n## Deux\n")).toEqual([]);
  expect(outline("# Un\n\n## Deux\n\n###\n\n---\n")).toEqual([]);
});
