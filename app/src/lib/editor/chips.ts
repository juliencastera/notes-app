import { type Editor, Extension } from "@tiptap/core";
import type { Node, ResolvedPos } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, Selection, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { PRIORITY_COLORS, tagColors } from "../colors.svelte";
import { findTokens, type Token, tokenLabel } from "../tokens";
import { isTodo } from "./numbered";

/** Un caractère par position : les images et sauts de ligne en occupent une aussi. */
export const FILLER = "\ufffc";

/** Jeton d'un todo et l'espace qui le précède, montrés comme une pastille. Positions relatives au paragraphe. */
interface Chip extends Token {
  start: number;
}

/** Pastilles qui se suivent. Le curseur se tient avant ou après, jamais dedans. */
interface Run {
  start: number;
  to: number;
  chips: Chip[];
}

/** Position du jeton qu'on est en train d'écrire à la main : lui seul reste en clair. */
const typing = new PluginKey<number | null>("typing");
/** Laisse passer le curseur derrière les pastilles, le temps d'une commande. */
const FREE = "freeCaret";

const textOf = (node: Node) => node.textBetween(0, node.content.size, FILLER, FILLER);

function runsOf(node: Node, base: number, typed: number | null): Run[] {
  const text = textOf(node);
  const runs: Run[] = [];
  for (const token of findTokens(text)) {
    if (token.kind === "tag" || base + token.from === typed) continue;
    const chip = { ...token, start: text[token.from - 1] === " " ? token.from - 1 : token.from };
    const last = runs.at(-1);
    if (last && chip.start <= last.to) {
      last.to = chip.to;
      last.chips.push(chip);
    } else runs.push({ start: chip.start, to: chip.to, chips: [chip] });
  }
  return runs;
}

/** Les pastilles du todo où se trouve cette position. */
function around($pos: ResolvedPos, typed: number | null) {
  const inTodo = $pos.parent.isTextblock && isTodo($pos.node(-1));
  const base = $pos.start();
  return { base, runs: inTodo ? runsOf($pos.parent, base, typed) : [] };
}

/** Sort le curseur des pastilles, et prend entières celles qu'une sélection entame. */
function settle({ selection, doc, tr }: EditorState, typed: number | null): Transaction | null {
  if (!(selection instanceof TextSelection)) return null;
  const move = ($pos: ResolvedPos, side: "caret" | "from" | "to") => {
    const { base, runs } = around($pos, typed);
    const at = $pos.pos - base;
    if (side === "caret") {
      const run = runs.find(({ start, to }) => at > start && at <= to);
      return run ? base + run.start : $pos.pos;
    }
    const chip = runs.flatMap((run) => run.chips).find(({ start, to }) => at > start && at < to);
    return chip ? base + (side === "from" ? chip.start : chip.to) : $pos.pos;
  };
  const { $anchor, $head, empty } = selection;
  const forward = $anchor.pos <= $head.pos;
  const anchor = move($anchor, empty ? "caret" : forward ? "from" : "to");
  const head = empty ? anchor : move($head, forward ? "to" : "from");
  if (anchor === $anchor.pos && head === $head.pos) return null;
  return tr.setSelection(TextSelection.create(doc, anchor, head));
}

function onKey(view: EditorView, event: KeyboardEvent): boolean {
  const { selection, doc, tr } = view.state;
  if (!(selection instanceof TextSelection) || !selection.empty || view.composing) return false;
  const { $head } = selection;
  const { base, runs } = around($head, typing.getState(view.state) ?? null);
  const at = $head.parentOffset;
  const size = $head.parent.content.size;
  const before = runs.find(({ to }) => to + 1 === at);
  const after = runs.find(({ start }) => start === at);
  const go = (next: Selection | null) => {
    if (next) view.dispatch(tr.setSelection(next).scrollIntoView());
    return true;
  };
  const remove = (chip: Chip) => {
    // En tête de ligne, c'est l'espace d'après qui part avec elle.
    const to = chip.start === chip.from ? Math.min(chip.to + 1, size) : chip.to;
    view.dispatch(tr.delete(base + chip.start, base + to).scrollIntoView());
    return true;
  };
  switch (event.key) {
    case "ArrowRight":
      if (!after || event.shiftKey) return false;
      if (after.to < size) return go(TextSelection.create(doc, base + after.to + 1));
      return go(Selection.findFrom(doc.resolve($head.after()), 1, true));
    case "ArrowLeft":
      return before && !event.shiftKey ? go(TextSelection.create(doc, base + before.start)) : false;
    case "Delete":
      return after ? remove(after.chips[0]!) : false;
    case "Backspace":
      return before ? remove(before.chips.at(-1)!) : false;
    case "Enter":
      // Sinon la nouvelle ligne emporterait l'échéance de celle-ci.
      if (after?.to === size) {
        view.dispatch(tr.setSelection(TextSelection.create(doc, base + size)).setMeta(FREE, true));
      }
      return false;
  }
  return false;
}

/** Écrire contre une pastille : le navigateur mettrait la lettre dans le texte caché. */
function onInput(view: EditorView, event: InputEvent): boolean {
  const { selection, tr } = view.state;
  const { data } = event;
  if (event.inputType !== "insertText" || !data || !selection.empty || view.composing) return false;
  const { $head } = selection;
  const run = around($head, typing.getState(view.state) ?? null).runs.find(({ start }) => start === $head.parentOffset);
  if (!run) return false;
  event.preventDefault();
  const at = $head.pos;
  const glued = run.chips[0]!.start === run.chips[0]!.from;
  const write = () => {
    tr.insertText(glued ? `${data} ` : data, at);
    return tr.setSelection(TextSelection.create(tr.doc, at + data.length)).scrollIntoView();
  };
  if (!view.someProp("handleTextInput", (handle) => handle(view, at, at, data, write))) view.dispatch(write());
  return true;
}

/** Un rappel collé sur une ligne ordinaire en fait un todo : ailleurs, il ne serait qu'un texte sans effet. */
export function keepReminder(editor: Editor): void {
  const { $from } = editor.state.selection;
  if ($from.depth !== 1 || $from.parent.type.name !== "paragraph") return;
  if (findTokens(textOf($from.parent)).some(({ kind }) => kind === "due" || kind === "remind")) {
    editor.commands.toggleTaskList();
  }
}

/** Affiche `due:2027-01-05` comme « 5 janv. », en une pastille qui se clique, se sélectionne et s'efface d'un bloc.
 * `editTokens` à `null` : la note se lit seulement, la pastille n'est plus un bouton. */
export function tokenChips(editTokens: (() => void) | null): Extension {
  return Extension.create({
    name: "tokenChips",
    // Avant les touches des listes.
    priority: 1000,
    addProseMirrorPlugins() {
      return [
        new Plugin<number | null>({
          key: typing,
          state: {
            init: () => null,
            apply(tr, value) {
              // Une lettre à la fois : coller un jeton entier, c'est l'avoir déjà écrit.
              const typed = tr.doc.content.size - tr.before.content.size === 1;
              const { $head, empty } = tr.selection;
              if (!tr.docChanged) return tr.selectionSet ? null : value;
              if (!empty || !$head.parent.isTextblock) return null;
              const at = $head.parentOffset;
              const old = value === null ? null : tr.mapping.map(value, -1) - $head.start();
              const token = findTokens(textOf($head.parent)).find(
                ({ from, to }) => (typed && to === at) || (from === old && from <= at && at <= to),
              );
              return token ? $head.start() + token.from : null;
            },
          },
          appendTransaction(transactions, _, state) {
            if (transactions.some((transaction) => transaction.getMeta(FREE))) return null;
            return settle(state, typing.getState(state) ?? null);
          },
          props: {
            handleKeyDown: onKey,
            decorations(state) {
              const { doc, selection } = state;
              const typed = typing.getState(state) ?? null;
              const decorations: Decoration[] = [];
              doc.descendants((node, position, parent) => {
                if (!node.isTextblock) return true;
                if (!isTodo(parent)) return false;
                const base = position + 1;
                for (const { kind, value, from, to } of findTokens(textOf(node))) {
                  if (kind !== "tag") continue;
                  const look = { class: "token-tag", "data-profile": tagColors.of(value) };
                  decorations.push(Decoration.inline(base + from, base + to, look));
                }
                for (const chip of runsOf(node, base, typed).flatMap((run) => run.chips)) {
                  const at = base + chip.from;
                  const chosen = !selection.empty && selection.from <= at && selection.to >= base + chip.to;
                  const draw = () => {
                    // La date de fin se note toute seule : rien à régler en cliquant.
                    const set = editTokens && chip.kind !== "done";
                    const pill = document.createElement(set ? "button" : "span");
                    pill.className = `chip chip-${chip.kind}${chosen ? " chosen" : ""}`;
                    if (chip.kind !== "done") pill.dataset.profile = chip.kind === "priority" ? PRIORITY_COLORS[chip.value] : "violet";
                    pill.textContent = tokenLabel(chip);
                    if (set) {
                      pill.setAttribute("type", "button");
                      pill.dataset.at = String(at);
                    }
                    return pill;
                  };
                  decorations.push(
                    Decoration.widget(at, draw, { key: `${chip.kind}:${chip.value}:${at}:${chosen}`, side: -1 }),
                    // L'espace qui précède aussi, sinon il reste barré entre deux pastilles.
                    Decoration.inline(base + chip.start, base + chip.to, { class: "token-source" }),
                  );
                }
                return false;
              });
              return DecorationSet.create(doc, decorations);
            },
            handleDOMEvents: {
              beforeinput: (view, event) => onInput(view, event as InputEvent),
              mousedown(view, event) {
                const chip = (event.target as HTMLElement).closest<HTMLElement>("[data-at]");
                if (!chip || !editTokens || event.button !== 0) return false;
                event.preventDefault();
                // Le curseur se place juste avant la pastille, dans le bon todo.
                const at = view.state.doc.resolve(Number(chip.dataset.at));
                view.dispatch(view.state.tr.setSelection(TextSelection.near(at)));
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
