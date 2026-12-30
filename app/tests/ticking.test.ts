import { EditorState } from "@codemirror/state";
import { Editor } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { afterEach, expect, test, vi } from "vitest";

import { tokenChips } from "../src/lib/editor/chips";
import { richExtensions } from "../src/lib/editor/extensions";
import { LosslessDocument } from "../src/lib/editor/lossless";
import { tickedByHand, ticking } from "../src/lib/editor/ticking";
import { apply, complete, reopen } from "../src/lib/ticking";

/** Les mêmes cas que dans crates/core/src/todo.rs. */
const CASES: [source: string, now: string, done: string, next: string | null][] = [
  ["Pain #a", "2027-01-05T10:00", "Pain #a done:2027-01-05T10:00", null],
  [
    "Point every:week due:2027-01-04T09:30 remind:-1h p:1",
    "2027-01-04T10:00",
    "Point due:2027-01-04T09:30 remind:-1h p:1 done:2027-01-04T10:00",
    "Point every:week due:2027-01-11T09:30 remind:-1h p:1",
  ],
  [
    "Point due:2027-01-08 every:day",
    "2027-01-04T10:00",
    "Point due:2027-01-08 done:2027-01-04T10:00",
    "Point due:2027-01-09 every:day",
  ],
  [
    "Point due:2027-01-04 every:week",
    "2027-01-25T10:00",
    "Point due:2027-01-04 done:2027-01-25T10:00",
    "Point due:2027-02-01 every:week",
  ],
  [
    "Loyer due:2027-01-31 remind:2027-01-30T18:00 every:month",
    "2027-01-31T10:00",
    "Loyer due:2027-01-31 remind:2027-01-30T18:00 done:2027-01-31T10:00",
    "Loyer due:2027-02-28 remind:2027-02-27T18:00 every:month",
  ],
];

test("cocher puis décocher", () => {
  for (const [source, now, done, next] of CASES) {
    const ticked = complete(source, now);
    expect(apply(source, ticked.edits)).toBe(done);
    expect(ticked.next && apply(source, ticked.next)).toBe(next);
    expect(complete(done, now)).toEqual({ edits: [], next: null });
    const { edits, born } = reopen(done, next);
    expect(born).toBe(next !== null);
    expect(apply(done, edits).split(" ").sort()).toEqual(source.split(" ").sort());
  }
  for (const above of [null, "Point due:2027-01-12 every:week", "Autre"]) {
    const done = "Point due:2027-01-04 done:2027-01-04T10:00";
    const { edits, born } = reopen(done, above);
    expect([apply(done, edits), born]).toEqual(["Point due:2027-01-04", false]);
  }
});

let editor: Editor | undefined;
afterEach(() => {
  editor?.destroy();
  editor = undefined;
  vi.useRealTimers();
});

function open(source: string) {
  vi.useFakeTimers({ now: new Date(2027, 0, 4, 10, 0), toFake: ["Date"] });
  const extensions = [...richExtensions(), tokenChips(() => undefined), ticking];
  editor = new Editor({ element: document.createElement("div"), extensions });
  const lossless = new LosslessDocument(new MarkdownManager({ extensions }), editor.schema);
  editor.chain().setMeta("addToHistory", false).setContent(lossless.parse(source)!).run();
  return () => lossless.serialize(editor!.state.doc).markdown.trim();
}

/** Comme la case de TipTap. */
function toggle(text: string, checked: boolean) {
  editor!.state.doc.descendants((node, at) => {
    if (node.type.name !== "taskItem" || node.attrs.checked === checked || !node.firstChild!.textContent.startsWith(text)) return;
    // Au-delà du délai qui regroupe deux gestes en une seule annulation.
    vi.setSystemTime(Date.now() + 1000);
    editor!.view.dispatch(editor!.state.tr.setNodeMarkup(at, undefined, { ...node.attrs, checked }));
    return false;
  });
}

test("dans une note : date de fin, décocher, annuler", () => {
  const source = "- [ ] Pain **bio**\n- [ ] Lait";
  const markdown = open(source);
  toggle("Pain", true);
  expect(markdown()).toBe("- [x] Pain **bio** done:2027-01-04T10:00\n- [ ] Lait");
  toggle("Pain", false);
  expect(markdown()).toBe(source);
  toggle("Lait", true);
  editor!.commands.undo();
  editor!.commands.undo();
  editor!.commands.undo();
  expect(markdown()).toBe(source);
  editor!.commands.redo();
  expect(markdown()).toBe("- [x] Pain **bio** done:2027-01-04T10:00\n- [ ] Lait");
});

test("dans une note : un todo répété laisse la place au suivant, au-dessus", () => {
  const source = "- [ ] avant\n- [ ] Point due:2027-01-04 every:week\n  - [ ] sous-point";
  const markdown = open(source);
  toggle("Point", true);
  expect(markdown()).toBe(
    "- [ ] avant\n- [ ] Point due:2027-01-11 every:week\n- [x] Point due:2027-01-04 done:2027-01-04T10:00\n  - [ ] sous-point",
  );
  toggle("Point", false);
  expect(markdown()).toBe(source);
});

test("en Markdown, en tapant dans la case", () => {
  vi.useFakeTimers({ now: new Date(2027, 0, 4, 10, 0), toFake: ["Date"] });
  const source = "a\n- [ ] Point due:2027-01-04 every:day\nb";
  let state = EditorState.create({ doc: source, extensions: tickedByHand });
  const type = (insert: string) => {
    const from = state.doc.toString().search(/\[.\] Point due:2027-01-04/) + 1;
    state = state.update({ changes: { from, to: from + 1, insert }, userEvent: "input.type" }).state;
    return state.doc.toString();
  };
  expect(type("x")).toBe(
    "a\n- [ ] Point due:2027-01-05 every:day\n- [x] Point due:2027-01-04 done:2027-01-04T10:00\nb",
  );
  expect(type(" ")).toBe(source);
  const elsewhere = state.update({ changes: { from: 0, insert: "x" }, userEvent: "input.type" }).state;
  expect(elsewhere.doc.toString()).toBe(`x${source}`);
});
