import { Editor } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import type { Node as ProseMirrorNode, Slice } from "@tiptap/pm/model";
import { Selection, TextSelection } from "@tiptap/pm/state";

import { readTokens, staleRanges, writeTokens } from "../tokens";
import { FILLER, keepReminder, tokenChips } from "./chips";
import { ticking } from "./ticking";
import { richExtensions } from "./extensions";
import { askRich, finding, richFinding } from "./finding";
import { LosslessDocument } from "./lossless";
import { dropBoxes, isTodo, tighten, toggleBoxes, toggleNumbers } from "./numbered";
import { markdownSlice } from "./pasting";
import { editTable, insertTable, tableState } from "./table";
import { type Action, type EditorEvents, imagesIn, INLINE, isBlank, type NoteEditor, OPEN_MENTION, readClipboard } from "./types";
import { t } from "../lang";

const ACTIVE: [Action, string, object?][] = [
  ["heading1", "heading", { level: 1 }],
  ["heading2", "heading", { level: 2 }],
  ["heading3", "heading", { level: 3 }],
  ["bold", "bold"],
  ["italic", "italic"],
  ["strike", "strike"],
  ["code", "code"],
  ["bullets", "bulletList"],
  ["numbers", "orderedList"],
  ["quote", "blockquote"],
];

/** Une ligne qui commence un élément de liste. */
const ITEM = /^[\s>]*([-*+]|\d+[.)])\s/;

function stayHere(_: unknown, event: MouseEvent): void {
  if ((event.target as Element).closest("a")) event.preventDefault();
}

/** Un curseur dans du texte : un bloc HTML ou un trait resté choisi serait remplacé par la première lettre tapée. */
function caretNear(doc: ProseMirrorNode, at: number): Selection {
  const $at = doc.resolve(at);
  return Selection.findFrom($at, 1, true) ?? Selection.findFrom($at, -1, true) ?? Selection.near($at);
}

/** Rend `null` si la note ne peut s'ouvrir qu'en Markdown. */
export function createRichEditor(
  host: HTMLElement,
  body: string,
  events: EditorEvents,
  resolveImage: (src: string) => string,
): NoteEditor | null {
  const extensions = [...richExtensions({ resolveImage }), tokenChips(events.editTokens), ticking, finding];
  const manager = new MarkdownManager({ extensions });
  /** Coller par le menu : ProseMirror le prend pour un collage « sans mise en forme ». */
  let fromMenu = false;
  const editor = new Editor({
    element: host,
    extensions,
    editorProps: {
      attributes: { "aria-label": t("Texte de la note", "Note text"), role: "textbox", "aria-multiline": "true" },
      handleKeyDown: (_, event) => events.mentionKey(event),
      // `handleClick` ouvre les liens : la fenêtre ne doit pas les suivre en plus, dans le navigateur.
      handleDOMEvents: { click: stayHere, auxclick: stayHere },
      handleClick(_, __, event) {
        const link = (event.target as HTMLElement).closest("a");
        const href = link?.getAttribute("href");
        if (!href || event.button !== 0) return false;
        events.openLink(href);
        return true;
      },
      handlePaste(_, event, slice) {
        if (isBlank(event.clipboardData) && !slice.size) {
          events.blankPaste();
          return true;
        }
        // Excel joint une photo des cellules copiées : on veut les cellules.
        if (event.clipboardData?.getData("text/html").includes("<table")) return false;
        const files = imagesIn(event.clipboardData);
        if (files.length) events.images(files);
        // Une fois collé : `handlePaste` passe avant l'insertion.
        else queueMicrotask(() => !editor.isDestroyed && keepReminder(editor));
        return files.length > 0;
      },
      // Maj+Ctrl+V colle le texte tel quel.
      clipboardTextParser: (text, $at, plain) => ((!plain || fromMenu) && markdownSlice(text, $at, manager)) as Slice,
      handleDrop(_, event) {
        const files = imagesIn(event.dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        events.images(files);
        return true;
      },
    },
  });
  const lossless = new LosslessDocument(manager, editor.schema);
  const content = lossless.parse(body);
  if (!content) {
    editor.destroy();
    return null;
  }
  // Hors historique : « Annuler » ne doit pas ramener à une note vide.
  editor.chain().setMeta("addToHistory", false).setContent(content, { emitUpdate: false }).run();
  // Ensuite seulement : sous un bloc HTML ou un trait, TipTap vient d'ajouter la ligne où écrire.
  editor.view.dispatch(editor.state.tr.setSelection(caretNear(editor.state.doc, 0)).setMeta("addToHistory", false));

  const mentionRange = () => {
    const { empty, $from } = editor.state.selection;
    if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return null;
    const match = OPEN_MENTION.exec($from.parent.textBetween(0, $from.parentOffset, FILLER, FILLER));
    return match ? { from: $from.pos - match[0].length, to: $from.pos, query: match[1]! } : null;
  };

  let reporting = false;
  /** Juste après la transaction : retirer l'éditeur de l'écran en émet une en plein rendu, où rien ne doit changer. */
  const reportSoon = () => {
    if (reporting) return;
    reporting = true;
    queueMicrotask(() => {
      reporting = false;
      if (!editor.isDestroyed) report();
    });
  };

  /** Dans un todo, numéroté ou non. */
  const inTodo = () => {
    const { $from } = editor.state.selection;
    return Array.from({ length: $from.depth }, (_, depth) => $from.node(depth + 1)).some(isTodo);
  };

  const report = () => {
    const active = ACTIVE.filter(([, name, attributes]) => editor.isActive(name, attributes));
    const actions = new Set<Action>(active.map(([action]) => action));
    if (inTodo()) actions.add("todo");
    events.active(actions);
    const { ranges, current } = richFinding(editor.state);
    events.found({ total: ranges.length, current });
    if (editor.isFocused) events.table(tableState(editor));
    const mention = editor.isFocused ? mentionRange() : null;
    if (!mention) return events.mention(null);
    const { left, top, bottom } = editor.view.coordsAtPos(mention.from);
    events.mention({ query: mention.query, x: left, top, bottom });
  };
  editor.on("update", events.changed);
  editor.on("transaction", reportSoon);
  editor.on("focus", reportSoon);
  editor.on("blur", ({ event }) => {
    if ((event.relatedTarget as Element | null)?.closest(".table-tools, .menu")) return;
    queueMicrotask(() => {
      if (!editor.isDestroyed && !editor.isFocused) events.table(null);
    });
  });

  report();

  const showCurrent = () => editor.view.dom.querySelector(".found.current")?.scrollIntoView({ block: "center" });

  const line = () => {
    const { $from } = editor.state.selection;
    const { parent } = $from;
    return { start: $from.start(), text: parent.textBetween(0, parent.content.size, FILLER, FILLER) };
  };

  /** Le bloc qui contient cette position du Markdown : où il commence dans le document, et son texte. */
  const blockAt = (offset: number) => {
    const { markdown, offsets } = lossless.serialize(editor.state.doc);
    const block = Math.max(
      offsets.findLastIndex((start) => start <= offset),
      0,
    );
    let position = 0;
    for (let i = 0; i < block; i++) position += editor.state.doc.child(i).nodeSize;
    const start = offsets[block] ?? 0;
    return { position, source: markdown.slice(start, offsets[block + 1]), inner: Math.max(offset - start, 0) };
  };

  /** Dans une liste, plus précis que le bloc : l'élément écrit à cette ligne. */
  const itemAt = ({ position, source, inner }: ReturnType<typeof blockAt>) => {
    const above = source.slice(0, inner).split("\n").length;
    let left = source.split("\n", above).filter((line) => ITEM.test(line)).length;
    let found = position;
    editor.state.doc.nodeAt(position)?.descendants((node, at) => {
      if (left > 0 && /^(list|task)Item$/.test(node.type.name)) {
        found = position + 1 + at;
        left--;
      }
      return left > 0;
    });
    return found;
  };

  return {
    focus() {
      // Tout de suite : `editor.commands.focus` attend l'image suivante, et ce qu'on tape d'ici là irait ailleurs.
      editor.view.focus();
      editor.commands.scrollIntoView();
    },
    body: () => lossless.serialize(editor.state.doc).markdown,
    run(action) {
      if (editor.isActive("table") && !INLINE.has(action)) return;
      if (!INLINE.has(action)) tighten(editor);
      if (action === "todo" && toggleBoxes(editor)) return void editor.commands.focus();
      if (action === "numbers" && toggleNumbers(editor)) return void editor.commands.focus();
      const chain = editor.chain().focus();
      const steps: Record<Action, () => typeof chain> = {
        paragraph: () => chain.clearNodes(),
        heading1: () => chain.toggleHeading({ level: 1 }),
        heading2: () => chain.toggleHeading({ level: 2 }),
        heading3: () => chain.toggleHeading({ level: 3 }),
        bold: () => chain.toggleBold(),
        italic: () => chain.toggleItalic(),
        strike: () => chain.toggleStrike(),
        code: () => chain.toggleCode(),
        bullets: () => chain.command(({ tr }) => dropBoxes(editor, tr)).toggleBulletList(),
        numbers: () => chain.toggleOrderedList(),
        todo: () => chain.toggleTaskList(),
        quote: () => chain.toggleBlockquote(),
      };
      steps[action]().run();
    },
    insertLink(title, href) {
      const { from, to } = mentionRange() ?? editor.state.selection;
      editor
        .chain()
        .focus()
        .insertContentAt({ from, to }, [
          { type: "text", text: title, marks: [{ type: "link", attrs: { href } }] },
          { type: "text", text: " " },
        ])
        .run();
    },
    insertImage(src, alt) {
      editor.chain().focus().insertContent({ type: "image", attrs: { src, alt } }).run();
    },
    insertTable: (rows, columns) => insertTable(editor, rows, columns),
    editTable: (action) => editTable(editor, action),
    inTable: () => editor.isActive("table"),
    aim(x, y) {
      const { selection, doc, tr } = editor.state;
      const at = editor.view.posAtCoords({ left: x, top: y })?.pos;
      if (at === undefined || (!selection.empty && at >= selection.from && at <= selection.to)) return;
      editor.view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(at))));
    },
    hasSelection: () => !editor.state.selection.empty,
    copy(cut) {
      editor.view.focus();
      return document.execCommand(cut ? "cut" : "copy");
    },
    async paste() {
      const { html, text, files } = await readClipboard();
      editor.view.focus();
      if (files.length && !html.includes("<table")) events.images(files);
      else if (html) editor.view.pasteHTML(html);
      else if (text) {
        fromMenu = true;
        editor.view.pasteText(text);
        fromMenu = false;
      }
    },
    unlink: () => void editor.chain().focus().extendMarkRange("link").unsetLink().run(),
    tokens: () => readTokens(line().text),
    setTokens(tokens) {
      if (editor.isActive("table")) return;
      if (!inTodo() && !toggleBoxes(editor)) editor.chain().focus().clearNodes().toggleTaskList().run();
      const { start, text } = line();
      const written = writeTokens(tokens);
      editor
        .chain()
        .focus()
        .command(({ tr }) => {
          for (const { from, to } of staleRanges(text).reverse()) tr.delete(start + from, start + to);
          const end = tr.doc.resolve(tr.mapping.map(start + text.length)).end();
          if (written) tr.insertText(` ${written}`, end);
          tr.setSelection(TextSelection.create(tr.doc, end));
          return true;
        })
        .run();
    },
    caret() {
      const { left, top, bottom } = editor.view.coordsAtPos(editor.state.selection.from);
      return new DOMRect(left, top, 0, bottom - top);
    },
    offset() {
      return lossless.serialize(editor.state.doc).offsets[editor.state.selection.$from.index(0)] ?? 0;
    },
    reveal(offset) {
      const target = blockAt(offset);
      const raw = editor.view.nodeDOM(target.position);
      const area = raw instanceof HTMLElement && raw.matches(".raw-block") ? raw.querySelector("textarea") : null;
      if (area) {
        area.focus();
        area.setSelectionRange(target.inner, target.inner);
        area.scrollIntoView({ block: "nearest" });
        return;
      }
      const selection = caretNear(editor.state.doc, itemAt(target) + 1);
      // Le focus d'abord : sans lui, ProseMirror ne fait pas défiler.
      editor.view.focus();
      editor.view.dispatch(editor.state.tr.setSelection(selection).scrollIntoView());
    },
    inner() {
      const { $from } = editor.state.selection;
      return $from.depth ? $from.pos - $from.before(1) - 1 : 0;
    },
    place(offset, inner, focus) {
      const { doc, tr } = editor.state;
      const { position: start } = blockAt(offset);
      const size = doc.nodeAt(start)?.nodeSize ?? 2;
      const selection = caretNear(doc, start + Math.min(1 + inner, Math.max(size - 1, 0)));
      editor.view.dispatch(tr.setSelection(selection).setMeta("addToHistory", false));
      // Celui de la vue : `editor.commands.focus` ferait défiler jusqu'au curseur.
      if (focus) editor.view.focus();
    },
    focused: () => editor.view.hasFocus(),
    find: (search, current) => editor.view.dispatch(askRich(editor.state, { search, current })),
    showFound(step) {
      const { search, ranges, current } = richFinding(editor.state);
      if (!ranges.length) return;
      const next = (current + step + ranges.length) % ranges.length;
      editor.view.dispatch(askRich(editor.state, { search, current: next }));
      showCurrent();
    },
    focusFound() {
      const { ranges, current } = richFinding(editor.state);
      const range = ranges[current];
      if (range) {
        const { doc, tr } = editor.state;
        const ends = [doc.resolve(range.from), doc.resolve(range.to)] as const;
        const selection = ends[0].parent.isTextblock ? TextSelection.between(...ends) : caretNear(doc, range.from);
        editor.view.dispatch(tr.setSelection(selection));
      }
      editor.view.focus();
    },
    repaint: () => editor.view.dispatch(editor.state.tr),
    selectedText() {
      const { from, to } = editor.state.selection;
      return editor.state.doc.textBetween(from, to, "\n", " ");
    },
    destroy: () => editor.destroy(),
  };
}
