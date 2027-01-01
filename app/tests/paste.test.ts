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
