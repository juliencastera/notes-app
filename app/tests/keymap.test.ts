import { beforeEach, describe, expect, test, vi } from "vitest";

import type { Library } from "../src/lib/types";
import { eventually } from "./eventually";

const disk = vi.hoisted(() => ({ keymap: {} as Record<string, string>, profiles: ["perso"], sent: 0, refuse: false }));

vi.mock("../src/lib/api", () => ({
  api: {
    dressWindow: async () => {},
    library: async (): Promise<Library> => ({
      notes: [],
      notebooks: [],
      profiles: disk.profiles.map((slug) => ({ slug, title: slug, color: "teal" })),
      problems: [],
      trash: { notes: [], notebooks: [], days: 30 },
      colors: {},
      keymap: { ...disk.keymap },
    }),
    todos: async () => [],
    async setKeymap(changes: Record<string, string | null>) {
      if (disk.refuse) throw new Error("disque plein");
      disk.sent++;
      for (const [id, key] of Object.entries(changes)) {
        if (key === null) delete disk.keymap[id];
        else disk.keymap[id] = key;
      }
    },
  },
}));

vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
HTMLCanvasElement.prototype.getContext = (() => null) as never;

/** L'application redémarre : la page est neuve ; le stockage local et le dépôt restent. */
async function start() {
  vi.resetModules();
  const [shortcuts, { keymap }, rebind, commands, { store }, { ui }] = await Promise.all([
    import("../src/lib/shortcuts"),
    import("../src/lib/keymap.svelte"),
    import("../src/lib/rebind"),
    import("../src/lib/commands"),
    import("../src/lib/store.svelte"),
    import("../src/lib/ui.svelte"),
  ]);
  await store.refresh();
  const key = (id: string) => keymap.keys.get(id)!.key;
  const origin = (id: string) => keymap.keys.get(id)!.origin;
  const conflicts = (id: string, combo: string) => shortcuts.examine(id, combo, keymap.keys).conflicts;
  return { ...shortcuts, ...rebind, ...commands, keymap, store, ui, key, origin, conflicts };
}

const saved = () => new Promise((resolve) => setTimeout(resolve));
const local = () => JSON.parse(localStorage.getItem("keymap-local") ?? "{}");

/** « ctrl shift f », et la touche physique au besoin. */
function stroke(text: string, code = ""): KeyboardEvent {
  const words = text.split(" ");
  const key = words.pop()!;
  const has = (name: string) => words.includes(name);
  return new KeyboardEvent("keydown", {
    key,
    code,
    ctrlKey: has("ctrl"),
    altKey: has("alt"),
    shiftKey: has("shift"),
    metaKey: has("meta"),
    cancelable: true,
  });
}

beforeEach(() => {
  localStorage.clear();
  Object.assign(disk, { keymap: {}, profiles: ["perso"], sent: 0, refuse: false });
});

describe("registre", () => {
  test("chaque raccourci a un identifiant unique et une combinaison lisible", async () => {
    const { SHORTCUTS, readCombo, keymap } = await start();
    expect(new Set(SHORTCUTS.map(({ id }) => id)).size).toBe(SHORTCUTS.length);
    for (const shortcut of SHORTCUTS) {
      for (const combo of [shortcut.key, ...("more" in shortcut ? shortcut.more : [])]) if (combo) expect(readCombo(combo)).toBe(combo);
      // Aucune touche d'office n'en cache une autre.
      expect([shortcut.id, keymap.keys.get(shortcut.id)!.maskedBy]).toEqual([shortcut.id, null]);
    }
  });

  test("les touches d'avant le registre font toujours la même chose", async () => {
    const { keymap } = await start();
    const before: [string, string, string?][] = [
      ["ctrl n", "note.new"],
      ["ctrl shift F", "search.all"],
      ["ctrl f", "search.note"],
      ["ctrl k", "palette"],
      ["alt ArrowLeft", "back"],
      ["alt ArrowRight", "forward"],
      // AZERTY : « & », « é » et « " » sont les touches 1, 2 et 3.
      ["ctrl &", "view.notes", "Digit1"],
      ["ctrl é", "view.todos", "Digit2"],
      ['ctrl "', "view.trash", "Digit3"],
      ["ctrl shift 1", "view.notes", "Digit1"],
      ["ctrl s", "sync"],
      ["ctrl e", "mode"],
      ["ctrl shift P", "profile.next"],
      ["ctrl ,", "settings"],
      ["ctrl l", "link"],
      ["ctrl r", "reminder"],
      ["ctrl t", "todo"],
      ["ctrl shift T", "table"],
      ["ctrl shift B", "sidebar"],
      ["F11", "focus"],
      ["ctrl shift L", "theme"],
      ["meta n", "note.new"],
    ];
    for (const [keys, id, code] of before) expect([keys, keymap.find(stroke(keys, code), ["global"])?.id]).toEqual([keys, id]);
    // Verr. maj. inverse la casse, pas le sens.
    expect(keymap.find(stroke("ctrl N"), ["global"])?.id).toBe("note.new");
    for (const keys of ["n", "ctrl alt n", "shift F11", "ctrl shift N", "alt shift ArrowLeft"])
      expect([keys, keymap.find(stroke(keys), ["global"])?.id]).toEqual([keys, undefined]);
    const written: [string, string, string?][] = [
      ["ctrl b", "bold"],
      ["ctrl i", "italic"],
      ["ctrl shift S", "strike"],
      ["ctrl shift 8", "bullets", "Digit8"],
      ["ctrl shift 7", "numbers", "Digit7"],
    ];
    for (const [keys, id, code] of written) expect(keymap.find(stroke(keys, code), ["global", "editor"])?.id).toBe(id);
    expect(keymap.is(stroke("ctrl Enter"), "compare.finish")).toBe(true);
    expect(keymap.is(stroke("Delete"), "trash.erase")).toBe(true);
    expect(keymap.is(stroke("alt ArrowUp"), "notebook.up")).toBe(true);
  });

  test("aucune combinaison n'est écrite ailleurs que dans le registre", () => {
    const sources = import.meta.glob<string>(["../src/**/*.{svelte,ts}", "!../src/lib/shortcuts.ts"], { query: "?raw", import: "default", eager: true });
    const found = Object.entries(sources).flatMap(([path, text]) =>
      text
        .replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$/gm, "")
        .split("\n")
        .filter((line) => /(Ctrl|Maj|Mod|Shift)[+-](?=[A-Z0-9,←-↓É])|"Alt[+-]/.test(line))
        .map((line) => `${path} ${line.trim()}`),
    );
    expect(found).toEqual([]);
  });

  test("l'affichage suit la touche réellement active", async () => {
    const { assign, keymap, command, commands } = await start();
    expect(keymap.tip("Nouvelle note", "note.new")).toBe("Nouvelle note (Ctrl+N)");
    expect(keymap.hint("table")).toBe("Ctrl+Maj+T");
    assign("note.new", "Alt+Shift+PageDown", true);
    expect(keymap.tip("Nouvelle note", "note.new")).toBe("Nouvelle note (Alt+Maj+Page bas)");
    assign("note.new", null, true);
    expect(keymap.tip("Nouvelle note", "note.new")).toBe("Nouvelle note");
    expect(command("note.new").label).toBe("Nouvelle note");
    expect(commands.every(({ label }) => label)).toBe(true);
  });
});

describe("priorités", () => {
  test("ce PC, puis le dépôt, puis la touche d'office", async () => {
    disk.keymap = { "note.new": "Mod+J", sync: "F5" };
    localStorage.setItem("keymap-local", JSON.stringify({ "note.new": "Mod+G" }));
    const { key, origin } = await start();
    expect([key("note.new"), origin("note.new")]).toEqual(["Mod+G", "local"]);
    expect([key("sync"), origin("sync")]).toEqual(["F5", "synced"]);
    expect([key("palette"), origin("palette")]).toEqual(["Mod+K", "default"]);
  });

  test("désactivé quelque part, il le reste devant ce qui est dessous", async () => {
    disk.keymap = { "note.new": "Mod+J", sync: "none" };
    localStorage.setItem("keymap-local", JSON.stringify({ "note.new": "none" }));
    const { key, origin } = await start();
    expect([key("note.new"), origin("note.new")]).toEqual([null, "local"]);
    expect([key("sync"), origin("sync")]).toEqual([null, "synced"]);
  });

  test("une valeur abîmée ou venue d'une version plus récente laisse répondre la suivante", async () => {
    disk.keymap = { "note.new": "Mod+J", sync: "Hyper+S", theme: "mod+l", "plus.tard": "Mod+U" };
    localStorage.setItem("keymap-local", JSON.stringify({ "note.new": "Mod+", palette: 12 }));
    const { key, origin } = await start();
    expect([key("note.new"), origin("note.new")]).toEqual(["Mod+J", "synced"]);
    expect([key("sync"), key("theme"), key("palette")]).toEqual(["Mod+S", "Mod+Shift+L", "Mod+K"]);
    for (const broken of ["{", "[]", "null", '"x"']) {
      localStorage.setItem("keymap-local", broken);
      expect((await start()).key("note.new")).toBe("Mod+J");
    }
  });

  test("deux raccourcis réglés sur la même touche par deux PC : un seul agit, toujours le même", async () => {
    disk.keymap = { sync: "Mod+J", "note.new": "Mod+J" };
    const { key, keymap } = await start();
    expect([key("note.new"), key("sync")]).toEqual(["Mod+J", null]);
    expect(keymap.keys.get("sync")).toMatchObject({ wanted: "Mod+J", maskedBy: "note.new" });
    // Réglé sur ce PC, l'autre passe devant.
    keymap.setLocal({ sync: "Mod+J" });
    expect([key("note.new"), key("sync")]).toEqual([null, "Mod+J"]);
    // Une touche d'usage ne se laisse pas prendre, même par le dépôt.
    keymap.receive({ palette: "Mod+C" });
    expect(keymap.keys.get("palette")).toMatchObject({ key: null, maskedBy: "copy" });
  });
});

describe("conflits", () => {
  test("il est nommé, et remplacer désactive l'autre", async () => {
    const { conflicts, assign, key, origin } = await start();
    const found = conflicts("note.new", "Mod+E");
    expect(found.map(({ label }) => label)).toEqual(["Passer du texte au Markdown"]);
    assign("note.new", "Mod+E", false, found);
    expect([key("note.new"), key("mode"), origin("mode")]).toEqual(["Mod+E", null, "synced"]);
    await saved();
    expect(disk.keymap).toEqual({ "note.new": "Mod+E", mode: "none" });
  });

  test("la même touche sert à deux endroits qui ne se croisent pas", async () => {
    const { conflicts } = await start();
    expect(conflicts("trash.restore", "Alt+ArrowUp").map(({ id }) => id)).toEqual(["trash.previous"]);
    expect(conflicts("list.all", "Mod+B")).toEqual([]);
    // Partout, elle croise chacun d'eux.
    expect(conflicts("note.new", "Mod+Enter").map(({ id }) => id)).toEqual(["trash.restore", "past.restore", "compare.finish"]);
  });

  test("les combinaisons impossibles sont refusées, celles du système signalées", async () => {
    const { examine, keymap, warningOf } = await start();
    const refusal = (id: string, combo: string) => examine(id, combo, keymap.keys).refusal;
    expect(refusal("note.new", "Mod+C")).toContain("« Copier »");
    expect(refusal("bold", "Mod+Shift+Z")).toContain("« Rétablir la frappe »");
    expect(refusal("note.new", "N")).toContain("Ajoute Ctrl ou Alt");
    expect(refusal("note.new", "Shift+N")).toContain("Ajoute Ctrl ou Alt");
    expect(refusal("note.new", "Delete")).toContain("Ajoute Ctrl ou Alt");
    expect(refusal("note.new", "PrintScreen")).toBeDefined();
    expect(refusal("note.new", "F8")).toBeUndefined();
    expect(refusal("list.delete", "Backspace")).toBeUndefined();
    expect(warningOf("Alt+F4")).toContain("ferme la fenêtre");
    expect(examine("note.new", "Alt+Tab", keymap.keys).warning).toBeDefined();
    expect(warningOf("Mod+J")).toBeUndefined();
  });

  test("réinitialiser peut aussi en créer un", async () => {
    const { assign, reset, conflicts, inherited, key } = await start();
    assign("note.new", "Mod+E", false, conflicts("note.new", "Mod+E"));
    expect(inherited("mode")).toBe("Mod+E");
    reset("mode", conflicts("mode", "Mod+E"));
    expect([key("mode"), key("note.new")]).toEqual(["Mod+E", null]);
  });
});

describe("synchronisé, local, ou les deux", () => {
  test("synchronisé : le changement va dans le dépôt, pas dans ce PC", async () => {
    const { assign, reset, key } = await start();
    assign("note.new", "Mod+J", false);
    // À l'écran avant même d'être enregistré.
    expect(key("note.new")).toBe("Mod+J");
    await saved();
    expect([disk.keymap, local()]).toEqual([{ "note.new": "Mod+J" }, {}]);
    // Revenir à la touche d'office ne laisse pas de trace.
    assign("note.new", "Mod+N", false);
    await saved();
    expect(disk.keymap).toEqual({});
    assign("note.new", "Mod+J", false);
    reset("note.new");
    await saved();
    expect(disk.keymap).toEqual({});
  });

  test("un réglage de ce PC n'est jamais envoyé, ni écrasé par ce qui arrive", async () => {
    const { assign, reset, conflicts, keymap, key, origin, store } = await start();
    assign("note.new", "Mod+E", true, conflicts("note.new", "Mod+E"));
    await saved();
    expect(disk).toMatchObject({ sent: 0, keymap: {} });
    expect(local()).toEqual({ "note.new": "Mod+E", mode: "none" });
    disk.keymap = { "note.new": "Mod+J", mode: "Mod+U" };
    await store.refresh();
    expect([key("note.new"), key("mode")]).toEqual(["Mod+E", null]);
    // Prendre pour tous la touche d'un raccourci réglé ici ne le règle qu'ici.
    keymap.setLocal({ sync: "F8" });
    assign("theme", "F8", false, conflicts("theme", "F8"));
    await saved();
    expect(disk.keymap).toEqual({ "note.new": "Mod+J", mode: "Mod+U", theme: "F8" });
    expect(local()).toMatchObject({ sync: "none" });
    // Le retirer rend la main au dépôt.
    reset("note.new");
    expect([key("note.new"), origin("note.new")]).toEqual(["Mod+J", "synced"]);
    // Et tout cela survit à un redémarrage.
    const again = await start();
    expect([again.key("mode"), again.key("note.new")]).toEqual([null, "Mod+J"]);
  });

  test("100 % local : rien ne vient du dépôt, rien n'y part", async () => {
    disk.keymap = { "note.new": "Mod+J", palette: "Mod+U" };
    const { assign, reset, resetAll, conflicts, keymap, key, origin } = await start();
    keymap.setMode("local");
    expect([key("note.new"), origin("note.new")]).toEqual(["Mod+N", "default"]);
    assign("note.new", "Mod+E", false, conflicts("note.new", "Mod+E"));
    assign("sync", null, false);
    reset("palette");
    resetAll();
    assign("theme", "F8", false);
    await saved();
    expect(disk).toMatchObject({ sent: 0, keymap: { "note.new": "Mod+J", palette: "Mod+U" } });
    expect(local()).toEqual({ theme: "F8" });
    expect((await start()).keymap.mode).toBe("local");
  });

  test("changer de mode ne perd rien", async () => {
    disk.keymap = { "note.new": "Mod+J", sync: "F5" };
    localStorage.setItem("keymap-local", JSON.stringify({ sync: "F8" }));
    const { keymap } = await start();
    const all = () => [...keymap.keys].map(([id, { key }]) => [id, key]);
    const before = all();
    keymap.setMode("local");
    expect(all()).not.toEqual(before);
    keymap.setMode("synced");
    expect(all()).toEqual(before);
    await saved();
    expect([disk.sent, disk.keymap, local()]).toEqual([0, { "note.new": "Mod+J", sync: "F5" }, { sync: "F8" }]);
  });

  test("tout réinitialiser, ou seulement ce PC", async () => {
    disk.keymap = { "note.new": "Mod+J", "plus.tard": "Mod+U" };
    localStorage.setItem("keymap-local", JSON.stringify({ sync: "F8" }));
    const { forgetLocal, resetAll, key } = await start();
    forgetLocal();
    expect([key("sync"), key("note.new")]).toEqual(["Mod+S", "Mod+J"]);
    resetAll();
    await saved();
    // Un réglage d'une version plus récente n'est pas à nous.
    expect([key("note.new"), disk.keymap, local()]).toEqual(["Mod+N", { "plus.tard": "Mod+U" }, {}]);
  });

  test("refusé par le disque, il ne reste pas à l'écran", async () => {
    const { assign, key, store } = await start();
    disk.refuse = true;
    assign("note.new", "Mod+J", false);
    await eventually(() => expect(key("note.new")).toBe("Mod+N"));
    expect(store.toasts.at(-1)?.text).toContain("Raccourcis non enregistrés");
  });
});

describe("frappe", () => {
  test("un raccourci change tout de suite, et l'ancienne touche ne revient pas au navigateur", async () => {
    const { press, assign, ui } = await start();
    assign("settings", "Mod+J", true);
    const old = stroke("ctrl ,");
    press(old);
    expect([ui.settings, old.defaultPrevented]).toEqual(["closed", true]);
    press(stroke("ctrl j"));
    expect(ui.settings).toBe("open");
    // Une frappe ordinaire passe.
    const letter = stroke("a");
    press(letter);
    expect(letter.defaultPrevented).toBe(false);
  });

  test("la touche des notes ramène où on en était, puis montre tout", async () => {
    const { press, store, ui } = await start();
    const notes = () => press(stroke("ctrl &", "Digit1"));
    const maison = { kind: "notebook", value: "maison" } as const;
    store.show(maison);
    for (const view of ["todos", "trash"] as const) {
      store.view = view;
      notes();
      expect([store.view, store.scope]).toEqual(["notes", maison]);
    }
    // En concentration, la liste est cachée : on la retrouve d'abord.
    store.selectedId = "a";
    ui.focus = true;
    notes();
    expect([ui.focus, store.scope]).toEqual([false, maison]);
    notes();
    expect([store.view, store.scope]).toEqual(["notes", { kind: "all" }]);
    store.query = "pain";
    notes();
    expect([store.query, store.scope]).toEqual(["", { kind: "all" }]);
  });

  test("une touche rendue à la liste lui parvient", async () => {
    const { press, assign, conflicts, keymap } = await start();
    assign("list.all", "Mod+E", true, conflicts("list.all", "Mod+E"));
    const event = stroke("ctrl e");
    press(event);
    expect([event.defaultPrevented, keymap.is(event, "list.all")]).toEqual([false, true]);
  });

  test("derrière une fenêtre ouverte, seul le guide répond", async () => {
    const { press, ui } = await start();
    document.body.innerHTML = "<dialog open></dialog>";
    press(stroke("ctrl ,"));
    press(stroke("F1"));
    expect([ui.settings, ui.guide]).toEqual(["closed", true]);
    press(stroke("F1"));
    expect(ui.guide).toBe(false);
    document.body.innerHTML = "";
  });
});

describe("profil suivant", () => {
  test.each([
    [["perso"], ["perso", "perso"]],
    [["perso", "pro"], ["pro", "perso", "pro"]],
    [["perso", "pro", "asso"], ["pro", "asso", "perso", "pro"]],
    [["perso", "a", "b", "c", "d"], ["a", "b", "c", "d", "perso"]],
  ])("%j", async (profiles, visited) => {
    disk.profiles = profiles;
    const { press, store, ui } = await start();
    const order = store.profiles.map(({ slug }) => slug);
    expect(order[0]).toBe("perso");
    const seen = visited.map(() => {
      press(stroke("ctrl shift P"));
      return store.profile.slug;
    });
    expect(seen).toEqual(visited);
    // Seul, il n'y a rien à montrer : un message le dit.
    expect(ui.arrival > 0).toBe(profiles.length > 1);
    expect(store.toasts.length > 0).toBe(profiles.length === 1);
  });

  test("ce qui est tapé dans un champ s'enregistre dans le profil qu'on quitte", async () => {
    disk.profiles = ["perso", "pro"];
    const { press, store } = await start();
    document.body.innerHTML = "<input>";
    const input = document.querySelector("input")!;
    let left = "";
    input.onblur = () => (left = store.profile.slug);
    input.focus();
    press(stroke("ctrl shift P"));
    expect([left, store.profile.slug]).toEqual(["perso", "pro"]);
  });

  test("un rappel en cours de saisie n'est pas fermé", async () => {
    disk.profiles = ["perso", "pro"];
    const { press, store, ui } = await start();
    ui.reminder = true;
    press(stroke("ctrl shift P"));
    expect([store.profile.slug, ui.reminder]).toEqual(["perso", true]);
    expect(store.toasts.at(-1)?.text).toContain("rappel");
  });
});
