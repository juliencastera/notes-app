import { beforeEach, expect, test, vi } from "vitest";

import type { Library, Note, NoteRow, TodoRow } from "../src/lib/types";
import { eventually } from "./eventually";

const row = (id: string, profile: string, notebook: string | null = null): NoteRow => ({
  id,
  title: id,
  profile,
  notebook,
  updated: `2027-01-0${id.length}T08:00:00Z`,
  conflict_of: null,
  pinned: false,
  checklist: false,
  tags: [`tag-${profile}`],
  excerpt: "",
});
const todo = (note_id: string): TodoRow => ({
  note_id,
  note_title: note_id,
  line: 1,
  done: false,
  text: note_id,
  priority: null,
  due: null,
  remind_at: null,
  every: null,
  done_at: null,
  tags: [],
  notebook: null,
});

const plain = { icon: null, color: null, pinned: false, order: 0 };

const library: Library = {
  notes: [row("pain", "perso", "idees"), row("lait", "perso"), row("devis", "pro"), row("audit!", "stage")],
  notebooks: [
    { slug: "idees", title: "Idées", profile: "perso", ...plain },
    { slug: "idees-2", title: "Idées", profile: "pro", ...plain },
  ],
  profiles: [
    { slug: "perso", title: "Perso", color: "teal" },
    { slug: "pro", title: "Pro", color: "violet" },
  ],
  problems: [],
  trash: { notes: [], notebooks: [], days: 30 },
  colors: {}, keymap: {},
};

const saved: Note[] = [];
vi.mock("../src/lib/api", () => ({
  api: {
    currentVault: async () => ({ root: "C:/notes" }),
    library: async () => library,
    todos: async () => library.notes.map((note) => todo(note.id)),
    readNote: async (id: string): Promise<Note> => {
      const { profile, ...meta } = library.notes.find((note) => note.id === id)!;
      return { meta: { ...meta, profile: profile === "perso" ? null : profile, created: meta.updated }, body: id };
    },
    saveNote: async (_: Note | null, note: Note) => (saved.push(note), { note, conflict: false }),
    syncNow: async () => ({ received: false, sent: false, merged: [], conflicts: [], set_aside: [], local_only: false }),
  },
}));

const ids = (rows: { id: string }[] | null) => rows?.map(({ id }) => id).sort();

async function opened() {
  vi.resetModules();
  const { store } = await import("../src/lib/store.svelte");
  await store.start();
  await eventually(() => expect(store.session).not.toBeNull());
  return store;
}

beforeEach(() => {
  localStorage.clear();
  saved.length = 0;
});

test("un profil ne montre rien des autres", async () => {
  const store = await opened();
  expect(ids(store.notes)).toEqual(["lait", "pain"]);
  store.switchTo("pro");
  expect(ids(store.notes)).toEqual(["devis"]);
  expect(store.todos?.map(({ text }) => text)).toEqual(["devis"]);
  expect(store.tags).toEqual([["tag-pro", 1]]);
  expect(store.notebooks.map(({ slug }) => slug)).toEqual(["idees-2"]);
  // Un profil sans fiche reste accessible : aucune note ne disparaît.
  expect(store.profiles.map(({ slug }) => slug)).toEqual(["perso", "pro", "stage"]);
});

test("chaque profil retrouve sa note, et l'app son profil", async () => {
  const store = await opened();
  store.select("lait");
  store.switchTo("pro");
  store.switchTo("perso");
  expect(store.selectedId).toBe("lait");
  // Un lien vers une autre partie du coffre y mène.
  store.select("devis");
  expect(store.profile.title).toBe("Pro");
  expect((await opened()).profile.title).toBe("Pro");
});

test("ranger une note ailleurs, puis annuler", async () => {
  const store = await opened();
  await store.moveTo("pain", "pro");
  expect(ids(store.notes)).toEqual(["lait"]);
  expect(store.selectedId).toBe("lait");
  await store.flushAll();
  // Le carnet de même nom l'accueille.
  expect(saved.at(-1)?.meta).toMatchObject({ profile: "pro", notebook: "idees-2" });
  store.toasts.at(-1)?.action?.run();
  expect(store.selectedId).toBe("pain");
  await store.flushAll();
  expect(saved.at(-1)?.meta).toMatchObject({ profile: null, notebook: "idees" });
});
