/** Un texte brut écrit en Markdown, collé : il s'affiche tout de suite comme la note rouverte le montrerait. */
import type { JSONContent } from "@tiptap/core";
import type { MarkdownManager } from "@tiptap/markdown";
import { type ResolvedPos, Slice } from "@tiptap/pm/model";

import { LosslessDocument, RAW_BLOCK } from "./lossless";

/** Ce qui, en début de ligne, annonce un titre, une liste, une citation ou un tableau. */
const MARKER = /^\s*(#{1,6} |[-*+] |\d{1,9}[.)] |> |\|.*\|\s*$)/;
const FENCE = /^\s*(```|~~~)/;

/** Chaque ligne simple reste un paragraphe, comme pour tout texte collé : le Markdown les joindrait. */
function spaced(text: string): string {
  const lines: string[] = [];
  let fenced = false;
  let loose = false;
  for (const line of text.split(/\r\n?|\n/)) {
    const fence = FENCE.test(line);
    const free = !fenced && !fence && !MARKER.test(line) && !/^\s/.test(line) && line !== "";
    if (!fenced && lines.at(-1)?.trim() && line.trim() && (free || loose)) lines.push("");
    lines.push(line);
    if (fence) fenced = !fenced;
    loose = free;
  }
  return lines.join("\n");
}

/** `null` : rien de tout cela, le texte se colle tel quel. */
export function markdownSlice(text: string, $at: ResolvedPos, manager: MarkdownManager): Slice | null {
  const lines = text.trim().split(/\r\n?|\n/);
  if (!lines.some((line) => MARKER.test(line) || FENCE.test(line))) return null;
  // Un bout de ligne se glisse dans la phrase ; une cellule ne reçoit que du texte.
  if (lines.length === 1 && $at.parent.content.size) return null;
  if (Array.from({ length: $at.depth }, (_, depth) => $at.node(depth + 1)).some(({ type }) => type.name === "table")) return null;
  const { schema } = $at.doc.type;
  const content = new LosslessDocument(manager, schema).parse(spaced(text.trim()))?.content;
  if (!content) return null;
  // Le numéro de bloc ne vaut que dans le texte d'où il vient.
  const fresh = content.flatMap(({ attrs, ...node }): JSONContent[] => {
    if (node.type !== RAW_BLOCK) return [{ ...node, attrs: { ...attrs, origin: null } }];
    // Du HTML : il reste du texte, comme dans tout collage.
    const rows = (attrs!.source as string).split("\n").filter((row) => row.trim());
    return rows.map((row) => ({ type: "paragraph", content: [{ type: "text", text: row }] }));
  });
  return Slice.maxOpen(schema.nodeFromJSON({ type: "doc", content: fresh }).content);
}
