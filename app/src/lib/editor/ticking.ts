/** Note la date de fin dès qu'on coche dans une note, dans la même étape d'annulation. */
import { EditorState } from "@codemirror/state";
import { Extension } from "@tiptap/core";
import { isHistoryTransaction } from "@tiptap/pm/history";
import type { Node } from "@tiptap/pm/model";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";

import { apply, complete, type Edit, reopen } from "../ticking";
import { FILLER } from "./chips";
import { isTodo } from "./numbered";

const textOf = (item: Node) => item.firstChild!.textBetween(0, item.firstChild!.content.size, FILLER, FILLER);

/** `start` : où commence le texte dans le document. */
function write(tr: Transaction, start: number, edits: Edit[]): void {
  for (const { from, to, insert } of edits.toSorted((a, b) => b.from - a.from)) {
    // Sans la mise en forme voisine : un jeton en gras ne serait plus reconnu.
    if (insert) tr.replaceWith(start + from, start + to, tr.doc.type.schema.text(insert));
    else tr.delete(start + from, start + to);
  }
}

function tick(tr: Transaction, position: number): void {
  const item = tr.doc.nodeAt(position)!;
  const before = tr.doc.resolve(position).nodeBefore;
  if (item.attrs.checked) {
    const { edits, next } = complete(textOf(item));
    write(tr, position + 2, edits);
    if (!next) return;
    const { type, firstChild } = item;
    // Au-dessus : ce qui dépend du todo coché reste sous lui.
    tr.insert(position, type.create({ checked: false }, firstChild!.type.create(null, firstChild!.content)));
    write(tr, position + 2, next);
    return;
  }
  const above = before?.type === item.type && before.attrs.checked === false && before.childCount === 1 ? before : null;
  const { edits, born } = reopen(textOf(item), above && textOf(above));
  write(tr, position + 2, edits);
  if (born) tr.delete(position - above!.nodeSize, position);
}

export const ticking = Extension.create({
  name: "ticking",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction(transactions, before, after) {
          const changed = transactions.filter((transaction) => transaction.docChanged);
          // Une frappe ne coche rien : inutile de parcourir la note.
          if (changed.every(({ steps }) => steps.every((step) => step instanceof ReplaceStep))) return null;
          // Annuler ramène déjà le texte d'avant.
          if (changed.some(isHistoryTransaction)) return null;
          const ticked: number[] = [];
          before.doc.descendants((node, at) => {
            if (!isTodo(node)) return !node.isTextblock;
            let position = at;
            for (const { mapping } of changed) position = mapping.map(position);
            const now = after.doc.nodeAt(position);
            if (now?.type === node.type && isTodo(now) && now.attrs.checked !== node.attrs.checked) ticked.push(position);
            return true;
          });
          if (!ticked.length) return null;
          const { tr } = after;
          // En remontant : ce qui change plus bas ne déplace pas ce qui est au-dessus.
          for (const position of ticked.reverse()) tick(tr, position);
          return tr.docChanged ? tr : null;
        },
      }),
    ];
  },
});

const BOX = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+)(?=\S)/;

/** En mode Markdown : la case se remplit ou se vide au clavier. */
export const tickedByHand = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || !tr.isUserEvent("input.type")) return tr;
  let typed: { at: number; text: string } | null = null;
  tr.changes.iterChanges((_, __, from, ___, inserted) => (typed = { at: from, text: inserted.toString() }));
  const { at, text } = typed!;
  const line = tr.newDoc.lineAt(at);
  const box = BOX.exec(line.text);
  if (!box || at !== line.from + box[1]!.length || !/^[ xX]$/.test(text)) return tr;
  const start = line.from + box[0].length;
  const source = line.text.slice(box[0].length);
  const place = (edits: Edit[]) =>
    edits.map(({ from, to, insert }) => ({ from: start + from, to: start + to, insert }));
  if (text !== " ") {
    const { edits, next } = complete(source);
    const following = next && {
      from: line.from,
      insert: `${box[1]} ${box[3]}${apply(source, next)}\n`,
    };
    return [tr, { changes: [...place(edits), ...(following ? [following] : [])], sequential: true }];
  }
  const previous = line.number > 1 ? tr.newDoc.line(line.number - 1) : null;
  const prefix = `${box[1]} ${box[3]}`;
  const above = previous?.text.startsWith(prefix) ? previous.text.slice(prefix.length) : null;
  const { edits, born } = reopen(source, above);
  const gone = born ? [{ from: previous!.from, to: line.from }] : [];
  return [tr, { changes: [...gone, ...place(edits)], sequential: true }];
});
