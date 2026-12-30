import { Editor } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { afterEach, expect, test, vi } from "vitest";

import { keepReminder, tokenChips } from "../src/lib/editor/chips";
import { richExtensions } from "../src/lib/editor/extensions";
import { LosslessDocument } from "../src/lib/editor/lossless";

const TODO = "- [ ] Test due:2026-12-30T22:45 remind:-0m";
const HIDDEN = " due:2026-12-30T22:45 remind:-0m";
// Absent de jsdom ; ProseMirror en crée un pour coller du HTML.
vi.stubGlobal("ClipboardEvent", class extends Event {});

let editor: Editor;
afterEach(() => editor.destroy());

function open(source: string) {
  const extensions = [...richExtensions(), tokenChips(() => undefined)];
  const element = document.body.appendChild(document.createElement("div"));
  editor = new Editor({ element, extensions });
  const lossless = new LosslessDocument(new MarkdownManager({ extensions }), editor.schema);
  editor.chain().setMeta("addToHistory", false).setContent(lossless.parse(source)!).run();
  return () => lossless.serialize(editor.state.doc).markdown.trim();
}

function find(text: string): number {
  let found = -1;
  editor.state.doc.descendants((node, at) => {
    if (found < 0 && node.isText && node.text!.includes(text)) found = at + node.text!.indexOf(text);
  });
  return found;
}

const press = (key: string) =>
  editor.view.someProp("handleKeyDown", (handle) => handle(editor.view, new KeyboardEvent("keydown", { key })));
/** Comme le navigateur : `beforeinput`, puis l'insertion si personne ne l'a faite. */
function type(text: string) {
  for (const data of text) {
    const event = new InputEvent("beforeinput", { data, inputType: "insertText", cancelable: true, bubbles: true });
    if (editor.view.dom.dispatchEvent(event)) editor.view.dispatch(editor.state.tr.insertText(data));
  }
}
const chips = () => [...editor.view.dom.querySelectorAll(".chip")].map((chip) => chip.textContent);
const shown = () => {
  const copy = editor.view.dom.cloneNode(true) as HTMLElement;
  for (const hidden of copy.querySelectorAll(".token-source, .chip, label")) hidden.remove();
  return copy.textContent;
};

test("ni le curseur ni la sélection ne dévoilent le jeton", () => {
  open(TODO);
  expect(editor.view.dom.querySelector("label")!.textContent).toBe("Terminé : Test");
  const start = find("Test");
  const end = start + 4 + HIDDEN.length;
  for (let at = start; at <= end; at++) {
    editor.commands.setTextSelection(at);
    expect(shown()).toBe("Test");
    expect(editor.state.selection.head).toBe(Math.min(at, start + 4));
  }
  editor.commands.setTextSelection({ from: start, to: end });
  expect(shown()).toBe("Test");
  expect(chips()).toHaveLength(2);
  expect(editor.view.dom.querySelectorAll(".chip.chosen")).toHaveLength(2);
});

test("une sélection prend les pastilles entières", () => {
  open(TODO);
  const start = find("Test");
  editor.commands.setTextSelection({ from: start, to: start + 12 });
  expect(editor.state.selection.to).toBe(start + 4 + " due:2026-12-30T22:45".length);
});

test("écrire au bout du todo, puis à la ligne", () => {
  const markdown = open(TODO);
  editor.commands.setTextSelection(find("Test") + 4 + HIDDEN.length);
  type(" fini");
  expect(markdown()).toBe(TODO.replace("Test", "Test fini"));
  press("Enter");
  type("suite");
  expect(markdown()).toBe(`${TODO.replace("Test", "Test fini")}\n- [ ] suite`);
});

test("écrire devant un jeton en tête de ligne", () => {
  const markdown = open("- [ ] due:2027-01-05");
  editor.commands.setTextSelection(find("due"));
  type("Pain");
  expect(markdown()).toBe("- [ ] Pain due:2027-01-05");
});

test("Suppr et Retour arrière retirent une pastille d'un bloc", () => {
  const markdown = open(`${TODO} lait`);
  editor.commands.setTextSelection(find("Test") + 4);
  press("Delete");
  expect(markdown()).toBe("- [ ] Test remind:-0m lait");
  editor.commands.setTextSelection(find("lait"));
  press("Backspace");
  expect(markdown()).toBe("- [ ] Test lait");
  editor.commands.undo();
  editor.commands.undo();
  expect(markdown()).toBe(`${TODO} lait`);
});

test("les flèches passent par-dessus", () => {
  open(`${TODO} lait\n- [ ] autre due:2027-01-05\n- [ ] fin`);
  const start = find("Test") + 4;
  editor.commands.setTextSelection(start);
  press("ArrowRight");
  expect(editor.state.selection.head).toBe(find("lait"));
  press("ArrowLeft");
  expect(editor.state.selection.head).toBe(start);
  editor.commands.setTextSelection(find("autre") + 5);
  press("ArrowRight");
  expect(editor.state.selection.head).toBe(find("fin"));
});

test("un jeton écrit à la main reste en clair jusqu'à l'espace", () => {
  const markdown = open("- [ ] Pain");
  editor.commands.setTextSelection(find("Pain") + 4);
  type(" due:2027-01-05T09:30");
  expect(shown()).toBe("Pain due:2027-01-05T09:30");
  type(" ");
  expect(chips()).toHaveLength(1);
  type("bio");
  expect(markdown()).toBe("- [ ] Pain due:2027-01-05T09:30 bio");
});

test("copier puis coller garde l'échéance et le rappel", () => {
  const markdown = open(`${TODO}\n\nfin\n\n- [ ] vide`);
  const from = find("Test");
  editor.commands.setTextSelection({ from, to: from + 4 + HIDDEN.length });
  const { dom, text } = editor.view.serializeForClipboard(editor.state.selection.content());
  expect(text).toBe(`Test${HIDDEN}`);
  // À la suite d'une ligne ordinaire, qui devient un todo.
  editor.commands.setTextSelection(find("fin") + 3);
  editor.commands.insertContent(" ");
  editor.view.pasteHTML(dom.innerHTML);
  keepReminder(editor);
  expect(markdown()).toContain(`- [ ] fin Test${HIDDEN}`);
  expect(shown()).not.toContain("remind");
  // Dans un autre todo.
  editor.commands.setTextSelection({ from: find("vide"), to: find("vide") + 4 });
  editor.view.pasteHTML(dom.innerHTML);
  keepReminder(editor);
  expect(markdown().match(/- \[ \] (fin )?Test due:2026-12-30T22:45 remind:-0m/g)).toHaveLength(3);
});

test("une adresse tapée devient un lien, un nom de fichier non", () => {
  const markdown = open("Voir");
  editor.commands.setTextSelection(5);
  type(" https://exemple.fr/a et notes.md ou exemple.fr ");
  expect([...editor.view.dom.querySelectorAll("a")].map((link) => link.textContent)).toEqual(["https://exemple.fr/a"]);
  expect(markdown()).toBe("Voir https://exemple.fr/a et notes.md ou exemple.fr");
});
