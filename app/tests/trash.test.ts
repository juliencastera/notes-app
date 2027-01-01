import { beforeEach, expect, test, vi } from "vitest";

import { binned, daysLeft, nextOf, tally } from "../src/lib/trash";
import type { Library, Meta, Note, Notebook, NoteRow, TodoRow } from "../src/lib/types";
import { eventually } from "./eventually";

const T0 = "2027-01-10T08:00:00Z";
const row = (id: string, notebook: string | null = null, deleted: string | null = null): NoteRow => ({
  id,
  title: id,
  profile: "perso",
  notebook,
  updated: "2027-01-01T08:00:00Z",
  conflict_of: null,
  pinned: false,
  checklist: false,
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

test("les notes d'un carnet déjà revenu restent ensemble", () => {
  const notes = [row("a", "travaux", T0), row("b", "travaux", T0), row("seule", "travaux", "2027-01-11T08:00:00Z")];
  const lines = binned(notes, [], [book("travaux")]);
  expect(lines.map(({ notebook, whole, notes }) => [notebook?.slug, whole, notes.length])).toEqual([
    [undefined, false, 1],
    ["travaux", false, 2],
  ]);
});

test("la note lue disparaît : la suivante, sinon la précédente", () => {
  expect(nextOf(["a", "b", "c"], ["a", "c"], "b")).toBe("c");
  expect(nextOf(["a", "b", "c"], ["a"], "b")).toBe("a");
  expect(nextOf(["a"], [], "a")).toBeNull();
  expect(nextOf([], ["a"], "x")).toBeNull();
});

test("le temps qui reste", () => {
  const now = Date.parse("2027-01-15T09:00:00Z");
  expect(daysLeft(T0, 30, now)).toBe(25);
  expect(daysLeft(T0, 5, now)).toBe(0);
  expect(daysLeft(T0, 0, now)).toBeNull();
  expect([tally(1, 3), tally(0, 1), tally(2, 0)]).toEqual(["1 carnet et 3 notes", "1 note", "2 carnets"]);
});

const disk = { notes: [] as NoteRow[], notebooks: [] as Notebook[], todos: [] as TodoRow[], days: 30, broken: false };
const saved: string[] = [];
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
      colors: {}, keymap: {},
    }),
    todos: async () => disk.todos,
    readNote: async (id: string): Promise<Note> => {
      const { excerpt: _, profile: __, ...meta } = disk.notes.find((note) => note.id === id)!;
      return { meta: { ...meta, created: meta.updated } as Meta, body: id };
    },
    saveNote: async (_: Note | null, note: Note) => {
      const { id, title, notebook = null, tags = [], pinned = false, checklist = false } = note.meta;
      saved.push(id);
      change([id], { title, notebook, tags, pinned, checklist });
      return { note, conflict: false };
    },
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
  await eventually(() => expect(store.session).not.toBeNull());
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
  saved.length = 0;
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
  await eventually(() => expect(store.session?.id).toBe("c"));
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

test("rendre une note d'un carnet de trois, puis les deux autres d'un coup", async () => {
  disk.notes = [row("a", "travaux"), row("b", "travaux"), row("d", "travaux"), row("c")];
  const { store, both } = await opened();
  await store.removeNotebook("travaux", false);
  await store.restoreNotes(["a"]);
  await both(() => {
    expect(store.bins).toHaveLength(1);
    expect(store.bins[0]!).toMatchObject({ whole: false, notebook: { slug: "travaux" } });
    expect(store.bins[0]!.notes).toHaveLength(2);
  });
  await store.restoreNotebook("travaux", store.bins[0]!.notes.map(({ id }) => id));
  await both(() => expect([ids(store.notes), store.bins.length]).toEqual(["a b c d", 0]));
  // Effacer ce groupe ne touche pas au carnet, qui sert encore.
  await store.remove("b");
  await store.erase(store.bins);
  expect(disk.notebooks).toHaveLength(1);
});

test("lire une note de la corbeille, et passer à la suivante", async () => {
  const { store, both } = await opened();
  for (const id of ["c", "b", "a"]) await store.remove(id);
  await store.refresh();
  const order = store.bins.flatMap(({ notes }) => notes.map(({ id }) => id));
  await store.peek(order[0]!);
  expect([store.view, store.previewing, store.selectedId]).toEqual(["trash", order[0], null]);
  expect((await store.readBinned(order[0]!)).body).toBe(order[0]);
  // Restaurée : on reste dans la corbeille, sur la suivante.
  const done = store.restoreNotes([order[0]!]);
  expect(store.previewing).toBe(order[1]);
  await done;
  expect(store.toasts.at(-1)).toMatchObject({ action: { label: "Ouvrir" } });
  await both(() => expect([store.view, store.previewing]).toEqual(["trash", order[1]]));
  // Effacée par un autre PC pendant la lecture.
  disk.notes = disk.notes.filter(({ id }) => id !== order[1]);
  await store.refresh();
  expect(store.previewing).toBe(order[2]);
  expect(store.toasts.at(-1)!.text).toContain("n'est plus dans la corbeille");
  await store.erase(store.bins);
  expect(store.previewing).toBeNull();
});

test("une note jamais écrite ne laisse pas de trace", async () => {
  const { store, both } = await opened();
  const id = store.create();
  await both(() => expect([store.selectedId, ids(store.notes)]).toEqual([id, ["a", "b", "c", id].sort().join(" ")]));
  expect(saved).toHaveLength(0);
  const other = store.create();
  await both(() => expect(store.notes!.map((note) => note.id)).not.toContain(id));
  // Supprimée avant d'être écrite : rien à mettre à la corbeille.
  await store.remove(other);
  await both(() => expect([ids(store.notes), store.bins.length]).toEqual(["a b c", 0]));
  const kept = store.create();
  store.session!.editMeta({ title: "J" });
  store.select("a");
  await eventually(() => expect(saved).toEqual([kept]));
});

test("revenir aux notes d'avant, sans celles qui ont disparu", async () => {
  const { store } = await opened();
  const visit = (id: string) => {
    vi.spyOn(Date, "now").mockReturnValue((clock += 1000));
    store.select(id);
  };
  let clock = Date.now() + 10_000;
  for (const id of ["a", "b", "c", "a"]) visit(id);
  store.go(-1);
  store.go(-1);
  expect(store.selectedId).toBe("b");
  store.go(1);
  expect(store.selectedId).toBe("c");
  await store.remove("b");
  store.select("c");
  store.go(-1);
  expect(store.selectedId).toBe("a");
  // Une note hors du carnet affiché : la liste s'élargit pour la montrer.
  store.show({ kind: "notebook", value: "travaux" });
  visit("c");
  store.show({ kind: "notebook", value: "travaux" });
  expect(store.selectedId).toBe("a");
  store.go(-1);
  expect([store.selectedId, store.scope.kind]).toEqual(["c", "all"]);
  store.view = "todos";
  store.go(-1);
  expect([store.selectedId, store.view]).toEqual(["c", "notes"]);
  vi.restoreAllMocks();
});

test("ouvrir un carnet montre sa note, ou rien s'il est vide", async () => {
  disk.notebooks = [book("travaux"), book("vide")];
  const { store, both } = await opened();
  store.show({ kind: "notebook", value: "travaux" });
  expect(store.selectedId).toBe("b");
  store.select("a");
  store.show({ kind: "notebook", value: "vide" });
  await both(() => expect([store.selectedId, store.session]).toEqual([null, null]));
  store.show({ kind: "notebook", value: "travaux" });
  expect(store.selectedId).toBe("a");
});

test("choisir plusieurs notes et les ranger ensemble", async () => {
  disk.notebooks = [book("travaux"), book("maison")];
  disk.notes = ["d", "c", "b", "a"].map((id, day) => ({ ...row(id, "travaux"), updated: `2027-01-0${4 - day}T08:00:00Z` }));
  const { store, both } = await opened();
  const { movedBy } = await import("../src/lib/drop");
  const chosen = () => store.chosen.map(({ id }) => id).join(" ");
  const books = () => store.rows!.map(({ id, notebook }) => `${id}:${notebook}`).join(" ");
  store.pick("b");
  expect(chosen()).toBe("d b");
  store.pick("d");
  store.pickTo("a");
  // La sélection repart de la dernière note touchée.
  expect(chosen()).toBe("d c b a");
  store.pick("c");
  store.pick("d");
  expect(chosen()).toBe("b a");
  await store.fileNotes(["b", "a"], "maison");
  // Rangées, elles gardent leur date et leur place.
  await both(() => expect(books()).toBe("d:travaux c:travaux b:maison a:maison"));
  expect(store.rows!.at(-1)!.updated).toBe("2027-01-01T08:00:00Z");
  expect(movedBy("notebook:maison", store.rows!).map(({ id }) => id)).toEqual(["d", "c"]);
  store.toasts.at(-1)!.action!.run();
  await eventually(() => expect(books()).toBe("d:travaux c:travaux b:travaux a:travaux"));

  await store.tagNotes(["d", "a"], "urgent");
  expect(movedBy("tag:urgent", store.rows!).map(({ id }) => id)).toEqual(["c", "b"]);
  await store.tagNotes(["d", "c"], "urgent");
  store.toasts.at(-1)!.action!.run();
  // « d » l'avait déjà : annuler le second geste le lui laisse.
  await eventually(() => expect(store.rows!.filter(({ tags }) => tags.length).map(({ id }) => id)).toEqual(["d", "a"]));

  store.select("c");
  store.pickAll();
  store.pick("a");
  await store.remove("d", "c", "b");
  expect([ids(store.notes), store.selectedId, chosen()]).toEqual(["a", "a", ""]);
  store.toasts.at(-1)!.action!.run();
  await both(() => expect([ids(store.notes), store.selectedId]).toEqual(["a b c d", "c"]));
});

test("les épinglées passent en tête, dans leur carnet comme partout", async () => {
  disk.notebooks = [book("travaux")];
  disk.notes = ["d", "c", "b", "a"].map((id, day) => ({
    ...row(id, day % 2 ? "travaux" : null),
    updated: `2027-01-0${4 - day}T08:00:00Z`,
  }));
  const { store, both } = await opened();
  const order = () => store.visible!.map(({ id }) => id).join(" ");
  expect(order()).toBe("d c b a");
  await store.pinNotes(["a"], true);
  await both(() => expect([order(), store.rows!.at(-1)!.updated]).toEqual(["a d c b", "2027-01-01T08:00:00Z"]));
  store.show({ kind: "notebook", value: "travaux" });
  expect(order()).toBe("a c");
  // Une seule : pas de message, l'épingle le montre.
  expect(store.toasts).toEqual([]);
  store.show({ kind: "all" });
  // Plusieurs épinglées restent rangées par date.
  await store.pinNotes(["a", "b"], true);
  await both(() => expect(order()).toBe("b a d c"));
  store.toasts.at(-1)!.action!.run();
  // « a » l'était déjà : annuler la laisse épinglée.
  await eventually(() => expect(order()).toBe("a d c b"));
  await store.duplicate("a");
  expect(store.visible!.filter(({ pinned }) => pinned).map(({ id }) => id)).toEqual(["a"]);
  await store.pinNotes(["a"], false);
  await both(() => expect(store.visible!.some(({ pinned }) => pinned)).toBe(false));
});

test("une liste à part ne se mêle pas aux todos", async () => {
  const todo = (note_id: string, line: number, due: string | null = null, remind_at: string | null = null): TodoRow => ({
    ...{ note_id, note_title: note_id, line, done: false, text: `${note_id}${line}`, priority: null, due, remind_at },
    ...{ every: null, done_at: null, tags: [], notebook: null },
  });
  disk.notebooks = [];
  disk.notes = [row("envies"), row("taches"), row("texte"), { ...row("tri"), title: "À trier" }];
  disk.todos = [
    todo("envies", 1),
    todo("envies", 2, "2027-02-01"),
    todo("envies", 3, null, "2027-02-01T09:00"),
    { ...todo("envies", 4), done: true },
    todo("taches", 1),
    todo("tri", 1),
  ];
  const { store, both } = await opened();
  const shown = () => store.todos!.map(({ text }) => text).join(" ");
  const all = disk.todos.map(({ text }) => text).join(" ");
  expect([shown(), store.openTodos]).toEqual([all, 5]);
  // Rien à proposer sans case, ni pour la note où Todos écrit.
  expect(ids(store.listable(["envies", "texte", "tri"]))).toBe("envies");
  await store.setAside(["envies"], true);
  await both(() => expect([shown(), store.openTodos]).toEqual(["envies2 envies3 taches1 tri1", 4]));
  expect(store.toasts.at(-1)!.text).toBe("« envies » n'est plus dans Todos, sauf les cases avec une échéance");
  expect(store.rows!.find(({ id }) => id === "envies")!.updated).toBe("2027-01-01T08:00:00Z");
  store.toasts.at(-1)!.action!.run();
  await eventually(() => expect(shown()).toBe(all));
  await store.setAside(["envies", "taches"], true);
  expect([shown(), store.toasts.at(-1)!.text]).toEqual([
    "envies2 envies3 tri1",
    "2 notes ne sont plus dans Todos, sauf les cases avec une échéance",
  ]);
  disk.todos = [];
});

test("à l'ouverture, la dernière note écrite, pas l'épinglée", async () => {
  disk.notebooks = [];
  disk.notes = [{ ...row("vieille"), pinned: true }, { ...row("neuve"), updated: "2027-01-09T08:00:00Z" }];
  const { store } = await opened();
  expect([store.visible![0]!.id, store.selectedId]).toEqual(["vieille", "neuve"]);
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
  await eventually(() => expect(ids(store.notes)).toBe("a b c"));
  expect(store.bins).toHaveLength(0);
});

test("ouvrir une note supprimée propose de la voir", async () => {
  const { store } = await opened();
  store.select("a");
  await eventually(() => expect(store.session?.id).toBe("a"));
  // Un lien vers une note de la corbeille ne fait pas quitter la note ouverte.
  await store.remove("c");
  store.select("c");
  expect(store.selectedId).toBe("a");
  expect(store.toasts.at(-1)!.action!.label).toBe("Voir");
  // Un autre PC supprime celle qu'on lit.
  change(["a"], { deleted: T0 });
  await store.reload();
  await eventually(() => expect(store.selectedId).toBe("b"));
  expect(store.toasts.at(-1)!.text).toContain("« a » est dans la corbeille");
});

test("la corbeille ouverte au clavier se parcourt tout de suite aux flèches", async () => {
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.checkVisibility ??= () => true;
  disk.notes = [row("x", null, T0), row("y", null, "2027-01-09T08:00:00Z")];
  disk.notebooks = [];
  vi.resetModules();
  const { store } = await import("../src/lib/store.svelte");
  await store.start();
  const { mount, tick, unmount } = await import("svelte");
  const Trash = (await import("../src/components/Trash.svelte")).default;
  const app = mount(Trash, { target: document.body });
  await tick();
  await tick();
  const line = () => (document.activeElement as HTMLElement).dataset.line;
  expect(line()).toBe("x");
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  expect(line()).toBe("y");
  await unmount(app);
});
