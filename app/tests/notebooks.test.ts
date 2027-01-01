import { beforeEach, expect, test, vi } from "vitest";

import { emojiIn, LOST, peersOf, ranksFor, sortNotebooks } from "../src/lib/notebooks";
import type { Library, Notebook, NotebookEdit } from "../src/lib/types";
import { eventually } from "./eventually";

const book = (slug: string, order = 0, pinned = false): Notebook => ({
  slug,
  title: slug,
  profile: "perso",
  icon: null,
  color: null,
  pinned,
  order,
});
const slugs = (notebooks: Notebook[]) => notebooks.map(({ slug }) => slug).join(" ");

/** Applique les rangs rendus, comme le fait l'application. */
function moved(notebooks: Notebook[], slug: string, to: number) {
  const edits = new Map(ranksFor(peersOf(sortNotebooks(notebooks), slug), slug, to));
  const after = sortNotebooks(notebooks.map((notebook) => ({ ...notebook, ...edits.get(notebook.slug) })));
  return { written: edits.size, order: slugs(after), after };
}

test("épinglés d'abord, puis les rangs, puis l'alphabet ; un carnet sans fiche reste en bas", () => {
  const all = [book("z", LOST), book("y", LOST), book("b"), book("a"), book("d", 5), book("c", 9, true)];
  expect(slugs(sortNotebooks(all))).toBe("c a b d y z");
  expect(slugs(peersOf(sortNotebooks(all), "b"))).toBe("a b d");
});

test("chaque place est atteinte, depuis chaque place", () => {
  for (const orders of [[0, 0, 0, 0], [1000, 2000, 3000, 4000], [1, 2, 3, 4], [-5, 0, 0, 7]]) {
    const all = ["a", "b", "c", "d"].map((slug, index) => book(slug, orders[index]));
    for (const slug of ["a", "b", "c", "d"]) {
      for (const to of [0, 1, 2, 3]) {
        const rest = ["a", "b", "c", "d"].filter((other) => other !== slug);
        expect(moved(all, slug, to).order).toBe(rest.toSpliced(to, 0, slug).join(" "));
      }
    }
  }
});

test("un déplacement n'écrit qu'une fiche quand il y a la place", () => {
  const first = moved([book("a"), book("b"), book("c")], "c", 1);
  expect(first).toMatchObject({ order: "a c b", written: 3 });
  const second = moved(first.after, "b", 0);
  expect(second).toMatchObject({ order: "b a c", written: 1 });
  expect(moved(second.after, "c", 1)).toMatchObject({ order: "b c a", written: 1 });
  expect(moved(second.after, "c", 2).written).toBe(0);
  expect(moved(second.after, "c", 3).written).toBe(0);
});

test("reconnaît un emoji entier, et rien d'autre", () => {
  expect(emojiIn("🏠")).toBe("🏠");
  expect(emojiIn("🏠💼")).toBe("💼");
  for (const emoji of ["👩‍🚀", "👍🏽", "❤️", "🇫🇷", "1️⃣", "✈️"]) expect(emojiIn(`x${emoji}`)).toBe(emoji);
  for (const text of ["", "chart-line", "12", "#", "é"]) expect(emojiIn(text)).toBeNull();
});

const disk = { notebooks: [] as Notebook[], calls: [] as [string, NotebookEdit][][], broken: false };
vi.mock("../src/lib/api", () => ({
  api: {
    currentVault: async () => ({ root: "C:/notes" }),
    library: async (): Promise<Library> => ({ notes: [], notebooks: disk.notebooks, profiles: [{ slug: "perso", title: "Perso", color: "teal" }], problems: [], trash: { notes: [], notebooks: [], days: 30 }, colors: {}, keymap: {} }),
    todos: async () => [],
    ensureNotebook: async (_: string, title: string) => title,
    renameNotebook: async (slug: string, title: string) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      disk.notebooks = disk.notebooks.map((known) => (known.slug === slug ? { ...known, title } : known));
    },
    editNotebooks: async (edits: [string, NotebookEdit][]) => {
      await new Promise((resolve) => setTimeout(resolve, disk.calls.length ? 0 : 20));
      if (disk.broken) throw new Error("disque plein");
      disk.calls.push(edits);
      for (const [slug, edit] of edits)
        disk.notebooks = disk.notebooks.map((known) => (known.slug === slug ? { ...known, ...edit } : known));
    },
    syncNow: async () => ({ received: false, sent: false, merged: [], conflicts: [], set_aside: [], local_only: false }),
  },
}));

async function opened() {
  vi.resetModules();
  const { store } = await import("../src/lib/store.svelte");
  await store.start();
  await eventually(() => expect(store.notebooks).toHaveLength(3));
  return store;
}

beforeEach(() => {
  localStorage.clear();
  Object.assign(disk, { notebooks: [book("a", 1000), book("b", 2000), book("c", 3000)], calls: [], broken: false });
});

test("visible tout de suite, enregistré dans l'ordre, et une relecture n'annule rien", async () => {
  const store = await opened();
  store.editNotebooks([["a", { icon: "house" }]]);
  store.editNotebooks([["a", { icon: "🏠" }]]);
  expect(store.moveNotebook("c", 0)).toBe(true);
  expect(slugs(store.notebooks)).toBe("c a b");
  const reading = store.refresh();
  store.editNotebooks([["b", { pinned: true }]]);
  await reading;
  expect(slugs(store.notebooks)).toBe("b c a");
  await store.flushAll();
  expect(disk.calls.map(([edit]) => edit![0]).join(" ")).toBe("a a c b");
  await store.refresh();
  expect(slugs(store.notebooks)).toBe("b c a");
  expect(store.notebooks[2]!.icon).toBe("🏠");
});

test("renommé pendant une relecture, un carnet garde son nouveau nom", async () => {
  const store = await opened();
  const reading = store.refresh();
  const renaming = store.renameNotebook("a", "Atelier");
  await reading;
  expect(store.notebooks[0]!.title).toBe("Atelier");
  await renaming;
  expect(store.notebooks[0]!.title).toBe("Atelier");
});

test("un nouveau carnet arrive en bas", async () => {
  const store = await opened();
  await store.createNotebook("Aa");
  expect(slugs(store.notebooks)).toBe("a b c Aa");
});

test("un échec se dit, et l'affichage revient à ce qui est enregistré", async () => {
  const store = await opened();
  disk.broken = true;
  store.moveNotebook("c", 0);
  await store.flushAll();
  expect(store.toasts.at(-1)?.text).toContain("disque plein");
  await eventually(() => expect(slugs(store.notebooks)).toBe("a b c"));
});
