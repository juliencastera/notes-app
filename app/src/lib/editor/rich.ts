import { Editor, Extension } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { findTokens, readTokens, staleRanges, tokenLabel, writeTokens } from "../tokens";
import { richExtensions } from "./extensions";
import { LosslessDocument } from "./lossless";
import { editTable, insertTable, tableState } from "./table";
import { type Action, type EditorEvents, imagesIn, INLINE, type NoteEditor, OPEN_MENTION, readClipboard } from "./types";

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
  ["todo", "taskList"],
  ["quote", "blockquote"],
];

/** Un caractère par position : les images et sauts de ligne en occupent une aussi. */
const FILLER = "\ufffc";

/** Affiche `due:2027-01-05` comme « 5 janv. ». Le jeton réapparaît dès que le curseur le touche. */
function tokenChips(editTokens: () => void): Extension {
  return Extension.create({
    name: "tokenChips",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          props: {
            decorations({ doc, selection }) {
              const decorations: Decoration[] = [];
              doc.descendants((node, position, parent) => {
                if (!node.isTextblock) return true;
                if (parent?.type.name !== "taskItem") return false;
                const text = node.textBetween(0, node.content.size, FILLER, FILLER);
                for (const token of findTokens(text)) {
                  const from = position + 1 + token.from;
                  const to = position + 1 + token.to;
                  if (token.kind === "tag") {
                    decorations.push(Decoration.inline(from, to, { class: "token-tag" }));
                    continue;
                  }
                  if (selection.from <= to && selection.to >= from) continue;
                  const chip = () => {
                    const button = document.createElement("button");
                    button.type = "button";
                    button.className = `chip chip-${token.kind}`;
                    button.textContent = tokenLabel(token);
                    button.dataset.at = String(from);
                    return button;
                  };
                  const key = `${token.kind}:${token.value}:${from}`;
                  decorations.push(
                    Decoration.widget(from, chip, { key, side: -1 }),
                    // L'espace qui précède aussi, sinon il reste barré entre deux pastilles.
                    Decoration.inline(text[token.from - 1] === " " ? from - 1 : from, to, { class: "token-source" }),
                  );
                }
                return false;
              });
              return DecorationSet.create(doc, decorations);
            },
            handleDOMEvents: {
              mousedown(view, event) {
                const chip = (event.target as HTMLElement).closest<HTMLElement>("[data-at]");
                if (!chip) return false;
                event.preventDefault();
                // Juste avant le jeton : le curseur est dans le bon todo sans dévoiler la source.
                const at = Math.max(Number(chip.dataset.at) - 2, 1);
                view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at))));
                view.focus();
                editTokens();
                return true;
              },
            },
          },
        }),
      ];
    },
  });
}

/** Rend `null` si la note ne peut s'ouvrir qu'en Markdown. */
export function createRichEditor(
  host: HTMLElement,
  body: string,
  events: EditorEvents,
  resolveImage: (src: string) => string,
): NoteEditor | null {
  const extensions = [...richExtensions({ resolveImage }), tokenChips(events.editTokens)];
  const manager = new MarkdownManager({ extensions });
  const editor = new Editor({
    element: host,
    extensions,
    editorProps: {
      attributes: { "aria-label": "Texte de la note", role: "textbox", "aria-multiline": "true" },
      handleKeyDown: (_, event) => events.mentionKey(event),
      handleClick(_, __, event) {
        const link = (event.target as HTMLElement).closest("a");
        const href = link?.getAttribute("href");
        if (!href || event.button !== 0) return false;
        events.openLink(href);
        return true;
      },
      handlePaste(_, event) {
        // Excel joint une photo des cellules copiées : on veut les cellules.
        if (event.clipboardData?.getData("text/html").includes("<table")) return false;
        const files = imagesIn(event.clipboardData);
        if (files.length) events.images(files);
        return files.length > 0;
      },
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
  editor.chain().setMeta("addToHistory", false).setContent(content, { emitUpdate: false }).setTextSelection(0).run();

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

  const report = () => {
    const active = ACTIVE.filter(([, name, attributes]) => editor.isActive(name, attributes));
    events.active(new Set(active.map(([action]) => action)));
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

  const line = () => {
    const { $from } = editor.state.selection;
    const { parent } = $from;
    return { start: $from.start(), text: parent.textBetween(0, parent.content.size, FILLER, FILLER) };
  };

  /** Début, dans le document, du bloc qui contient cette position du Markdown. */
  const blockAt = (offset: number) => {
    const { offsets } = lossless.serialize(editor.state.doc);
    const block = Math.max(
      offsets.findLastIndex((start) => start <= offset),
      0,
    );
    let position = 0;
    for (let i = 0; i < block; i++) position += editor.state.doc.child(i).nodeSize;
    return position;
  };

  return {
    focus: () => void editor.commands.focus(),
    body: () => lossless.serialize(editor.state.doc).markdown,
    run(action) {
      if (editor.isActive("table") && !INLINE.has(action)) return;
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
        bullets: () => chain.toggleBulletList(),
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
      else if (text) editor.view.pasteText(text);
    },
    unlink: () => void editor.chain().focus().extendMarkRange("link").unsetLink().run(),
    tokens: () => readTokens(line().text),
    setTokens(tokens) {
      if (editor.isActive("table")) return;
      if (!editor.isActive("taskItem")) editor.chain().focus().clearNodes().toggleTaskList().run();
      const { start, text } = line();
      const written = writeTokens(tokens);
      editor
        .chain()
        .focus()
        .command(({ tr }) => {
          for (const { from, to } of staleRanges(text).reverse()) tr.delete(start + from, start + to);
          const end = tr.doc.resolve(tr.mapping.map(start + text.length)).end();
          if (written) tr.insertText(` ${written}`, end);
          // Sur le texte plutôt qu'après les jetons, pour les voir mis en forme tout de suite.
          tr.setSelection(TextSelection.create(tr.doc, Math.max(start, written ? end - 1 : end)));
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
      const selection = TextSelection.near(editor.state.doc.resolve(blockAt(offset) + 1));
      editor.view.dispatch(editor.state.tr.setSelection(selection).scrollIntoView());
      editor.view.focus();
    },
    inner() {
      const { $from } = editor.state.selection;
      return $from.depth ? $from.pos - $from.before(1) - 1 : 0;
    },
    place(offset, inner, focus) {
      const { doc, tr } = editor.state;
      const start = blockAt(offset);
      const size = doc.nodeAt(start)?.nodeSize ?? 2;
      const selection = TextSelection.near(doc.resolve(start + 1 + Math.min(inner, Math.max(size - 2, 0))));
      editor.view.dispatch(tr.setSelection(selection).setMeta("addToHistory", false));
      // Celui de la vue : `editor.commands.focus` ferait défiler jusqu'au curseur.
      if (focus) editor.view.focus();
    },
    focused: () => editor.view.hasFocus(),
    destroy: () => editor.destroy(),
  };
}
