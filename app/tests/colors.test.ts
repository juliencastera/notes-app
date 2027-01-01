import { beforeEach, expect, test, vi } from "vitest";

import type { Library } from "../src/lib/types";
import { eventually } from "./eventually";

const disk = vi.hoisted(() => ({ colors: {} as Record<string, string>, refuse: false }));

vi.mock("../src/lib/api", () => ({
  api: {
    library: async (): Promise<Library> => ({
      notes: [],
      notebooks: [],
      profiles: [{ slug: "perso", title: "Perso", color: "teal" }],
      problems: [],
      trash: { notes: [], notebooks: [], days: 30 },
      colors: { ...disk.colors },
      keymap: {},
    }),
    todos: async () => [],
    async setTagColor(tag: string, color: string | null) {
      if (disk.refuse) throw new Error("disque plein");
      if (color) disk.colors[tag] = color;
      else delete disk.colors[tag];
    },
  },
}));

const { autoColor, COLORS, colorOf, tagColors } = await import("../src/lib/colors.svelte");
const { tagMenu } = await import("../src/lib/menus");
const { store } = await import("../src/lib/store.svelte");

/** Les pastilles du menu d'un tag. */
const swatches = (tag: string) => tagMenu(tag).flatMap((entry) => (entry !== "line" && "row" in entry ? entry.row : []));

beforeEach(async () => {
  disk.colors = {};
  disk.refuse = false;
  await store.refresh();
});

test("la couleur d'office ne dépend que du nom, sans tenir compte des majuscules ni de la façon d'écrire l'accent", () => {
  expect(autoColor("Accès")).toBe(autoColor("acce\u0300s"));
  const names = ["accès", "infra", "commandes", "flux", "sylius", "sql", "maison", "achats", "santé", "voyage", "idée", "urgent"];
  // Des noms courants ne tombent pas tous sur les mêmes teintes.
  expect(new Set(names.map(autoColor)).size).toBeGreaterThanOrEqual(6);
});

test("un tag suit sa couleur d'office jusqu'à ce qu'on en choisisse une", async () => {
  expect(tagColors.of("infra")).toBe(autoColor("infra"));
  store.setTagColor("infra", "pink");
  expect(tagColors.of("infra")).toBe("pink");
  await eventually(() => expect(disk.colors).toEqual({ infra: "pink" }));
  store.setTagColor("infra", null);
  expect(tagColors.of("infra")).toBe(autoColor("infra"));
  await eventually(() => expect(disk.colors).toEqual({}));
});

test("une couleur refusée par le disque ne reste pas à l'écran", async () => {
  disk.refuse = true;
  store.setTagColor("infra", "pink");
  await eventually(() => expect(tagColors.picked("infra")).toBeNull());
  expect(store.toasts.at(-1)?.text).toContain("Couleur non enregistrée");
});

test("une teinte inconnue ou un tag au nom piégé montrent la couleur d'office", async () => {
  disk.colors = { infra: "turquoise" };
  await store.refresh();
  expect(tagColors.of("infra")).toBe(autoColor("infra"));
  expect(tagColors.of("constructor")).toBe(autoColor("constructor"));
});

test("relire les mêmes couleurs ne redessine rien", async () => {
  store.setTagColor("b", "red");
  store.setTagColor("a", "blue");
  await eventually(() => expect(disk.colors).toEqual({ a: "blue", b: "red" }));
  const before = tagColors.chosen;
  await store.refresh();
  expect(tagColors.chosen).toBe(before);
});

test("le menu d'un tag propose toutes les teintes et coche la sienne", () => {
  expect(swatches("infra").map(({ label }) => label)).toEqual(["Automatique", ...COLORS.map(([, label]) => label)]);
  const checked = () => swatches("infra").filter((item) => item.checked).map(({ label }) => label);
  expect(checked()).toEqual(["Automatique"]);
  swatches("infra").find(({ label }) => label === "Rouge")!.run!();
  expect(checked()).toEqual(["Rouge"]);
});

test("un carnet sans couleur choisie en reçoit une ; sans fiche, aucune", () => {
  expect(colorOf({ slug: "divers", color: null })).toBe(autoColor("divers"));
  expect(colorOf({ slug: "divers", color: "red" })).toBe("red");
  expect(colorOf({})).toBeUndefined();
});
