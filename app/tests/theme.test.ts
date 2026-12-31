import { beforeEach, expect, test, vi } from "vitest";

import page from "../index.html?raw";
import { DEFAULTS, THEMES } from "../src/lib/themes";

const dressWindow = vi.fn(async (_color: number[], _scheme: string | null) => {});
vi.mock("../src/lib/api", () => ({ api: { dressWindow } }));

/** jsdom ne peint pas : la fenêtre reçoit toujours ce point. */
const PIXEL = [40, 39, 36];
HTMLCanvasElement.prototype.getContext = (() => ({
  fillRect() {},
  getImageData: () => ({ data: [...PIXEL, 255] }),
})) as never;

/** Le réglage de l'ordinateur, tel que la page l'entend. */
const system = Object.assign(new EventTarget(), { matches: false });
const root = document.documentElement;

function setSystem(dark: boolean) {
  system.matches = dark;
  system.dispatchEvent(new Event("change"));
}

/** L'application redémarre : la page est neuve, le stockage reste. */
async function start() {
  vi.resetModules();
  return (await import("../src/lib/theme.svelte")).theme;
}

/** Ce que pose `index.html` avant le premier affichage. */
function boot() {
  delete root.dataset.theme;
  delete root.dataset.scheme;
  new Function(/<script>([\s\S]*?)<\/script>/.exec(page)![1]!)();
  return [root.dataset.scheme, root.dataset.theme];
}

beforeEach(() => {
  localStorage.clear();
  dressWindow.mockClear();
  system.matches = false;
  vi.stubGlobal("matchMedia", () => system);
  document.head.innerHTML = '<meta name="color-scheme" content="light dark" />';
});

test("sans choix, l'apparence d'origine suit l'ordinateur", async () => {
  const theme = await start();
  expect(root.dataset.theme).toBe(DEFAULTS.light);
  setSystem(true);
  expect(theme.current).toBe(DEFAULTS.dark);
  expect(root.dataset).toMatchObject({ theme: DEFAULTS.dark, scheme: "dark" });
  expect(dressWindow).toHaveBeenLastCalledWith(PIXEL, null);
});

test("un thème choisi s'applique aussitôt et survit au redémarrage, avant même le premier affichage", async () => {
  for (const { id, scheme } of THEMES) {
    const theme = await start();
    theme.follow(false);
    theme.pick(id);
    expect(root.dataset).toMatchObject({ theme: id, scheme });
    expect(dressWindow).toHaveBeenLastCalledWith(PIXEL, scheme);
    expect(boot()).toEqual([scheme, id]);
    expect((await start()).current).toBe(id);
    expect(root.dataset.theme).toBe(id);
  }
});

test("en mode Système, chaque côté garde son thème préféré", async () => {
  const theme = await start();
  theme.pick("papier");
  theme.pick("terracotta");
  expect(theme.choice).toBe("system");
  expect(root.dataset.theme).toBe("papier");
  setSystem(true);
  expect(root.dataset.theme).toBe("terracotta");
  expect(boot()).toEqual(["dark", "terracotta"]);
});

test("quitter le mode Système garde le thème affiché ; y revenir relit l'ordinateur", async () => {
  vi.useFakeTimers();
  try {
    const theme = await start();
    theme.follow(false);
    expect(theme.choice).toBe("light");
    // Pendant qu'un thème est imposé, la page ne sait rien du système.
    setSystem(true);
    expect(theme.scheme).toBe("light");
    theme.follow(true);
    expect(dressWindow).toHaveBeenLastCalledWith(PIXEL, null);
    await vi.advanceTimersByTimeAsync(500);
    expect(theme.scheme).toBe("dark");
  } finally {
    vi.useRealTimers();
  }
});

test("Ctrl+Maj+L passe d'un côté à l'autre, et rend la main au système au second appui", async () => {
  const theme = await start();
  theme.pick("one-dark");
  theme.toggle();
  expect([theme.choice, theme.current]).toEqual(["dark", "one-dark"]);
  theme.toggle();
  expect([theme.choice, theme.current]).toEqual(["system", DEFAULTS.light]);
  theme.follow(false);
  theme.toggle();
  theme.toggle();
  expect(theme.choice).toBe("light");
});

test("une valeur inconnue, du mauvais côté ou piégée retombe sur le défaut", async () => {
  for (const [scheme, light, dark] of [
    ["sepia", "turquoise", ""],
    ["{}", "one-dark", "papier"],
    ["", "constructor", "__proto__"],
  ] as const) {
    localStorage.setItem("color-scheme", scheme);
    localStorage.setItem("theme-light", light);
    localStorage.setItem("theme-dark", dark);
    const theme = await start();
    expect(theme.choice).toBe("system");
    expect(theme.favourites).toEqual(DEFAULTS);
    expect(root.dataset.theme).toBe(DEFAULTS.light);
    expect(boot()[0]).toBe("light");
  }
});

test("l'ancien réglage clair ou sombre est repris tel quel", async () => {
  localStorage.setItem("color-scheme", "dark");
  expect(boot()[0]).toBe("dark");
  expect((await start()).current).toBe(DEFAULTS.dark);
  expect(dressWindow).toHaveBeenLastCalledWith(PIXEL, "dark");
});

test("le choix ne s'écrit que dans le stockage de la page", async () => {
  const theme = await start();
  theme.follow(false);
  theme.pick("foret");
  expect(Object.keys(localStorage).sort()).toEqual(["color-scheme", "theme-dark"]);
});
