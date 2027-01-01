/**
 * Passage Markdown ⇄ texte riche sans perte.
 *
 * Un bloc auquel on n'a pas touché est réécrit octet pour octet. Un bloc que l'éditeur riche déformerait n'est pas
 * converti : il devient un `rawBlock`, modifiable en source sur place.
 */
import type { JSONContent } from "@tiptap/core";
import type { MarkdownManager } from "@tiptap/markdown";
import type { Node as ProseMirrorNode, Schema } from "@tiptap/pm/model";

import { type Block, containsHtml, splitBlocks } from "./blocks";
import { compactTable } from "./table";

export const RAW_BLOCK = "rawBlock";

interface Origin {
  node: ProseMirrorNode;
  text: string;
  gap: string;
}

export interface Serialized {
  markdown: string;
  /** Position dans `markdown` de chaque bloc du document, pour garder sa place en changeant de mode. */
  offsets: number[];
}

export class LosslessDocument {
  private origins: Origin[] = [];
  private lead = "";

  /** `schema` doit être celui de l'éditeur : ProseMirror ne juge égaux que des nœuds du même schéma. */
  constructor(
    private readonly manager: MarkdownManager,
    private readonly schema: Schema,
  ) {}

  /** `null` : cette note ne peut être ouverte qu'en mode Markdown. */
  parse(source: string): JSONContent | null {
    const split = splitBlocks(source);
    if (!split) return null;
    this.lead = split.lead;
    const content = split.blocks.map((block, index) => {
      const node = this.toRich(block) ?? { type: RAW_BLOCK, attrs: { source: block.text } };
      return { ...node, attrs: { ...node.attrs, origin: index } };
    });
    this.origins = content.map((json, index) => {
      const { text, gap } = split.blocks[index]!;
      return { node: this.schema.nodeFromJSON(json), text, gap };
    });
    return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
  }

  serialize(doc: ProseMirrorNode): Serialized {
    const nodes: ProseMirrorNode[] = [];
    // Les paragraphes vides (dont celui que l'éditeur garde en fin de note) n'existent pas en Markdown.
    doc.forEach((node) => void nodes.push(node));

    let markdown = this.origins.length ? this.lead : "\n";
    const offsets: number[] = [];
    let previous: { index: number; untouched: boolean; gap: string; list: boolean } | undefined;
    for (const node of nodes) {
      if (node.type.name === "paragraph" && node.childCount === 0) {
        offsets.push(markdown.length);
        continue;
      }
      const index: number = node.attrs.origin ?? -1;
      const origin = this.origins[index];
      const untouched = origin !== undefined && origin.node.eq(node);
      const text = untouched ? origin.text : this.toMarkdown(node);
      if (!text) {
        offsets.push(markdown.length);
        continue;
      }
      const list = node.type.name === "bulletList" || node.type.name === "taskList";
      if (previous) {
        const follows = previous.index >= 0 && index === previous.index + 1;
        const intact = previous.untouched && untouched;
        const blank = previous.gap.split("\n").length > 2;
        markdown += follows && (intact || blank || (previous.list && list)) ? previous.gap : "\n\n";
      }
      offsets.push(markdown.length);
      markdown += text;
      previous = { index, untouched, gap: origin?.gap ?? "\n", list };
    }
    if (previous) {
      const last = previous.index === this.origins.length - 1;
      markdown += last && previous.gap ? previous.gap : "\n";
    }
    return { markdown, offsets };
  }

  /** Convertit un bloc, ou rend `undefined` si l'aller-retour en perdrait quelque chose. */
  private toRich(block: Block): JSONContent | undefined {
    if (block.token.type === "def" || containsHtml(block.token)) return undefined;
    const content = this.manager.parse(block.text).content ?? [];
    const [node] = content;
    if (content.length !== 1 || !node) return undefined;
    try {
      this.schema.nodeFromJSON(node).check();
    } catch {
      return undefined;
    }
    const back = this.write(node);
    const essence = (text: string) => skeleton(node.type === "table" ? bareRows(text) : text);
    return essence(back) === essence(block.text) ? node : undefined;
  }

  private toMarkdown(node: ProseMirrorNode): string {
    if (node.type.name === RAW_BLOCK) return node.attrs.source;
    return this.write(node.toJSON() as JSONContent);
  }

  private write(node: JSONContent): string {
    const text = this.manager.serialize({ type: "doc", content: [guarded(node)] }).trim().replaceAll(GUARD, "\\");
    return this.simplify(node.type === "table" ? compactTable(text) : text);
  }

  /**
   * TipTap échappe tout ce qui pourrait être du Markdown (`snake\_case`, `5 &lt; 6`, `\[^1\]`) et développe les URL
   * nues. On revient à l'écriture simple partout où la relecture donne le même résultat.
   */
  private simplify(text: string): string {
    const reference = JSON.stringify(this.manager.parse(text));
    const same = (candidate: string) => JSON.stringify(this.manager.parse(candidate)) === reference;
    // Les caractères d'abord : un lien ne se reconnaît qu'une fois son libellé débarrassé de ses échappements.
    return [ESCAPED_CHARACTER, EXPANDED_URL].reduce((current, pattern) => {
      const all = current.replace(pattern, shorten);
      if (all === current || same(all)) return all;
      let result = current;
      for (const match of [...current.matchAll(pattern)].reverse()) {
        const end = match.index + match[0].length;
        const candidate = result.slice(0, match.index) + shorten(match[0]) + result.slice(end);
        if (same(candidate)) result = candidate;
      }
      return result;
    }, text);
  }
}

/** Tient la place d'une barre oblique : TipTap doublerait une vraie. */
const GUARD = "\uE000";
/** Un texte qui commence comme un titre, une liste ou un trait, et là où l'arrêter. */
const MARKER = /^(\s*)(?:(?=#{1,6}(?:\s|$)|[-+*](?:\s|$)|[-=]+\s*$|~~~)|(\d{1,9})(?=[.)](?:\s|$)))/;

/** TipTap n'échappe pas ces débuts de ligne : « 1. » laissé en texte deviendrait une liste à la réouverture. */
function guarded(node: JSONContent): JSONContent {
  if (!node.content) return node;
  const content = node.content.map((child, index, all) => {
    const starts = node.type === "paragraph" && (index === 0 || all[index - 1]!.type === "hardBreak");
    if (!starts || child.type !== "text" || child.marks?.length) return guarded(child);
    return { ...child, text: child.text!.replace(MARKER, (_, space: string, number = "") => space + number + GUARD) };
  });
  return { ...node, content };
}

const ESCAPED_CHARACTER = /\\[!-/:-@[-`{-~]|&(?:lt|gt|amp);/g;
const EXPANDED_URL = /\[(https?:\/\/[^\]\s]+)\]\(\1\)/g;

function shorten(match: string): string {
  if (match.startsWith("\\")) return match.slice(1);
  if (match.startsWith("[")) return match.slice(1, match.indexOf("]"));
  return { "&lt;": "<", "&gt;": ">", "&amp;": "&" }[match] ?? match;
}

/** Les barres des deux bouts et les cellules vides en fin de ligne sont facultatives. */
function bareRows(table: string): string {
  return table
    .split("\n")
    .map((row) => `|${row.trim().replace(/^\|/, "").replace(/(?<!\\)(?:\s*\|)+$/, "")}`)
    .join("\n");
}

/**
 * Ce qui doit survivre à un aller-retour. N'ignore que la mise en page du source : espaces, choix entre `*`, `-`, `+`
 * et `_`, longueur des traits, échappements superflus. Un seul caractère de texte perdu rend le bloc intouchable.
 */
function skeleton(markdown: string): string {
  return markdown
    .replace(/\\([!-/:-@[-`{-~])/g, "$1")
    .replace(/<br\s*\/?>/gi, "<br>")
    .replace(/^(.+)\n=+$/gm, "# $1")
    .replace(/^(.+)\n-+$/gm, "## $1")
    .replace(/^[\s|:-]*\|[\s|:-]*$/gm, (row) => row.replace(/-+/g, "-"))
    .replace(/^(\s*)\d+[.)]/gm, "$1#.")
    .replace(/^(\s*(?:[-*+]|#\.)\s+)\[X\]/gm, "$1[x]")
    .replace(/\s+/g, "")
    .replace(/[*_+]/g, "-")
    .replace(/-{3,}/g, "---")
    .replace(/~{3,}/g, "```");
}
