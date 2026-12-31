import { beforeEach, expect, test, vi } from "vitest";

const steps: string[] = [];
let version: string | null = "2.0.0";
let saved = [true, true];
let refusal: string | null = null;

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));
vi.mock("../src/lib/api", () => ({
  api: {
    newerVersion: async () => {
      if (refusal) throw refusal;
      return version;
    },
    downloadUpdate: async (progress: (percent: number) => void) => {
      progress(40);
      steps.push("télécharge");
    },
    installUpdate: async () => {
      steps.push("installe");
      if (refusal) throw refusal;
    },
  },
}));
vi.mock("../src/lib/store.svelte", () => ({
  store: {
    say: (text: string) => steps.push(text),
    flushAll: async () => {
      steps.push("enregistre");
      return saved.shift();
    },
    sendRest: async () => void steps.push("envoie"),
  },
}));

const { updates } = await import("../src/lib/update.svelte");

beforeEach(() => {
  steps.length = 0;
  version = "2.0.0";
  saved = [true, true];
  refusal = null;
  updates.stage = { at: "idle" };
});

test("au démarrage, seule une nouveauté se dit", async () => {
  version = null;
  await updates.check(true);
  refusal = "injoignable";
  await updates.check(true);
  expect(steps).toEqual([]);
  expect(updates.stage.at).toBe("idle");
  await updates.check(false);
  expect(updates.stage).toEqual({ at: "failed", version: null, reason: "injoignable" });
  refusal = null;
  await updates.check(false);
  expect(updates.stage.at).toBe("current");
  version = "2.0.0";
  await updates.check(true);
  expect(steps).toEqual(["La version 2.0.0 est disponible"]);
});

test("les notes sont enregistrées avant et après l'envoi, puis l'installeur prend la suite", async () => {
  await updates.check(false);
  await updates.install();
  expect(steps).toEqual(["télécharge", "enregistre", "envoie", "enregistre", "installe"]);
  expect(updates.stage).toEqual({ at: "installing", version: "2.0.0" });
});

test("une note qui ne s'enregistre pas retient l'installation", async () => {
  for (const answers of [[false], [true, false]]) {
    steps.length = 0;
    saved = answers;
    updates.stage = { at: "ready", version: "2.0.0" };
    await updates.install();
    expect(steps).not.toContain("installe");
    expect(updates.stage).toMatchObject({ at: "failed", version: "2.0.0" });
  }
});

test("un refus d'installer se dit, et se réessaie", async () => {
  await updates.check(false);
  refusal = "le système n'a pas autorisé l'installation";
  await updates.install();
  expect(updates.stage).toEqual({ at: "failed", version: "2.0.0", reason: refusal });
  refusal = null;
  saved = [true, true];
  await updates.install();
  expect(updates.stage.at).toBe("installing");
});
