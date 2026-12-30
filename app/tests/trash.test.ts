import { beforeEach, expect, test, vi } from "vitest";

import { binned, daysLeft, tally } from "../src/lib/trash";
import type { Library, Meta, Note, Notebook, NoteRow } from "../src/lib/types";

const T0 = "2027-01-10T08:00:00Z";
const row = (id: string, notebook: string | null = null, deleted: string | null = null): NoteRow => ({
  id,
  title: id,
  profile: "perso",
  notebook,
  updated: "2027-01-01T08:00:00Z",
  conflict_of: null,
  tags: [],
  excerpt: "",
  deleted,
});
const book = (slug: string, deleted: string | null = null): Notebook => ({
  slug,
  title: slug,
  profile: "perso",
  icon: null,
  color: null,
  pinned: false,
  order: 0,
  deleted,
});

test("un carnet supprimé montre ce qui est parti avec lui", () => {
  const later = "2027-01-12T08:00:00Z";
  const notes = [row("avant", "travaux", "2027-01-05T08:00:00Z"), row("avec", "travaux", T0), row("seule", null, later)];
  const lines = binned(notes, [book("travaux", T0)]);
  expect(lines.map(({ key, notes }) => [key, ...notes.map(({ id }) => id)].join(" "))).toEqual([
    "seule seule",
    "c-travaux avec",
    "avant avant",
  ]);
});

test("le temps qui reste", () => {
  const now = Date.parse("2027-01-15T09:00:00Z");
  expect(daysLeft(T0, 30, now)).toBe(25);
  expect(daysLeft(T0, 5, now)).toBe(0);
  expect(daysLeft(T0, 0, now)).toBeNull();
  expect([tally(1, 3), tally(0, 1), tally(2, 0)]).toEqual(["1 carnet et 3 notes", "1 note", "2 carnets"]);
});

const disk = { notes: [] as NoteRow[], notebooks: [] as Notebook[], days: 30, broken: false };
const live = ({ deleted }: { deleted?: string | null }) => !deleted;
const gone = ({ deleted }: { deleted?: string | null }) => !!deleted;
const change = (ids: string[], edit: Partial<NoteRow>) => {
  disk.notes = disk.notes.map((note) => (ids.includes(note.id) ? { ...note, ...edit } : note));
};
const changeBook = (slug: string, deleted: string | null) => {
  disk.notebooks = disk.notebooks.map((known) => (known.slug === slug ? { ...known, deleted } : known));
};
async function slow() {
  await new Promise((resolve) => setTimeout(resolve, 5));
  if (disk.broken) throw new Error("disque plein");
}
vi.mock("../src/lib/api", () => ({
  api: {
    currentVault: async () => ({ root: "C:/notes" }),
    library: async (): Promise<Library> => ({
      notes: disk.notes.filter(live),
      notebooks: disk.notebooks.filter(live),
      profiles: [{ slug: "perso", title: "Perso", color: "teal" }],
      problems: [],
      trash: { notes: disk.notes.filter(gone), notebooks: disk.notebooks.filter(gone), days: disk.days },
    }),
    todos: async () => [],
    readNote: async (id: string): Promise<Note> => {
      const { excerpt: _, profile: __, ...meta } = disk.notes.find((note) => note.id === id)!;
      return { meta: { ...meta, created: meta.updated } as Meta, body: id };
    },
    saveNote: async (_: Note | null, note: Note) => ({ note, conflict: false }),
    trashNote: async (id: string) => (await slow(), change([id], { deleted: T0 })),
    restoreNotes: async (ids: string[]) => {
      await slow();
      for (const { id, notebook } of disk.notes) if (ids.includes(id) && notebook) changeBook(notebook, null);
      change(ids, { deleted: null });
    },
    trashNotebook: async (slug: string, ids: string[], keep: boolean) => {
      await slow();
      change(ids, keep ? { notebook: null } : { deleted: T0 });
      changeBook(slug, T0);
    },
    restoreNotebook: async (slug: string, ids: string[]) => {
      await slow();
      change(ids, { notebook: slug, deleted: null });
      changeBook(slug, null);
    },
    erase: async (ids: string[], slugs: string[]) => {
      await slow();
      disk.notes = disk.notes.filter((note) => !ids.includes(note.id));
      disk.notebooks = disk.notebooks.filter(({ slug }) => !slugs.includes(slug));
    },
    syncNow: async () => ({ received: false, sent: false, merged: [], conflicts: [], set_aside: [], local_only: false }),
  },
}));

const ids = (rows: NoteRow[] | null) => (rows ?? []).map(({ id }) => id).sort().join(" ");

async function opened() {
  vi.resetModules();
  const { store } = await import("../src/lib/store.svelte");
  await store.start();
  await vi.waitFor(() => expect(store.session).not.toBeNull());
  /** À l'écran, puis après relecture du disque : les deux doivent dire la même chose. */
  const both = async (check: () => void) => {
    check();
    await store.flushAll();
    await store.refresh();
    check();
  };
  return { store, both };
}

beforeEach(() => {
  localStorage.clear();
  Object.assign(disk, {
    notes: [row("a", "travaux"), row("b", "travaux"), row("c")],
    notebooks: [book("travaux")],
    days: 30,
    broken: false,
  });
});

test("supprimer, puis annuler, sans attendre le disque", async () => {
  const { store, both } = await opened();
  store.select("c");
  const done = store.remove("c");
  expect(store.selectedId).not.toBe("c");
  await both(() => {
    expect(ids(store.notes)).toBe("a b");
    expect(store.bins.map(({ key }) => key)).toEqual(["c"]);
  });
  await done;
  store.toasts.at(-1)!.action!.run();
  expect(store.selectedId).toBe("c");
  await both(() => {
    expect(ids(store.notes)).toBe("a b c");
    expect(store.bins).toHaveLength(0);
  });
  await vi.waitFor(() => expect(store.session?.id).toBe("c"));
});

test("un carnet avec ses notes, et retour", async () => {
  const { store, both } = await opened();
  store.show({ kind: "notebook", value: "travaux" });
  store.select("a");
  const done = store.removeNotebook("travaux", false);
  await both(() => {
    expect(ids(store.notes)).toBe("c");
    expect(store.notebooks).toHaveLength(0);
    expect(store.bins).toHaveLength(1);
    expect(store.bins[0]!.notes).toHaveLength(2);
    expect(store.selectedId).toBe("c");
  });
  await done;
  // Une seule de ses notes : elle ramène son carnet, l'autre attend toujours.
  void store.restoreNotes(["a"]);
  await both(() => {
    expect(store.notes!.find(({ id }) => id === "a")!.notebook).toBe("travaux");
    expect(store.notebooks.map(({ slug }) => slug)).toEqual(["travaux"]);
    expect(store.bins.map(({ key }) => key)).toEqual(["b"]);
  });
});

test("un carnet sans ses notes, et retour", async () => {
  const { store, both } = await opened();
  await store.removeNotebook("travaux", true);
  await both(() => {
    expect(ids(store.notes)).toBe("a b c");
    expect(store.notebooks).toHaveLength(0);
  });
  store.toasts.at(-1)!.action!.run();
  await both(() => {
    expect(store.notes!.filter(({ notebook }) => notebook === "travaux")).toHaveLength(2);
    expect(store.bins).toHaveLength(0);
  });
});

test("vider n'emporte que la corbeille", async () => {
  const { store, both } = await opened();
  await store.remove("a");
  void store.erase(store.bins);
  await both(() => {
    expect(store.bins).toHaveLength(0);
    expect(ids(store.notes)).toBe("b c");
  });
  expect(disk.notes).toHaveLength(2);
});

test("un échec remet la note à sa place", async () => {
  const { store } = await opened();
  disk.broken = true;
  await store.remove("c");
  expect(store.toasts.at(-1)?.text).toContain("disque plein");
  await vi.waitFor(() => expect(ids(store.notes)).toBe("a b c"));
  expect(store.bins).toHaveLength(0);
});

test("ouvrir une note supprimée propose de la restaurer", async () => {
  const { store } = await opened();
  store.select("a");
  await vi.waitFor(() => expect(store.session?.id).toBe("a"));
  // Un lien vers une note de la corbeille ne fait pas quitter la note ouverte.
  await store.remove("c");
  store.select("c");
  expect(store.selectedId).toBe("a");
  expect(store.toasts.at(-1)!.action!.label).toBe("Restaurer");
  // Un autre PC supprime celle qu'on lit.
  change(["a"], { deleted: T0 });
  await store.reload();
  await vi.waitFor(() => expect(store.selectedId).toBe("b"));
  expect(store.toasts.at(-1)!.text).toContain("« a » est dans la corbeille");
});
