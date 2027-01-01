import { expect, test } from "vitest";

import { createRichEditor } from "../src/lib/editor/rich";
import { createSourceEditor } from "../src/lib/editor/source";
import type { EditorEvents } from "../src/lib/editor/types";

// Absent de jsdom, qui ne met rien en page.
document.elementFromPoint = () => null;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const create = { Texte: createRichEditor, Markdown: createSourceEditor };

test.each(["Texte", "Markdown"] as const)("une image collée arrive à la note, même annoncée vide par Linux (%s)", (mode) => {
  const seen: string[] = [];
  const handlers: Partial<EditorEvents> = {
    images: (files) => void seen.push(...files.map(({ name }) => name)),
    blankPaste: () => void seen.push("à lire"),
  };
  const events = new Proxy(handlers, { get: (own, name) => own[name as keyof EditorEvents] ?? (() => false) }) as EditorEvents;
  const host = document.body.appendChild(document.createElement("div"));
  const note = create[mode](host, "avant", events, (src) => src)!;
  const paste = (types: string[], files: File[], text = "") => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { types, files, items: [], getData: (type: string) => (type === "text/plain" ? text : "") } });
    host.querySelector("[contenteditable=true]")!.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(paste(["Files"], [new File(["x"], "photo.png", { type: "image/png" })])).toBe(true);
  // Laissé au moteur web, ce collage écrirait dans la note une adresse `blob:` qui meurt avec la fenêtre.
  expect(paste([], [])).toBe(true);
  expect(seen).toEqual(["photo.png", "à lire"]);
  expect(note.body().trim()).toBe("avant");
  // Le texte d'un terminal Linux n'est pas annoncé non plus, mais il est là.
  paste([], [], "du texte");
  expect(seen).toHaveLength(2);
  expect(note.body()).toContain("du texte");
  note.destroy();
});

/** Colle du texte brut à la fin de `body`. */
function pasteText(body: string, text: string, shiftKey = false) {
  const host = document.body.appendChild(document.createElement("div"));
  const events = new Proxy({}, { get: () => () => false }) as EditorEvents;
  const note = createRichEditor(host, body, events, (src) => src)!;
  const target = host.querySelector(".tiptap")!;
  if (body) note.place(body.length, body.length, true);
  if (shiftKey) target.dispatchEvent(new KeyboardEvent("keydown", { key: "V", keyCode: 86, ctrlKey: true, shiftKey, bubbles: true }));
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { types: ["text/plain"], files: [], items: [], getData: (type: string) => (type === "text/plain" ? text : "") } });
  target.dispatchEvent(event);
  const [shown, saved] = [[...target.children].map(({ tagName }) => tagName).join(" "), note.body().trim()];
  note.destroy();
  const reopened = createRichEditor(host, `\n${saved}\n`, events, (src) => src)!;
  const again = [...host.querySelector(".tiptap")!.children].map(({ tagName }) => tagName).join(" ");
  reopened.destroy();
  return { shown, saved, again };
}

test.each([
  ["# Titre\n- a\n- b\n1. un\nfin", "H1 UL OL P", "# Titre\n\n- a\n- b\n\n1. un\n\nfin"],
  ["Courses\n- [ ] pain\n- [x] lait\nVoilà", "P UL P", "Courses\n\n- [ ] pain\n- [x] lait\n\nVoilà"],
  ["avant\n```js\n# pas un titre\n\nx\n```\naprès", "P PRE P", "avant\n\n```js\n# pas un titre\n\nx\n```\n\naprès"],
  ["# Titre\ndu <b>gras</b>\n- a", "H1 P UL", "# Titre\n\ndu &lt;b>gras&lt;/b>\n\n- a"],
  ["une ligne\nune autre", "P P", "une ligne\n\nune autre"],
])("du Markdown collé se voit tout de suite comme à la réouverture : %j", (text, shown, saved) => {
  const result = pasteText("", text);
  expect(result.saved).toBe(saved);
  expect(result.shown.replace(/ P$/, "")).toBe(shown.replace(/ P$/, ""));
  expect(result.again.replace(/ P$/, "")).toBe(shown.replace(/ P$/, ""));
});

test("un bout de ligne se colle dans la phrase, et Maj+Ctrl+V garde le texte tel quel", () => {
  expect(pasteText("prix", "- 20 %").saved).toBe("prix- 20 %");
  const raw = pasteText("", "# a\n- b", true);
  expect([raw.shown, raw.again]).toEqual(["P P", "P P"]);
});

test("ce qui suit une note citée n'entre pas dans son lien", () => {
  expect(pasteText("[Cible](01.md)", " et la suite", true).saved).toBe("[Cible](01.md) et la suite");
  expect(pasteText("[Cible](01.md)", " et la suite").saved).toBe("[Cible](01.md) et la suite");
});
