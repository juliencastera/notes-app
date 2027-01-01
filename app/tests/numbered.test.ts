import { expect, test, vi } from "vitest";

import { createRichEditor } from "../src/lib/editor/rich";
import type { Action, EditorEvents, NoteEditor } from "../src/lib/editor/types";

// jsdom ne dessine rien : il n'y a jamais rien sous la souris, et rien ne se mesure.
document.elementFromPoint = () => null;
const nowhere = new DOMRect();
Range.prototype.getClientRects = () => [nowhere] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => nowhere;

function open(source: string) {
  vi.useFakeTimers({ now: new Date(2027, 0, 4, 10, 0), toFake: ["Date"] });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  let active: ReadonlySet<Action> = new Set();
  const handlers: Partial<EditorEvents> = { active: (actions) => void (active = actions) };
  const events = new Proxy(handlers, { get: (own, name) => own[name as keyof EditorEvents] ?? (() => false) }) as EditorEvents;
  const note = createRichEditor(host, source, events, (src) => src)!;
  const boxes = () => [...host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
  /** Le curseur au début de la ligne donnée, comptée depuis 0. */
  const at = (line: number) => note.reveal(source.split("\n").slice(0, line).join("\n").length + (line ? 1 : 0));
  const key = (name: string, shiftKey = false) => {
    const target = host.querySelector(".tiptap")!;
    return !target.dispatchEvent(new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true }));
  };
  const markdown = () => note.body().trim();
  return { host, note, boxes, at, key, markdown, active: async () => (await Promise.resolve(), active) };
}

const run = ({ note }: { note: NoteEditor }, ...actions: Action[]) => actions.forEach((action) => note.run(action));

test("une case par todo numéroté, sans les crochets dans le texte", () => {
  const { host, boxes } = open("1. [ ] un\n2. [x] deux #a\n3. trois");
  expect(boxes().map((box) => [box.checked, box.getAttribute("aria-label")])).toEqual([
    [false, "Terminé : un"],
    [true, "Terminé : deux #a"],
  ]);
  expect(host.querySelectorAll("ol > li")).toHaveLength(3);
  expect(host.textContent).not.toContain("[");
});

test("cocher ne change que sa ligne et note la date, décocher y revient", () => {
  const source = "1. [ ] un\n2. [ ] deux\n   - détail\n3. trois";
  const { boxes, markdown } = open(source);
  boxes()[1]!.click();
  const ticked = "1. [ ] un\n2. [x] deux done:2027-01-04T10:00\n   - détail\n3. trois";
  expect(markdown()).toBe(ticked);
  boxes()[1]!.click();
  expect(markdown()).toBe(source);
});

test("un todo numéroté qui se répète laisse la place au suivant", () => {
  const { boxes, markdown } = open("1. avant\n2. [ ] Point due:2027-01-04 every:week");
  boxes()[0]!.click();
  const next = "1. avant\n2. [ ] Point due:2027-01-11 every:week\n3. [x] Point due:2027-01-04 done:2027-01-04T10:00";
  expect(markdown()).toBe(next);
  boxes()[1]!.click();
  expect(markdown()).toBe("1. avant\n2. [ ] Point due:2027-01-04 every:week");
});

test("Entrée continue la liste avec une case vide, ou sans case", () => {
  const todo = open("1. [x] un\n2. [x] deux");
  todo.at(1);
  todo.key("Enter");
  expect(todo.boxes().map((box) => box.checked)).toEqual([true, false, true]);
  const plain = open("1. un");
  plain.at(0);
  plain.key("Enter");
  expect(plain.boxes()).toHaveLength(0);
  expect(plain.host.querySelectorAll("ol > li")).toHaveLength(2);
});

test("le bouton Todo met ou enlève la case de la ligne, et garde le numéro", async () => {
  const opened = open("1. un\n2. deux");
  opened.at(1);
  run(opened, "todo");
  expect(opened.markdown()).toBe("1. un\n2. [ ] deux");
  expect([...(await opened.active())].sort()).toEqual(["numbers", "todo"]);
  run(opened, "todo");
  expect(opened.markdown()).toBe("1. un\n2. deux");
});

test("le bouton Numéros garde les cases, les puces les retirent", () => {
  const opened = open("- [ ] un\n- [x] deux");
  opened.at(0);
  run(opened, "numbers");
  expect(opened.markdown()).toBe("1. [ ] un\n2. [x] deux");
  run(opened, "numbers");
  expect(opened.markdown()).toBe("- [ ] un\n- [x] deux");
  run(opened, "numbers", "bullets");
  expect(opened.markdown()).toBe("- un\n- deux");
});

test("un rappel posé sur une ligne numérotée en fait un todo numéroté", () => {
  const { note, at, markdown } = open("1. un\n2. deux");
  at(1);
  note.setTokens({ ...note.tokens(), due: "2027-01-05T09:00" });
  expect(markdown()).toBe("1. un\n2. [ ] deux due:2027-01-05T09:00");
});

test("une case vide reste une case en rouvrant la note", () => {
  for (const source of ["1. [ ] un\n2. [ ]", "1. [ ] un\n2. [ ] \n3. [x] trois"]) {
    const { boxes, markdown } = open(source);
    expect(boxes()).toHaveLength(source.split("\n").length);
    expect(markdown()).toBe(source);
  }
});

test("copier puis coller garde la case", () => {
  const { host } = open("1. [x] un\n2. deux");
  const copied = host.querySelector("ol")!.outerHTML;
  const { host: other, note } = open("");
  note.focus();
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { types: ["text/html"], getData: (type: string) => (type === "text/html" ? copied : ""), items: [], files: [] } });
  other.querySelector(".tiptap")!.dispatchEvent(event);
  expect(note.body().trim()).toBe("1. [x] un\n2. deux");
});

test("Tab et Maj+Tab gardent la case, même dans une liste mêlée", () => {
  const opened = open("1. un\n2. [ ] deux");
  opened.at(1);
  opened.key("Tab");
  expect(opened.markdown()).toBe("1. un\n   1. [ ] deux");
  opened.key("Tab", true);
  expect(opened.markdown()).toBe("1. un\n2. [ ] deux");
});

test("« Tout sélectionner » numérote les todos sans perdre leurs cases, ni numéroter la ligne vide du bas", () => {
  const { host, note, markdown } = open("- [ ] un\n- [x] deux");
  host.querySelector(".tiptap")!.dispatchEvent(new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true }));
  expect(note.selectedText()).toContain("un\ndeux");
  run({ note }, "numbers");
  expect(markdown()).toBe("1. [ ] un\n2. [x] deux");
  run({ note }, "numbers");
  expect(markdown()).toBe("- [ ] un\n- [x] deux");
});

test("le focus vient tout de suite : la frappe qui suit Entrée dans le titre va au texte", () => {
  const { host, note } = open("texte");
  note.focus();
  expect(document.activeElement).toBe(host.querySelector(".tiptap"));
});

test("écrire dans une note faite d'un bloc HTML ou d'un trait garde ce qu'elle contient", () => {
  for (const source of ['<div align="center">a</div>', "---", '<div align="center">a</div>\n\n---']) {
    const begin = open(source);
    begin.note.insertLink("b", "b.md");
    expect(begin.markdown()).toBe(`${source}\n\n[b](b.md)`);

    // Revenir à sa place, ou aller à une ligne, ne choisit pas le bloc non plus.
    const back = open(source);
    back.note.place(0, 0, false);
    back.note.insertLink("b", "b.md");
    expect(back.markdown()).toBe(`${source}\n\n[b](b.md)`);
  }
});
