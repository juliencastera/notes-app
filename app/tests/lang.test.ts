import { beforeAll, describe, expect, test, vi } from "vitest";

const files = import.meta.glob<string>("../src/**/*.{ts,svelte}", { query: "?raw", import: "default", eager: true });

/** Le code sans ses commentaires, son style, ni ce que `t(…)` traduit. */
function untranslated(source: string): string {
  let rest = source
    .replace(/<style>[\s\S]*<\/style>/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/ .*$/gm, "$1");
  for (let start = rest.search(/\bt\(/); start >= 0; start = rest.search(/\bt\(/)) {
    let depth = 0;
    let end = start + 1;
    do {
      if (rest[end] === "(") depth++;
      if (rest[end] === ")") depth--;
      end++;
    } while (depth && end < rest.length);
    rest = rest.slice(0, start) + rest.slice(end);
  }
  return rest;
}

/** Du français sans accent, dans une chaîne ou entre deux balises. */
const PLAIN = /["'`>}][^"'`<>{}]*\b(les?|la|une|des|du|dans|pour|sans|avec|sur|cette?|notes? choisies?|choisies?|Mode \w+)\b[^"'`<>{}]*["'`<{]/;

test("aucun texte français n'échappe à la traduction", () => {
  // Les deux premiers lisent le français tapé, l'autre nomme les langues.
  const known = ["../src/lib/spoken.ts", "../src/lib/secrets.ts", "../src/lib/lang.ts"];
  const found = Object.entries(files)
    .filter(([file]) => !known.includes(file))
    .flatMap(([file, source]) =>
      untranslated(source)
        .split("\n")
        .filter((line) => (/[À-ÖØ-öø-ÿ«»œ]/.test(line) || PLAIN.test(line)) && !line.startsWith("const INBOXES ="))
        .map((line) => `${file} : ${line.trim()}`),
    );
  expect(Object.keys(files).length).toBeGreaterThan(80);
  expect(found).toEqual([]);
});

describe("en anglais", () => {
  beforeAll(() => {
    vi.resetModules();
    document.documentElement.lang = "en";
    return () => {
      document.documentElement.lang = "";
      vi.resetModules();
    };
  });

  /** Mercredi 6 janvier 2027, 10 h 20. */
  const NOW = new Date(2027, 0, 6, 10, 20);

  test.each([
    ["Call Paul tomorrow 9am", "Call Paul | 2027-01-07T09:00"],
    ["Call Paul tomorrow", "Call Paul | 2027-01-07"],
    ["Tomorrow at 9:30, call Paul", "call Paul | 2027-01-07T09:30"],
    ["Dinner at 8 p.m. tomorrow", "Dinner | 2027-01-07T20:00"],
    ["Laundry the day after tomorrow in the morning", "Laundry | 2027-01-08T09:00"],
    ["Bread tonight", "Bread | 2027-01-06T18:00"],
    ["Parcel this afternoon", "Parcel | 2027-01-06T14:00"],
    ["Report by Friday", "Report | 2027-01-08"],
    ["Review next Monday at noon", "Review | 2027-01-11T12:00"],
    ["Ping Lea in 15 min", "Ping Lea | 2027-01-06T10:35"],
    ["Ping Lea in 2 hours", "Ping Lea | 2027-01-06T12:20"],
    ["Ping Lea in a week", "Ping Lea | 2027-01-13"],
    ["Ping Lea in three days at 8am", "Ping Lea | 2027-01-09T08:00"],
    ["Rent in a month", "Rent | 2027-02-06"],
    ["Taxes on February 1st", "Taxes | 2027-02-01"],
    ["Party 5 January", "Party | 2028-01-05"],
    ["Party the 14th of July, 2029 8pm", "Party | 2029-07-14T20:00"],
    ["Tidy up this weekend", "Tidy up | 2027-01-09"],
    ["Tidy up next week", "Tidy up | 2027-01-11"],
    ["Leave at 6pm", "Leave | 2027-01-06T18:00"],
    ["Leave at 12am", "Leave | 2027-01-07T00:00"],
  ])("%s", async (text, expected) => {
    const { readSpoken, withoutSpoken } = await import("../src/lib/spoken");
    const found = readSpoken(text, "", NOW);
    expect(found && `${withoutSpoken(text, found)} | ${found.due}`).toBe(expected);
  });

  test.each([
    "Read Monday's report",
    "Send the minutes of Monday",
    "Water the plants every Tuesday",
    "Meeting from 9am to 10am",
    "Meeting at 3",
    "Pay on February 30",
    "Leave tomorrow 13pm",
    "Tomorrow 9am",
    "Appeler Paul demain 9h",
  ])("rien dans « %s »", async (text) => {
    const { readSpoken } = await import("../src/lib/spoken");
    expect(readSpoken(text, "", NOW)).toBeNull();
  });

  test("dates, jetons, noms et touches", async () => {
    const { dayName, shortDate, spanName } = await import("../src/lib/dates");
    const { formatDue, tokenLabel } = await import("../src/lib/tokens");
    const { nameOf } = await import("../src/lib/names");
    const { written } = await import("../src/lib/shortcuts");
    const { tally } = await import("../src/lib/trash");
    expect(dayName("2027-01-05T10:00", NOW)).toBe("Yesterday");
    expect(spanName("2026-11-05T10:00", NOW)).toBe("November 2026");
    expect(shortDate("2027-01-06T15:05", NOW)).toBe("15:05");
    expect(formatDue("2027-01-07T09:00", NOW)).toBe("tomorrow 09:00");
    expect(tokenLabel({ kind: "remind", value: "-2h" })).toBe("reminder 2 h before");
    expect(nameOf({ title: "Sans titre", excerpt: "" })).toBe("Untitled");
    expect(written("Mod+Shift+Enter")).toBe("Ctrl+Shift+Enter");
    expect(tally(1, 3)).toBe("1 notebook and 3 notes");
  });
});
