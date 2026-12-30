import { beforeEach, expect, test, vi } from "vitest";

import { NoteSession } from "../src/lib/session.svelte";
import type { Note, Saved } from "../src/lib/types";

const note = (body: string, updated = "2026-01-01T00:00:00Z"): Note => ({
  meta: { id: "A", title: "T", created: "2026-01-01T00:00:00Z", updated },
  body,
});

/** Un disque dont on décide quand il répond. */
function setup() {
  const calls: { base: Note | null; edited: Note; answer: (saved: Saved) => void; fail: (e: Error) => void }[] = [];
  const hooks = {
    save: (base: Note | null, edited: Note) =>
      new Promise<Saved>((answer, fail) => void calls.push({ base, edited, answer, fail })),
    changed: vi.fn(),
    saved: vi.fn(),
    conflicted: vi.fn(),
    failed: vi.fn(),
  };
  const origin = note("un");
  const session = new NoteSession(origin, origin, hooks);
  let text = "un";
  session.pull = () => text;
  const type = (next: string) => {
    text = next;
    session.touch();
  };
  return { calls, hooks, session, origin, type };
}

beforeEach(() => void vi.useFakeTimers());

test("une rafale de frappes ne fait qu'un enregistrement", async () => {
  const { calls, session, type, origin } = setup();
  type("u");
  type("un d");
  type("un deux");
  await vi.advanceTimersByTimeAsync(700);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.base).toBe(origin);
  calls[0]!.answer({ note: note("un deux", "2026-01-02T00:00:00Z"), conflict: false });
  await vi.advanceTimersByTimeAsync(0);
  expect(session.status).toBe("saved");
  expect(session.revision).toBe(0);
});

test("ce qu'on tape pendant l'enregistrement est gardé et enregistré ensuite", async () => {
  const { calls, session, type } = setup();
  type("deux");
  await vi.advanceTimersByTimeAsync(700);
  type("deux trois");
  const onDisk = note("deux", "2026-01-02T00:00:00Z");
  calls[0]!.answer({ note: onDisk, conflict: false });
  await vi.advanceTimersByTimeAsync(700);
  expect(calls).toHaveLength(2);
  expect(calls[1]!.base).toBe(onDisk);
  expect(calls[1]!.edited.body).toBe("deux trois");
  expect(session.revision).toBe(0);
});

test("un apport d'un autre PC recharge l'éditeur, sauf si on écrit encore", async () => {
  const { calls, session, type } = setup();
  type("deux");
  await vi.advanceTimersByTimeAsync(700);
  type("deux trois");
  calls[0]!.answer({ note: note("deux + ailleurs"), conflict: false });
  await vi.advanceTimersByTimeAsync(700);
  expect(session.revision).toBe(0);
  expect(calls[1]!.base!.body).toBe("deux");
  calls[1]!.answer({ note: note("deux trois + ailleurs"), conflict: false });
  await vi.advanceTimersByTimeAsync(0);
  expect(session.revision).toBe(1);
  expect(session.draft.body).toBe("deux trois + ailleurs");
});

test("un conflit fait continuer dans la copie", async () => {
  const { calls, session, type, hooks } = setup();
  type("deux");
  await vi.advanceTimersByTimeAsync(700);
  const copy = note("deux");
  copy.meta.id = "B";
  calls[0]!.answer({ note: copy, conflict: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(session.id).toBe("B");
  expect(hooks.conflicted).toHaveBeenCalledWith(session, "A");
});

test("après un échec, le texte reste et l'essai suivant l'envoie", async () => {
  const { calls, session, type } = setup();
  type("deux");
  await vi.advanceTimersByTimeAsync(700);
  calls[0]!.fail(new Error("disque plein"));
  await vi.advanceTimersByTimeAsync(0);
  expect(session.status).toBe("error");
  expect(session.dirty).toBe(true);
  await vi.advanceTimersByTimeAsync(5000);
  expect(calls[1]!.edited.body).toBe("deux");
});

test("une version du disque ne remplace jamais un texte non enregistré", () => {
  const { session, type } = setup();
  type("deux");
  session.adopt(note("disque"));
  session.collect();
  expect(session.draft.body).toBe("deux");
});
