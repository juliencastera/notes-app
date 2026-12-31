import { expect, test } from "vitest";

import { readPairing, short, writePairing } from "../src/lib/pairing";

const full = { remote: "https://github.com/compte/notes.git", server: { url: "https://notes.exemple.fr", token: "é~>?-_/+=".repeat(9) } };
const pack = (value: unknown) => `notes1:${btoa(JSON.stringify(value))}`;

test("le code se relit à l'identique, même coupé en lignes", () => {
  expect(readPairing(writePairing(full))).toEqual(full);
  expect(readPairing(writePairing({ ...full, server: null }))).toEqual({ ...full, server: null });
  expect(readPairing(`  ${writePairing(full).replace(/(.{20})/g, "$1\r\n ")}\n`)).toEqual(full);
  // Rien à échapper dans une ligne de texte.
  expect(writePairing(full)).toMatch(/^notes1:[\w-]+$/);
});

test("un code abîmé, ou qui n'en est pas un, est refusé", () => {
  const code = writePairing(full);
  for (const broken of ["", "bonjour", full.remote, code.slice(0, -5), code.slice(3), "notes1:", "notes1:%%%"]) expect(readPairing(broken)).toBeNull();
  for (const odd of [[], {}, null, [1], [""], ["a", "b"], ["a", "b", ""], ["a", "b", "c", "d"], ["ext::sh -c x"]]) expect(readPairing(pack(odd))).toBeNull();
});

test("une adresse se montre sans ce qui n'aide pas à la reconnaître", () => {
  expect(short("https://github.com/compte/notes.git")).toBe("github.com/compte/notes");
  expect(short("https://notes.exemple.fr/")).toBe("notes.exemple.fr");
});
