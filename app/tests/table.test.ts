import { Editor } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { DOMParser as ProseMirrorParser } from "@tiptap/pm/model";
import { afterEach, expect, test } from "vitest";

import { richExtensions } from "../src/lib/editor/extensions";
import { LosslessDocument } from "../src/lib/editor/lossless";
import { blankTable, editTable, insertTable, tableState, unmerge } from "../src/lib/editor/table";
import type { TableAction } from "../src/lib/editor/types";

let editor: Editor;
afterEach(() => editor.destroy());

function open(source: string) {
  const extensions = richExtensions();
  editor = new Editor({ extensions });
  const lossless = new LosslessDocument(new MarkdownManager({ extensions }), editor.schema);
  editor.chain().setMeta("addToHistory", false).setContent(lossless.parse(source)!).run();
  return () => lossless.serialize(editor.state.doc).markdown.trim();
}

function cursorIn(text: string) {
  editor.state.doc.descendants((node, at) => {
    if (node.isText && node.text!.includes(text)) editor.commands.setTextSelection(at + node.text!.indexOf(text));
  });
}

const press = (key: string, shiftKey = false) =>
  editor.view.someProp("handleKeyDown", (handle) => handle(editor.view, new KeyboardEvent("keydown", { key, shiftKey })));

const SOURCE = "| Nom | Prix |\n| --- | ---: |\n| Pain | 2 |\n| Lait | 1 |";

test("insérer, remplir au clavier, sortir", () => {
  const markdown = open("avant\n");
  editor.commands.setTextSelection(6);
  insertTable(editor, 2, 2);
  for (const [text, key] of [["Nom", "Tab"], ["Prix", "Tab"], ["Pain", "Tab"], ["2", "Tab"], ["Lait", "Tab"], ["1", "Enter"]] as const) {
    editor.commands.insertContent(text);
    press(key);
  }
  expect(tableState(editor)).toMatchObject({ rows: 4, columns: 2, row: [3, 4], column: [1, 2] });
  press("Enter");
  editor.commands.insertContent("après");
  expect(markdown()).toBe("avant\n\n| Nom | Prix |\n| --- | --- |\n| Pain | 2 |\n| Lait | 1 |\n\naprès");
});

test("le tableau prend la place d'un paragraphe vide, jamais celle d'une liste", () => {
  const markdown = open("- a\n- b\n");
  cursorIn("a");
  insertTable(editor, 2, 1);
  editor.commands.insertContent("x");
  expect(markdown()).toBe("- a\n- b\n\n| x |\n| --- |\n| |");
});

const cases: [TableAction, string, string][] = [
  ["rowAbove", "Lait", "| Nom | Prix |\n| --- | ---: |\n| Pain | 2 |\n| ici | |\n| Lait | 1 |"],
  ["rowBelow", "Pain", "| Nom | Prix |\n| --- | ---: |\n| Pain | 2 |\n| ici | |\n| Lait | 1 |"],
  ["rowEnd", "Nom", "| Nom | Prix |\n| --- | ---: |\n| Pain | 2 |\n| Lait | 1 |\n| ici | |"],
  ["rowUp", "Lait", "| Nom | Prix |\n| --- | ---: |\n| Laitici | 1 |\n| Pain | 2 |"],
  ["rowDown", "Pain", "| Nom | Prix |\n| --- | ---: |\n| Lait | 1 |\n| Painici | 2 |"],
  ["rowDelete", "Pain", "| Nom | Prix |\n| --- | ---: |\n| Laitici | 1 |"],
  ["rowDelete", "Nom", "| Painici | 2 |\n| --- | ---: |\n| Lait | 1 |"],
  ["columnBefore", "Pain", "| | Nom | Prix |\n| --- | --- | ---: |\n| ici | Pain | 2 |\n| | Lait | 1 |"],
  ["columnAfter", "Pain", "| Nom | | Prix |\n| --- | --- | ---: |\n| Pain | ici | 2 |\n| Lait | | 1 |"],
  ["columnEnd", "Pain", "| Nom | Prix | ici |\n| --- | ---: | --- |\n| Pain | 2 | |\n| Lait | 1 | |"],
  ["columnRight", "Pain", "| Prix | Nom |\n| ---: | --- |\n| 2 | Painici |\n| 1 | Lait |"],
  ["columnLeft", "Prix", "| Prixici | Nom |\n| ---: | --- |\n| 2 | Pain |\n| 1 | Lait |"],
  ["columnDelete", "Prix", "| Nomici |\n| --- |\n| Pain |\n| Lait |"],
  ["center", "Pain", "| Nom | Prix |\n| :---: | ---: |\n| Painici | 2 |\n| Lait | 1 |"],
  ["left", "Prix", "| Nom | Prixici |\n| --- | --- |\n| Pain | 2 |\n| Lait | 1 |"],
  ["delete", "Pain", "ici"],
];
test.each(cases)("%s depuis « %s »", (action, from, expected) => {
  const markdown = open(`${SOURCE}\n`);
  cursorIn(from);
  editTable(editor, action);
  const { $from } = editor.state.selection;
  editor.commands.insertContentAt($from.end(), "ici");
  expect(markdown()).toBe(expected);
  while (editor.can().undo()) editor.commands.undo();
  expect(markdown()).toBe(SOURCE);
});

test("plusieurs lignes ou colonnes à la fois", () => {
  const markdown = open(`${SOURCE}\n`);
  const select = (from: string, to: string) => {
    const at: Record<string, number> = {};
    editor.state.doc.descendants((node, position) => {
      if (node.type.spec.tableRole?.includes("cell")) at[node.textContent] = position;
    });
    editor.commands.setCellSelection({ anchorCell: at[from]!, headCell: at[to]! });
  };
  select("Pain", "1");
  editTable(editor, "center");
  expect(markdown()).toContain("| :---: | :---: |");
  select("Pain", "1");
  editTable(editor, "rowDelete");
  expect(markdown()).toBe("| Nom | Prix |\n| :---: | :---: |");
  select("Nom", "Prix");
  editTable(editor, "columnDelete");
  expect(markdown()).toBe("");
});

test.each(["--- ", "# ", "- ", "1. ", "> ", "[ ] ", "``` "])("taper « %s» dans une cellule reste du texte", (typed) => {
  const markdown = open(`${SOURCE}\n`);
  cursorIn("Lait");
  for (const letter of typed) {
    const { from, to } = editor.state.selection;
    if (!editor.view.someProp("handleTextInput", (handle) => handle(editor.view, from, to, letter, () => editor.state.tr)))
      editor.view.dispatch(editor.state.tr.insertText(letter));
  }
  expect(editor.state.doc.firstChild!.childCount).toBe(3);
  expect(editor.state.doc.firstChild!.textContent).toContain("Lait1");
  expect(markdown().split("\n").slice(0, 3).join("\n")).toBe(SOURCE.split("\n").slice(0, 3).join("\n"));
});

test("modifier une cellule ne réécrit que sa ligne", () => {
  const markdown = open(`${SOURCE}\n`);
  cursorIn("Lait");
  editor.commands.insertContent("Un très long ");
  expect(markdown().split("\n").filter((line) => !SOURCE.includes(line))).toHaveLength(1);
});

test("une cellule de plusieurs lignes, et une barre dans le texte", () => {
  const markdown = open("| a |\n| --- |\n| un<br>deux |\n");
  expect(editor.state.doc.firstChild!.type.name).toBe("table");
  cursorIn("deux");
  editor.commands.insertContent("x | y ");
  expect(markdown()).toBe("| a |\n| --- |\n| un<br>x \\| y deux |");
  const again = open(`${markdown()}\n`);
  expect(editor.state.doc.textContent).toContain("x | y deux");
  expect(again()).toContain("x \\| y deux");
});

test("une cellule n'accepte ni liste ni titre", () => {
  const markdown = open(`${SOURCE}\n`);
  cursorIn("Pain");
  editor.chain().toggleBulletList().run();
  editor.chain().toggleHeading({ level: 1 }).run();
  expect(markdown()).toBe(SOURCE);
});

test("cellules fusionnées collées depuis un tableur", () => {
  const html = unmerge(
    '<table><tr><td colspan="2">Total</td><td>x</td></tr><tr><td rowspan="2">A</td><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>',
  );
  const markdown = open("\n");
  const holder = document.createElement("div");
  holder.innerHTML = html;
  const slice = ProseMirrorParser.fromSchema(editor.schema).parseSlice(holder);
  editor.view.dispatch(editor.state.tr.replaceSelection(slice));
  expect(markdown()).toBe("| Total | | x |\n| --- | --- | --- |\n| A | 1 | 2 |\n| | 3 | 4 |");
});

test("le tableau vide du mode Markdown s'ouvre en texte riche", () => {
  open(`${blankTable(3, 2)}\n`);
  expect(editor.state.doc.firstChild!.type.name).toBe("table");
  expect(editor.state.doc.firstChild!.childCount).toBe(3);
});
