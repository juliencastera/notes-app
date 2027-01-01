import { expect, test } from "vitest";

import { createRichEditor } from "../src/lib/editor/rich";
import type { EditorEvents } from "../src/lib/editor/types";

const nothing = () => undefined;
const events: EditorEvents = {
  changed: nothing,
  active: nothing,
  mention: nothing,
  table: nothing,
  mentionKey: () => false,
  openLink: nothing,
  editTokens: nothing,
  images: nothing,
  blankPaste: nothing,
  found: nothing,
};
// Absent de jsdom, qui ne met rien en page.
Element.prototype.scrollIntoView = nothing;
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();

const SOURCE = `Avant.

- [ ] un
    - [ ] un bis

  suite
- [x] deux

1. [ ] trois
2. [ ] quatre

- [ ] <b>cinq</b>
- [ ] six
`;

test("aller à un todo mène à son élément, pas au début de sa liste", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const editor = createRichEditor(host, SOURCE, events, (src) => src)!;
  const at = (text: string) => {
    editor.reveal(SOURCE.split("\n").slice(0, SOURCE.split("\n").findIndex((line) => line.includes(text))).join("\n").length + 1);
    const area = document.activeElement;
    if (area instanceof HTMLTextAreaElement) return area.value.slice(area.selectionStart).split("\n")[0];
    const { anchorNode } = document.getSelection()!;
    return anchorNode?.textContent;
  };
  expect(["un", "un bis", "suite", "deux", "trois", "quatre", "cinq", "six"].map(at)).toEqual([
    "un",
    "un bis",
    "un bis",
    "deux",
    "trois",
    "quatre",
    "- [ ] <b>cinq</b>",
    "- [ ] six",
  ]);
  editor.destroy();
});
