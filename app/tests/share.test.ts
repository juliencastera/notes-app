import { beforeEach, expect, test, vi } from "vitest";

import { looksSecret } from "../src/lib/secrets";
import type { Library, Note, NoteRow, Saved, Server, Share, SyncReport, Wish } from "../src/lib/types";
import { eventually } from "./eventually";

const NOW = () => Math.floor(Date.now() / 1000);
const SERVER: Server = { url: "https://notes.exemple.fr/", token: "jeton" };

const note = (id: string, title: string, body: string, more: Partial<Note["meta"]> = {}): Note => ({
  meta: { id, title, created: "2027-01-01T10:00:00Z", updated: "2027-01-01T10:00:00Z", ...more } as Note["meta"],
  body,
});

/** Le disque, GitHub et le serveur, tels que l'app les voit. */
const world = {
  notes: new Map<string, Note>(),
  /** Ce que GitHub a reçu. */
  github: new Map<string, string>(),
  shares: new Map<string, Share>(),
  calls: [] as string[],
  offline: false,
  localOnly: false,
  refusal: "",
  slow: null as Promise<void> | null,
};

const rows = (): NoteRow[] =>
  [...world.notes.values()].map(({ meta, body }) => ({
    id: meta.id,
    title: meta.title,
    notebook: null,
    profile: "perso",
    tags: [],
    created: meta.created,
    updated: meta.updated,
    conflict_of: null,
    excerpt: body.slice(0, 100),
    pinned: false,
    checklist: false,
  })) as unknown as NoteRow[];

const answer = (id: string, wish: Wish): Share => {
  const before = world.shares.get(id);
  const share: Share = {
    note: id,
    token: before?.token ?? `jeton-de-${id}`,
    expires: wish.days === undefined ? (before?.expires ?? null) : wish.days === null ? null : NOW() + wish.days * 86400,
    protected: wish.password === undefined ? (before?.protected ?? false) : wish.password !== null,
  };
  world.shares.set(id, share);
  return share;
};

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(async () => {}) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("../src/lib/api", () => ({
  api: {
    currentVault: async () => ({ root: "C:/notes" }),
    library: async (): Promise<Library> => ({
      notes: rows(),
      notebooks: [],
      profiles: [{ slug: "perso", title: "Perso", color: "teal" }],
      problems: [],
      trash: { notes: [], notebooks: [], days: 30 },
      colors: {},
      keymap: {},
    }),
    todos: async () => [],
    readNote: async (id: string) => structuredClone(world.notes.get(id)!),
    saveNote: async (_: Note | null, edited: Note): Promise<Saved> => {
      world.calls.push("save");
      world.notes.set(edited.meta.id, structuredClone(edited));
      return { note: structuredClone(edited), conflict: false };
    },
    syncNow: async (): Promise<SyncReport> => {
      world.calls.push("sync");
      if (world.offline) throw new Error("pas de réseau");
      for (const [id, { body }] of world.notes) world.github.set(id, body);
      return { received: false, sent: true, merged: [], conflicts: [], set_aside: [], local_only: world.localOnly };
    },
    setServer: async () => {},
    listenServer: async () => SERVER,
    shares: async () => {
      if (world.refusal) throw world.refusal;
      return [...world.shares.values()];
    },
    shareNote: async (id: string, wish: Wish) => {
      world.calls.push(`share ${JSON.stringify(wish)} ${world.github.get(id)}`);
      await world.slow;
      if (world.refusal) throw world.refusal;
      return answer(id, wish);
    },
    changeShare: async (id: string, wish: Wish) => {
      world.calls.push(`change ${JSON.stringify(wish)}`);
      if (world.refusal) throw world.refusal;
      return answer(id, wish);
    },
    stopShare: async (id: string) => {
      world.calls.push("stop");
      if (world.refusal) throw world.refusal;
      world.shares.delete(id);
    },
  },
}));

/** Celui des modules rechargés : deux Svelte ne se comprennent pas. */
let svelte: typeof import("svelte");
let clipboard = "";
let clipboardWorks = true;

async function opened() {
  vi.resetModules();
  svelte = await import("svelte");
  const { store } = await import("../src/lib/store.svelte");
  const { server } = await import("../src/lib/server.svelte");
  const { shares } = await import("../src/lib/shares.svelte");
  const { ui } = await import("../src/lib/ui.svelte");
  await store.start();
  await server.start();
  await eventually(() => expect(store.notes).toHaveLength(world.notes.size));
  return { store, server, shares, ui };
}

/** Ouvre la fenêtre sur une note. */
async function sharing(id = "01A") {
  const app = await opened();
  const { default: Window } = await import("../src/components/Share.svelte");
  app.ui.sharing = id;
  const mounted = svelte.mount(Window, { target: document.body, props: { id } });
  await settled();
  const words = () => {
    svelte.flushSync();
    return document.querySelector("dialog")!.textContent!.replace(/\s+/g, " ");
  };
  return { ...app, words, close: () => svelte.unmount(mounted) };
}

async function settled() {
  for (let i = 0; i < 20; i++) await svelte.tick();
  svelte.flushSync();
}

const button = (label: string) => [...document.querySelectorAll("button")].find(({ textContent }) => textContent?.trim() === label)!;

async function press(label: string) {
  button(label).click();
  await settled();
}

async function fill(id: string, value: string) {
  const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(id)!;
  field.value = value;
  field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  await settled();
}

const CREATE = "Créer le lien et le copier";
const LINK = "https://notes.exemple.fr/p/jeton-de-01A";

beforeEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  clipboard = "";
  clipboardWorks = true;
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        if (!clipboardWorks) throw new Error("refusé");
        clipboard = text;
      },
    },
  });
  Object.assign(world, {
    notes: new Map([
      ["01A", note("01A", "Courses", "du pain")],
      ["01B", note("01B", "Voyage", "Lisbonne")],
    ]),
    github: new Map(),
    shares: new Map(),
    calls: [],
    offline: false,
    localOnly: false,
    refusal: "",
    slow: null,
  });
});

test("deux gestes : la fenêtre s'ouvre, le lien est créé et déjà copié", async () => {
  const { words, shares, store, close } = await sharing();
  expect(document.activeElement).toBe(button(CREATE));
  expect(words()).toContain("Tes prochaines modifications y seront visibles aussi");
  await press(CREATE);
  await eventually(() => expect(clipboard).toBe(LINK));
  await settled();
  expect(shares.live("01A")).toBe(true);
  expect(shares.of("01A")!.expires).toBeCloseTo(NOW() + 7 * 86400, -1);
  expect(store.shared.map(({ id }) => id)).toEqual(["01A"]);
  expect(document.querySelector<HTMLInputElement>("dialog .link")!.value).toBe(LINK);
  expect(document.querySelector("[role=status]")!.textContent).toContain("Lien copié");
  await close();
});

test("ce qui vient d'être tapé est envoyé avant que le lien n'existe", async () => {
  const { store, close } = await sharing();
  await store.load("01A");
  store.select("01A");
  await eventually(() => expect(store.session?.id).toBe("01A"));
  let typed = "du pain";
  store.session!.pull = () => typed;
  typed = "du pain, du beurre";
  store.session!.touch();
  await press(CREATE);
  await eventually(() => expect(clipboard).toBe(LINK));
  expect(world.calls.at(-1)).toBe('share {"days":7} du pain, du beurre');
  await close();
});

test("rien ne part au serveur tant que GitHub n'a pas la note", async () => {
  world.offline = true;
  const { words, store, close } = await sharing();
  await press(CREATE);
  await eventually(() => expect(words()).toContain("La note n'est pas partie vers GitHub (pas de réseau)."));
  expect(world.calls.some((call) => call.startsWith("share"))).toBe(false);
  expect([clipboard, store.shared.length]).toEqual(["", 0]);

  // Le réseau revient : le même bouton suffit.
  world.offline = false;
  await press(CREATE);
  await eventually(() => expect(clipboard).toBe(LINK));
  expect(words()).not.toContain("pas de réseau");
  await close();
});

test("un coffre sans dépôt dit pourquoi il ne peut pas partager", async () => {
  world.localOnly = true;
  const { words, close } = await sharing();
  await press(CREATE);
  await eventually(() => expect(words()).toContain("Tes notes ne sont que sur ce PC : sans dépôt GitHub"));
  expect(world.calls.some((call) => call.startsWith("share"))).toBe(false);
  await close();
});

test("le refus du serveur s'affiche, et ne laisse rien à moitié", async () => {
  world.refusal = "ce serveur ne sait pas encore partager : mets-le à jour";
  const { words, shares, close } = await sharing();
  await eventually(() => expect(words()).toContain("Ce serveur ne sait pas encore partager : mets-le à jour."));
  await press(CREATE);
  await eventually(() => expect(world.calls.some((call) => call.startsWith("share"))).toBe(true));
  await settled();
  expect(words()).toContain("Ce serveur ne sait pas encore partager : mets-le à jour.");
  expect([clipboard, shares.of("01A")]).toEqual(["", undefined]);
  await close();
});

test("un double clic ne demande qu'un lien", async () => {
  let free = () => {};
  world.slow = new Promise((resolve) => (free = resolve));
  const { words, close } = await sharing();
  button(CREATE).click();
  await settled();
  expect(words()).toContain("Création du lien…");
  button("Création du lien…").click();
  button("Création du lien…").click();
  await eventually(() => expect(world.calls.filter((call) => call.startsWith("share"))).toHaveLength(1));
  free();
  await eventually(() => expect(clipboard).toBe(LINK));
  expect(world.calls.filter((call) => call.startsWith("share"))).toHaveLength(1);
  await close();
});

test("fermer pendant la création n'annule rien : le lien est copié, et l'application le dit", async () => {
  let free = () => {};
  world.slow = new Promise((resolve) => (free = resolve));
  const { store, close } = await sharing();
  await press(CREATE);
  await close();
  free();
  await eventually(() => expect(store.toasts.map(({ text }) => text)).toContain("Lien copié : il n'y a plus qu'à l'envoyer."));
  expect(clipboard).toBe(LINK);
});

test("sans presse-papiers, le lien reste à l'écran", async () => {
  clipboardWorks = false;
  const { words, close } = await sharing();
  await press(CREATE);
  await eventually(() => expect(words()).toContain("n'a pas pu être copié"));
  expect(document.querySelector<HTMLInputElement>("dialog .link")!.value).toBe(LINK);
  await close();
});

test("le mot de passe : trop court, accepté, montré une fois, puis retiré", async () => {
  const { words, close } = await sharing();
  await fill("#share-password", "court");
  await press(CREATE);
  expect(words()).toContain("au moins 8 caractères");
  expect(document.activeElement?.id).toBe("share-password");
  expect(world.calls.some((call) => call.startsWith("share"))).toBe(false);

  await fill("#share-password", "pain perdu");
  await fill("#share-duration", "never");
  await press(CREATE);
  await eventually(() => expect(clipboard).toBe(LINK));
  expect(world.calls.at(-1)).toContain('{"days":null,"password":"pain perdu"}');
  await settled();
  expect(document.querySelector(".given strong")!.textContent).toBe("pain perdu");
  await press("Copier le mot de passe");
  expect(clipboard).toBe("pain perdu");

  await press("Retirer");
  expect(world.calls.at(-1)).toBe('change {"password":null}');
  expect(words()).not.toContain("pain perdu");
  expect(button("Ajouter")).toBeDefined();
  await close();
});

test("l'échéance se change, et rouvre un lien expiré", async () => {
  world.shares.set("01A", { note: "01A", token: "jeton-de-01A", expires: NOW() - 60, protected: false });
  const { words, store, shares, close } = await sharing();
  await eventually(() => expect(words()).toContain("Ce lien a expiré"));
  expect(store.shared).toEqual([]);
  await fill("#share-duration", "30");
  expect(world.calls.at(-1)).toBe('change {"days":30}');
  expect(shares.live("01A")).toBe(true);
  expect(words()).not.toContain("Ce lien a expiré");
  await close();
});

test("arrêter demande confirmation, puis le lien disparaît partout", async () => {
  world.shares.set("01A", { note: "01A", token: "jeton-de-01A", expires: null, protected: false });
  const { ui, store, close } = await sharing();
  await eventually(() => expect(store.shared).toHaveLength(1));
  await settled();
  store.show({ kind: "shared" });
  expect(store.visible!.map(({ id }) => id)).toEqual(["01A"]);
  await press("Arrêter le partage");
  expect(world.calls).not.toContain("stop");
  ui.question!.run();
  await eventually(() => expect(ui.sharing).toBeNull());
  expect(world.shares.size).toBe(0);
  expect([store.shared, store.visible]).toEqual([[], []]);
  await close();
});

test("arrêté depuis un autre PC, la fenêtre repart de zéro", async () => {
  world.shares.set("01A", { note: "01A", token: "jeton-de-01A", expires: null, protected: false });
  const { words, shares, close } = await sharing();
  await eventually(() => expect(shares.live("01A")).toBe(true));
  await settled();
  world.shares.clear();
  const { api } = await import("../src/lib/api");
  vi.spyOn(api, "changeShare").mockRejectedValueOnce("cette note n'est plus partagée : son lien a été arrêté");
  await fill("#share-duration", "1");
  await eventually(() => expect(words()).toContain("Cette note n'est plus partagée"));
  await eventually(() => expect(button(CREATE)).toBeDefined());
  await close();
});

test("une note vide ne se partage pas, une note qui contient un secret prévient", async () => {
  world.notes.set("01A", note("01A", "Sans titre", "  \n"));
  const empty = await sharing();
  await eventually(() => expect(empty.words()).toContain("Cette note est vide"));
  expect(button(CREATE)).toBeUndefined();
  await empty.close();

  document.body.replaceChildren();
  world.notes.set("01A", note("01A", "Box", "**Mot de passe** : azerty"));
  const secret = await sharing();
  await eventually(() => expect(secret.words()).toContain("semble contenir un mot de passe"));
  expect(button(CREATE)).toBeDefined();
  await secret.close();
});

test("une adresse de la maison prévient que le lien n'ira pas plus loin", async () => {
  const { server, words, close } = await sharing();
  expect(words()).not.toContain("ton réseau");
  await server.save({ url: "http://192.168.1.10:8080", token: "jeton" });
  expect(words()).toContain("ne s'ouvrira que sur ton réseau");
  // Rien à en dire quand il n'y a rien à partager.
  world.notes.set("01B", note("01B", "Sans titre", ""));
  await close();
  document.body.replaceChildren();
  const empty = await sharing("01B");
  await empty.server.save({ url: "http://192.168.1.10:8080", token: "jeton" });
  await eventually(() => expect(empty.words()).toContain("Cette note est vide"));
  expect(empty.words()).not.toContain("ton réseau");
  await empty.close();
});

test("un partage qui expire quitte la liste tout seul", async () => {
  world.shares.set("01A", { note: "01A", token: "a", expires: NOW() + 2, protected: false });
  const { shares } = await opened();
  await shares.refresh();
  expect(shares.live("01A")).toBe(true);
  await eventually(() => expect(shares.live("01A")).toBe(false));
  expect(shares.of("01A")).toBeDefined();
});

test("une liste lue avant un changement ne l'efface pas en arrivant après", async () => {
  const { shares, server } = await opened();
  const late = shares.refresh();
  await shares.create("01B", {});
  await late;
  expect(shares.live("01B")).toBe(true);
  await server.save(null);
  expect(shares.of("01B")).toBeUndefined();
});

test("le raccourci dit quoi faire sans note ouverte ou sans serveur", async () => {
  const { ui, store, server } = await opened();
  const { command } = await import("../src/lib/commands");
  store.view = "todos";
  command("share").run();
  expect(store.toasts.at(-1)!.text).toBe("Ouvre d'abord la note à partager");
  store.select("01A");
  command("share").run();
  expect(ui.sharing).toBe("01A");
  ui.sharing = null;
  await server.save(null);
  command("share").run();
  expect(ui.sharing).toBeNull();
  store.toasts.at(-1)!.action!.run();
  expect(ui.settings).toBe("open");
});

test("sans serveur, aucun menu ne propose de partager", async () => {
  const { server } = await opened();
  const { noteMenu } = await import("../src/lib/menus");
  const offered = () => noteMenu("01A").some((entry) => typeof entry === "object" && "label" in entry && entry.label === "Partager…");
  expect(offered()).toBe(true);
  await server.save(null);
  expect(offered()).toBe(false);
});

test("reconnaît un secret, sans crier au loup pour un mot qui passe", () => {
  for (const text of [
    "Mot de passe : azerty",
    "**mdp**: x",
    "password=abc",
    "| Identifiant | julie |",
    "- clé wifi : 1234",
    "API key: abc",
    "token = 42",
    "-----BEGIN OPENSSH PRIVATE KEY-----",
    "ghp_0123456789abcdefghij",
  ])
    expect(looksSecret(text), text).toBe(true);
  for (const text of [
    "Changer de mot de passe demain",
    "Le mot de passe :",
    "| Mot de passe |\n| --- |",
    "Le secret du chef est dans la sauce.",
    "Passer chercher le pain : 18 h",
    "Ce qu'il faut : du beurre",
  ])
    expect(looksSecret(text), text).toBe(false);
});
