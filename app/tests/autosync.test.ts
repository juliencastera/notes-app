import { beforeEach, expect, test, vi } from "vitest";

import { AutoSync, type Outcome } from "../src/lib/autosync";

function setup(watched = true) {
  let outcome: Outcome = "ok";
  const run = vi.fn(async () => outcome);
  return { run, auto: new AutoSync(run, () => watched), answer: (next: Outcome) => (outcome = next) };
}

const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

beforeEach(() => void vi.useFakeTimers());

test("synchronise une minute après la dernière frappe, et toutes les dix minutes si on écrit sans s'arrêter", async () => {
  const { run, auto } = setup();
  for (let i = 0; i < 10; i++) {
    auto.changed();
    await pass(30);
  }
  expect(run).toHaveBeenCalledTimes(0);
  await pass(29);
  expect(run).toHaveBeenCalledTimes(0);
  await pass(1);
  expect(run).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 21; i++) {
    auto.changed();
    await pass(30);
  }
  expect(run).toHaveBeenCalledTimes(2);
});

test("pendant qu'on écrit, ni le serveur ni un aller-retour dans la fenêtre ne font envoyer", async () => {
  const { run, auto } = setup();
  await auto.now();
  await pass(20);
  auto.changed();
  await pass(5);
  auto.news();
  auto.soon();
  await pass(54);
  expect(run).toHaveBeenCalledTimes(1);
  await pass(1);
  expect(run).toHaveBeenCalledTimes(2);
  auto.news();
  await pass(0);
  expect(run).toHaveBeenCalledTimes(3);
});

test("au réveil du PC, ce qui attendait part sans attendre le minuteur", async () => {
  const { run, auto } = setup();
  auto.changed();
  vi.setSystemTime(Date.now() + 3600_000);
  auto.soon();
  await pass(0);
  expect(run).toHaveBeenCalledTimes(1);
});

test("cherche des nouveautés, moins souvent en arrière-plan", async () => {
  for (const [watched, times] of [
    [true, 6],
    [false, 2],
  ] as const) {
    const { run, auto } = setup(watched);
    await auto.now();
    await pass(301);
    expect(run).toHaveBeenCalledTimes(times);
  }
});

test("hors ligne, espace les essais même si on écrit, puis repart dès le retour du réseau", async () => {
  const { run, auto, answer } = setup();
  answer("failed");
  await auto.now();
  auto.changed();
  await pass(12);
  expect(run).toHaveBeenCalledTimes(1);
  await pass(4);
  expect(run).toHaveBeenCalledTimes(2);
  await pass(50);
  expect(run).toHaveBeenCalledTimes(2);
  answer("ok");
  auto.soon();
  await pass(0);
  expect(run).toHaveBeenCalledTimes(3);
  auto.soon();
  await pass(0);
  expect(run).toHaveBeenCalledTimes(3);
});

test("sans dépôt distant, ne se relance que pour une modification", async () => {
  const { run, auto, answer } = setup();
  answer("local");
  await auto.now();
  await pass(3600);
  expect(run).toHaveBeenCalledTimes(1);
  auto.changed();
  await pass(61);
  expect(run).toHaveBeenCalledTimes(2);
});

test("une modification faite pendant une synchro en prévoit une autre", async () => {
  let finish = (_: Outcome) => {};
  const run = vi.fn(() => new Promise<Outcome>((resolve) => (finish = resolve)));
  const auto = new AutoSync(run, () => true);
  void auto.now();
  void auto.now();
  auto.changed();
  await pass(2);
  finish("ok");
  await pass(59);
  expect(run).toHaveBeenCalledTimes(2);
});
