/** Tableaux : ce que le Markdown sait écrire, et rien d'autre. Première ligne d'en-tête, un alignement par colonne. */
import { type Editor, Extension } from "@tiptap/core";
import { TableCell, TableHeader, TableKit } from "@tiptap/extension-table";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { type EditorState, Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { isInTable, moveTableColumn, moveTableRow, selectedRect } from "@tiptap/pm/tables";

import type { TableAction, TableAlign, TableState } from "./types";

type Cell = { node: ProseMirrorNode; at: number };

/** Les cellules d'un tableau, ligne par ligne, avec leur position dans le document. */
function cellsOf(table: ProseMirrorNode, start: number): Cell[][] {
  const rows: Cell[][] = [];
  table.forEach((row, rowAt) => {
    const cells: Cell[] = [];
    row.forEach((node, at) => void cells.push({ node, at: start + rowAt + 1 + at }));
    rows.push(cells);
  });
  return rows;
}

const alignOf = (rows: Cell[][], column: number): TableAlign | null =>
  rows.map((cells) => cells[column]?.node.attrs.align as TableAlign | null).find(Boolean) ?? null;

/** Une ligne ajoutée, déplacée ou collée prend la forme que le fichier saura garder. */
function tidy(state: EditorState): Transaction | null {
  const { tr, schema } = state;
  state.doc.descendants((table, position) => {
    if (table.type.name !== "table") return !table.isTextblock;
    const rows = cellsOf(table, position + 1);
    rows.forEach((cells, row) => {
      const type = schema.nodes[row ? "tableCell" : "tableHeader"]!;
      cells.forEach(({ node, at }, column) => {
        const align = alignOf(rows, column);
        if (node.type !== type || node.attrs.align !== align) tr.setNodeMarkup(at, type, { ...node.attrs, align });
      });
    });
    return false;
  });
  return tr.docChanged ? tr : null;
}

/** Les cellules fusionnées d'Excel ou d'une page web : le Markdown n'en a pas, on comble avec des cellules vides. */
export function unmerge(html: string): string {
  if (!/\b(?:col|row)span\s*=/i.test(html)) return html;
  const page = new DOMParser().parseFromString(html, "text/html");
  for (const table of page.querySelectorAll("table")) {
    /** Par colonne : lignes encore couvertes par une cellule du dessus. */
    const covered: number[] = [];
    for (const row of table.rows) {
      let column = 0;
      const fill = (before: Element | null) => {
        for (; (covered[column] ?? 0) > 0; column++) {
          covered[column]!--;
          row.insertBefore(page.createElement("td"), before);
        }
      };
      for (const cell of [...row.cells]) {
        fill(cell);
        const { colSpan, rowSpan } = cell;
        cell.removeAttribute("colspan");
        cell.removeAttribute("rowspan");
        for (let i = 0; i < colSpan; i++) covered[column + i] = rowSpan - 1;
        for (let i = 1; i < colSpan; i++) cell.after(page.createElement("td"));
        column += colSpan;
      }
      fill(null);
    }
  }
  return page.body.innerHTML;
}

/** Curseur au bout d'une cellule. `start` ne bouge pas tant qu'on ne modifie que l'intérieur du tableau. */
function goTo(tr: Transaction, start: number, row: number, column: number): Transaction {
  const table = tr.doc.nodeAt(start - 1);
  const cell = table && cellsOf(table, start)[row]?.[column];
  if (cell) tr.setSelection(TextSelection.near(tr.doc.resolve(cell.at + cell.node.nodeSize - 1), -1));
  return tr.scrollIntoView();
}

/** Entrée descend d'une ligne, en ajoute une au bout, et quitte le tableau depuis une dernière ligne vide. */
function enter(editor: Editor): boolean {
  const { state } = editor;
  if (!isInTable(state)) return false;
  const { map, table, tableStart, bottom, left } = selectedRect(state);
  const last = table.child(map.height - 1);
  if (bottom === map.height && map.height > 2 && !last.textContent && !hasImage(last)) {
    const end = tableStart + table.nodeSize - 1;
    return editor.commands.command(({ tr }) => {
      const next = tr.doc.nodeAt(end);
      if (next?.type.name !== "paragraph" || next.childCount) tr.insert(end, state.schema.nodes.paragraph!.create());
      tr.delete(end - 1 - last.nodeSize, end - 1);
      tr.setSelection(TextSelection.create(tr.doc, end - last.nodeSize + 1)).scrollIntoView();
      return true;
    });
  }
  const chain = editor.chain();
  if (bottom === map.height) chain.addRowAfter();
  return chain.command(({ tr }) => !!goTo(tr, tableStart, bottom, left)).run();
}

function hasImage(node: ProseMirrorNode): boolean {
  let found = false;
  node.descendants((child) => void (found ||= child.type.name === "image"));
  return found;
}

const TableShape = Extension.create({
  name: "tableShape",
  priority: 1000,
  addKeyboardShortcuts() {
    return { Enter: () => enter(this.editor) };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: { transformPastedHTML: unmerge },
        appendTransaction: (transactions, _, state) => (transactions.some((tr) => tr.docChanged) ? tidy(state) : null),
      }),
    ];
  },
});

export const tableExtensions = [
  TableKit.configure({ table: { resizable: false }, tableCell: false, tableHeader: false }),
  // Une cellule Markdown tient sur une ligne : ni liste, ni titre, ni tableau dedans.
  TableCell.extend({ content: "paragraph+" }),
  TableHeader.extend({ content: "paragraph+" }),
  TableShape,
];

/** Le tableau où se trouve le curseur. */
export function tableState(editor: Editor): TableState | null {
  if (!isInTable(editor.state)) return null;
  const { map, table, tableStart, top, bottom, left, right } = selectedRect(editor.state);
  const dom = editor.view.nodeDOM(tableStart - 1) as HTMLElement | null;
  const element = dom?.closest("table") ?? dom?.querySelector("table");
  if (!element) return null;
  const align = alignOf(cellsOf(table, tableStart), left) ?? "left";
  return { element, rows: map.height, columns: map.width, row: [top, bottom], column: [left, right], align };
}

/** Insère un tableau vide après le bloc du curseur, ou à sa place s'il est vide. */
export function insertTable(editor: Editor, rows: number, columns: number): void {
  const { $to } = editor.state.selection;
  const block = $to.depth ? $to.node(1) : null;
  const empty = block?.type.name === "paragraph" && !block.childCount;
  const from = $to.depth ? (empty ? $to.before(1) : $to.after(1)) : $to.pos;
  const cells = (type: string) => Array.from({ length: columns }, () => ({ type, content: [{ type: "paragraph" }] }));
  const content = Array.from({ length: rows }, (_, row) => ({
    type: "tableRow",
    content: cells(row ? "tableCell" : "tableHeader"),
  }));
  editor
    .chain()
    .focus()
    .insertContentAt({ from, to: empty ? $to.after(1) : from }, { type: "table", content }, { updateSelection: false })
    .setTextSelection(from + 4)
    .scrollIntoView()
    .run();
}

export function editTable(editor: Editor, action: TableAction): void {
  if (!isInTable(editor.state)) return;
  const { map, table, tableStart, top: row, bottom, left: column, right } = selectedRect(editor.state);
  const chain = editor.chain().focus();
  const move = (command: ReturnType<typeof moveTableRow>, toRow: number, toColumn: number) =>
    chain.command(({ state, tr, dispatch }) => {
      if (!command(state, dispatch && (() => undefined))) return false;
      goTo(tr, tableStart, toRow, toColumn);
      return true;
    });
  const align = (value: TableAlign | null) =>
    chain.command(({ tr }) => {
      for (const { node, at } of cellsOf(table, tableStart).flatMap((cells) => cells.slice(column, right)))
        tr.setNodeMarkup(at, undefined, { ...node.attrs, align: value });
      return true;
    });
  const go = (toRow: number, toColumn: number) => chain.command(({ tr }) => !!goTo(tr, tableStart, toRow, toColumn));
  const steps: Record<TableAction, () => typeof chain> = {
    rowAbove: () => (chain.addRowBefore(), go(row, column)),
    rowBelow: () => (chain.addRowAfter(), go(bottom, column)),
    rowEnd: () => (go(map.height - 1, column), chain.addRowAfter(), go(map.height, 0)),
    rowUp: () => move(moveTableRow({ from: row, to: row - 1, select: false }), row - 1, column),
    rowDown: () => move(moveTableRow({ from: row, to: row + 1, select: false }), row + 1, column),
    rowDelete: () =>
      bottom - row === map.height
        ? chain.deleteTable()
        : (chain.deleteRow(), go(Math.min(row, map.height - bottom + row - 1), column)),
    columnBefore: () => (chain.addColumnBefore(), go(row, column)),
    columnAfter: () => (chain.addColumnAfter(), go(row, right)),
    columnEnd: () => (go(row, map.width - 1), chain.addColumnAfter(), go(0, map.width)),
    columnLeft: () => move(moveTableColumn({ from: column, to: column - 1, select: false }), row, column - 1),
    columnRight: () => move(moveTableColumn({ from: column, to: column + 1, select: false }), row, column + 1),
    columnDelete: () =>
      right - column === map.width
        ? chain.deleteTable()
        : (chain.deleteColumn(), go(row, Math.min(column, map.width - right + column - 1))),
    left: () => align(null),
    center: () => align("center"),
    right: () => align("right"),
    delete: () => chain.deleteTable(),
  };
  steps[action]().run();
}

/** Sans le remplissage qui aligne les barres : modifier une cellule ne change que sa ligne, et se fusionne mieux. */
export function compactTable(markdown: string): string {
  return markdown
    .split("\n")
    .map((line, index) => (index === 1 ? line.replace(/-{3,}/g, "---") : line.replace(/ {2,}(?=\|)/g, " ")))
    .join("\n");
}

/** Le même tableau vide, à écrire en mode Markdown. */
export function blankTable(rows: number, columns: number): string {
  const line = (cell: string) => `|${` ${cell} |`.repeat(columns)}`;
  return [line("  "), line("---"), ...Array.from({ length: rows - 1 }, () => line("  "))].join("\n");
}
