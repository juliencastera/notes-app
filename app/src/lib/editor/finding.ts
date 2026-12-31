/** Surligne une recherche dans l'éditeur. Rien n'entre dans le texte : ce sont des décorations. */
import { type EditorState as SourceState, StateEffect, StateField } from "@codemirror/state";
import { Decoration as SourceMark, EditorView } from "@codemirror/view";
import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { bestOf, matcher, type Range, type Search } from "../passages";
import { findTokens } from "../tokens";
import { FILLER } from "./chips";
import { isTodo } from "./numbered";
import { RAW_BLOCK } from "./lossless";

interface Asked {
  search: Search | null;
  current?: number | undefined;
}

interface Finding {
  search: Search | null;
  ranges: Range[];
  current: number;
}

const NOTHING: Finding = { search: null, ranges: [], current: 0 };

function look({ search, current }: Asked, rangesOf: (search: Search) => Range[], textOf: (range: Range) => string): Finding {
  if (!search?.query.trim()) return NOTHING;
  const ranges = rangesOf(search);
  return { search, ranges, current: Math.min(current ?? bestOf(ranges, textOf), Math.max(ranges.length - 1, 0)) };
}

const key = new PluginKey<Finding & { marks: DecorationSet }>("finding");

function rangesIn(doc: Node, search: Search): Range[] {
  const match = matcher(search);
  const ranges: Range[] = [];
  doc.descendants((node, at, parent) => {
    // Un bloc protégé est un champ de saisie : on le désigne en entier.
    if (node.type.name === RAW_BLOCK && match(String(node.attrs.source)).length) ranges.push({ from: at, to: at + node.nodeSize });
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, FILLER, FILLER);
    // Le texte d'une pastille ne se voit pas.
    const hidden = isTodo(parent) ? findTokens(text).filter(({ kind }) => kind !== "tag") : [];
    for (const { from, to } of match(text))
      if (!hidden.some((token) => from < token.to && to > token.from)) ranges.push({ from: at + 1 + from, to: at + 1 + to });
    return false;
  });
  return ranges;
}

function marked(doc: Node, asked: Asked) {
  const text = ({ from, to }: Range) => doc.textBetween(from, to, " ", " ");
  const finding = look(asked, (search) => rangesIn(doc, search), text);
  const marks = finding.ranges.map(({ from, to }, index) => {
    const attributes = { class: index === finding.current ? "found current" : "found" };
    return doc.nodeAt(from)?.type.name === RAW_BLOCK
      ? Decoration.node(from, to, attributes)
      : Decoration.inline(from, to, attributes);
  });
  return { ...finding, marks: marks.length ? DecorationSet.create(doc, marks) : DecorationSet.empty };
}

export const finding = Extension.create({
  name: "finding",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: () => ({ ...NOTHING, marks: DecorationSet.empty }),
          apply(tr, value) {
            const asked = tr.getMeta(key) as Asked | undefined;
            if (asked) return marked(tr.doc, asked);
            return tr.docChanged && value.search ? marked(tr.doc, value) : value;
          },
        },
        props: { decorations: (state) => key.getState(state)?.marks },
      }),
    ];
  },
});

export const richFinding = (state: EditorState): Finding => key.getState(state) ?? NOTHING;
export const askRich = (state: EditorState, asked: Asked) => state.tr.setMeta(key, asked).setMeta("addToHistory", false);

export const askSource = StateEffect.define<Asked>();

const inSource = (state: SourceState, asked: Asked) => {
  const text = state.doc.toString();
  return look(asked, (search) => matcher(search)(text), ({ from, to }) => text.slice(from, to));
};

export const sourceFinding = StateField.define<Finding>({
  create: () => NOTHING,
  update(value, tr) {
    const asked = tr.effects.find((effect) => effect.is(askSource))?.value as Asked | undefined;
    if (asked) return inSource(tr.state, asked);
    return tr.docChanged && value.search ? inSource(tr.state, value) : value;
  },
  provide: (field) =>
    EditorView.decorations.from(field, ({ ranges, current }) =>
      SourceMark.set(
        ranges.map(({ from, to }, index) =>
          SourceMark.mark({ class: index === current ? "found current" : "found" }).range(from, to),
        ),
      ),
    ),
});
