import { EditorView } from "@codemirror/view";
import { expect, test } from "vitest";

import { createSourceEditor } from "../src/lib/editor/source";
import type { EditorEvents } from "../src/lib/editor/types";

// Absent de jsdom, qui ne met rien en page.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;

/** Tape comme le ferait le clavier : chaque caractère passe d'abord par les aides à la frappe. */
function type(view: EditorView, text: string): void {
  for (const char of text) {
    const { from, to } = view.state.selection.main;
    const insert = () => view.state.update({ changes: { from, to, insert: char }, selection: { anchor: from + 1 }, userEvent: "input.type" });
    if (!view.state.facet(EditorView.inputHandler).some((handler) => handler(view, from, to, char, insert))) view.dispatch(insert());
  }
}

test("en Markdown, aucune balise ne se ferme toute seule", () => {
  const text = "<div>brut</div>";
  const host = document.body.appendChild(document.createElement("div"));
  const events = new Proxy({}, { get: () => () => false }) as EditorEvents;
  const note = createSourceEditor(host, "", events);
  type(EditorView.findFromDOM(host.querySelector(".cm-editor")!)!, text);
  expect(note.body()).toBe(text);
  note.destroy();
});
