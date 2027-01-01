import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownKeymap, markdownLanguage, pasteURLAsLink } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorSelection, EditorState, Prec } from "@codemirror/state";
import { drawSelection, EditorView, keymap, placeholder } from "@codemirror/view";
import { tags } from "@lezer/highlight";

import { readTokens, replaceTokens } from "../tokens";
import { askSource, sourceFinding } from "./finding";
import { blankTable } from "./table";
import { tickedByHand } from "./ticking";
import { type Action, type EditorEvents, imagesIn, isBlank, type NoteEditor, OPEN_MENTION, readClipboard } from "./types";
import { t } from "../lang";

// Sans ce que `markdown()` ajoute pour le HTML : il fermerait les balises pendant qu'on les tape, `</div>` en double.
const { language } = markdown({ base: markdownLanguage });

const highlight = HighlightStyle.define([
  { tag: tags.heading, color: "var(--heading)", fontWeight: "650" },
  { tag: tags.strong, color: "var(--strong)", fontWeight: "650" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "var(--link)" },
  { tag: tags.monospace, color: "var(--code)" },
  { tag: [tags.processingInstruction, tags.contentSeparator, tags.quote], color: "var(--syntax)" },
]);

const WRAPS: Partial<Record<Action, string>> = { bold: "**", italic: "*", strike: "~~", code: "`" };
const PREFIXES: Partial<Record<Action, string>> = {
  heading1: "# ",
  heading2: "## ",
  heading3: "### ",
  bullets: "- ",
  numbers: "1. ",
  todo: "- [ ] ",
  quote: "> ",
};
const PREFIX = /^(\s*)(#{1,6} |[-*+] \[[ xX]\] |[-*+] |\d+[.)] |> )?/;

function actionOf(prefix: string): Action | null {
  if (/^#{1,3} $/.test(prefix)) return `heading${prefix.length - 1}` as Action;
  if (/\[/.test(prefix)) return "todo";
  if (/^\d/.test(prefix)) return "numbers";
  if (prefix.startsWith(">")) return "quote";
  return /^[-*+] $/.test(prefix) ? "bullets" : null;
}

export function createSourceEditor(host: HTMLElement, body: string, events: EditorEvents): NoteEditor {
  const mentionRange = (state: EditorState) => {
    const { empty, head } = state.selection.main;
    const line = state.doc.lineAt(head);
    const match = empty ? OPEN_MENTION.exec(line.text.slice(0, head - line.from)) : null;
    return match ? { from: head - match[0].length, to: head, query: match[1]! } : null;
  };

  const report = (view: EditorView) => {
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const action = actionOf(PREFIX.exec(line.text)?.[2] ?? "");
    events.active(new Set(action ? [action] : []));
    const mention = view.hasFocus ? mentionRange(view.state) : null;
    if (!mention) return events.mention(null);
    // Les coordonnées ne se lisent qu'une fois la mise à jour affichée.
    view.requestMeasure({
      read: () => view.coordsAtPos(mention.from),
      write: (at) => events.mention(at && { query: mention.query, x: at.left, top: at.top, bottom: at.bottom }),
    });
  };

  const images = (data: DataTransfer | null, event: Event) => {
    const files = imagesIn(data);
    if (!files.length) return false;
    event.preventDefault();
    events.images(files);
    return true;
  };

  const view = new EditorView({
    parent: host,
    doc: body.replace(/^\n+/, ""),
    extensions: [
      tickedByHand,
      history(),
      sourceFinding,
      drawSelection(),
      EditorView.lineWrapping,
      language,
      pasteURLAsLink,
      Prec.high(keymap.of(markdownKeymap)),
      syntaxHighlighting(highlight),
      placeholder(t("Écris en Markdown. « - [ ] » pour une chose à faire, « [[ » pour citer une autre note.", "Write in Markdown. “- [ ]” for something to do, “[[” to link to another note.")),
      EditorView.contentAttributes.of({ "aria-label": t("Texte de la note en Markdown", "Note text in Markdown") }),
      Prec.highest(
        EditorView.domEventHandlers({
          keydown: (event) => events.mentionKey(event),
          paste(event) {
            if (!isBlank(event.clipboardData)) return images(event.clipboardData, event);
            events.blankPaste();
            return true;
          },
          drop: (event) => images(event.dataTransfer, event),
          mousedown(event, view) {
            if (!event.ctrlKey && !event.metaKey) return false;
            const position = view.posAtCoords(event);
            if (position === null) return false;
            const line = view.state.doc.lineAt(position);
            for (const link of line.text.matchAll(/\]\(([^)\s]+)\)|https?:\/\/[^\s)]+/g)) {
              const from = line.from + line.text.lastIndexOf("[", link.index);
              if (position < Math.min(from, line.from + link.index) || position > line.from + link.index + link[0].length)
                continue;
              events.openLink(link[1] ?? link[0]);
              return true;
            }
            return false;
          },
        }),
      ),
      keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) events.changed();
        if (update.docChanged || update.selectionSet || update.focusChanged) report(update.view);
        const { ranges, current } = update.state.field(sourceFinding);
        if (update.startState.field(sourceFinding) !== update.state.field(sourceFinding)) {
          events.found({ total: ranges.length, current });
        }
      }),
    ],
  });
  // Les lignes vides de tête ne s'affichent pas mais appartiennent au fichier.
  const lead = /^\n*/.exec(body)![0];

  const currentLine = () => view.state.doc.lineAt(view.state.selection.main.head);

  const editor: NoteEditor = {
    focus: () => view.focus(),
    body: () => lead + view.state.doc.toString(),
    run(action) {
      const wrap = WRAPS[action];
      const { state } = view;
      if (wrap) {
        view.dispatch(
          state.changeByRange((range) => {
            const { from, to } = range;
            const size = wrap.length;
            const wrapped =
              state.sliceDoc(from - size, from) === wrap && state.sliceDoc(to, to + size) === wrap && from >= size;
            return wrapped
              ? {
                  changes: [
                    { from: from - size, to: from },
                    { from: to, to: to + size },
                  ],
                  range: EditorSelection.range(from - size, to - size),
                }
              : {
                  changes: [
                    { from, insert: wrap },
                    { from: to, insert: wrap },
                  ],
                  range: EditorSelection.range(from + size, to + size),
                };
          }),
        );
      } else {
        const { from, to } = state.selection.main;
        const [first, last] = [state.doc.lineAt(from).number, state.doc.lineAt(to).number];
        const lines = Array.from({ length: last - first + 1 }, (_, i) => state.doc.line(first + i));
        const target = PREFIXES[action] ?? "";
        const already = lines.every((line) => actionOf(PREFIX.exec(line.text)?.[2] ?? "") === action);
        view.dispatch({
          changes: lines.map((line) => {
            const [, indent = "", prefix = ""] = PREFIX.exec(line.text)!;
            const start = line.from + indent.length;
            return { from: start, to: start + prefix.length, insert: already ? "" : target };
          }),
        });
      }
      view.focus();
    },
    insertLink(title, href) {
      const { from, to } = mentionRange(view.state) ?? view.state.selection.main;
      const link = `[${title.replace(/[\\[\]]/g, "\\$&")}](${href}) `;
      view.dispatch({ changes: { from, to, insert: link }, selection: { anchor: from + link.length } });
      view.focus();
    },
    insertImage(src, alt) {
      view.dispatch(view.state.replaceSelection(`![${alt.replace(/[\\[\]]/g, "\\$&")}](${src})`));
      view.focus();
    },
    insertTable(rows, columns) {
      const { from, to, text } = currentLine();
      const blank = !text.trim();
      const lead = blank ? "" : "\n\n";
      const at = blank ? from : to;
      view.dispatch({
        changes: { from: at, to, insert: `${lead}${blankTable(rows, columns)}\n` },
        selection: { anchor: at + lead.length + 2 },
        scrollIntoView: true,
      });
      view.focus();
    },
    // Le configurateur ne s'affiche qu'en texte riche ; ici, on modifie les barres elles-mêmes.
    editTable: () => undefined,
    inTable: () => false,
    aim(x, y) {
      const { from, to, empty } = view.state.selection.main;
      const at = view.posAtCoords({ x, y });
      if (at === null || (!empty && at >= from && at <= to)) return;
      view.dispatch({ selection: { anchor: at } });
    },
    hasSelection: () => !view.state.selection.main.empty,
    copy(cut) {
      view.focus();
      return document.execCommand(cut ? "cut" : "copy");
    },
    async paste() {
      const { text, files } = await readClipboard();
      view.focus();
      if (files.length && !text) events.images(files);
      // Rien à coller : la sélection reste.
      else if (text) view.dispatch(view.state.replaceSelection(text), { userEvent: "input.paste", scrollIntoView: true });
    },
    // Le lien se lit et se modifie dans le texte même.
    unlink: () => undefined,
    tokens: () => readTokens(currentLine().text),
    setTokens(tokens) {
      if (!/^\s*[-*+] \[[ xX]\] /.test(currentLine().text)) editor.run("todo");
      const { from, to, text } = currentLine();
      const insert = replaceTokens(text, tokens);
      view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length } });
      view.focus();
    },
    caret() {
      const at = view.coordsAtPos(view.state.selection.main.head) ?? view.dom.getBoundingClientRect();
      return new DOMRect(at.left, at.top, 0, at.bottom - at.top);
    },
    offset: () => lead.length + view.state.selection.main.head,
    reveal(offset) {
      const anchor = Math.min(Math.max(offset - lead.length, 0), view.state.doc.length);
      view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: "center" }) });
      view.focus();
    },
    inner: () => 0,
    place(offset, _, focus) {
      view.dispatch({ selection: { anchor: Math.min(Math.max(offset - lead.length, 0), view.state.doc.length) } });
      if (focus) view.focus();
    },
    focused: () => view.hasFocus,
    find: (search, current) => view.dispatch({ effects: askSource.of({ search, current }) }),
    showFound(step) {
      const { search, ranges, current } = view.state.field(sourceFinding);
      if (!ranges.length) return;
      const next = (current + step + ranges.length) % ranges.length;
      const scroll = EditorView.scrollIntoView(ranges[next]!.from, { y: "center" });
      view.dispatch({ effects: [askSource.of({ search, current: next }), scroll] });
    },
    focusFound() {
      const { ranges, current } = view.state.field(sourceFinding);
      const range = ranges[current];
      if (range) view.dispatch({ selection: { anchor: range.from, head: range.to } });
      view.focus();
    },
    selectedText: () => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to),
    repaint: () => {},
    destroy: () => view.destroy(),
  };
  report(view);
  return editor;
}
