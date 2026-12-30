/** Où des notes tenues à la souris peuvent aller : `notebook:<slug>`, `tag:<nom>` ou `trash`. */
import { store } from "./store.svelte";
import type { NoteRow } from "./types";

const kindOf = (target: string) => target.slice(0, target.indexOf(":") + 1);
const valueOf = (target: string) => target.slice(target.indexOf(":") + 1);

/** Les notes que cet endroit changerait. */
export function movedBy(target: string, notes: NoteRow[]): NoteRow[] {
  const value = valueOf(target);
  if (kindOf(target) === "notebook:") return notes.filter((note) => note.notebook !== value);
  if (kindOf(target) === "tag:") return notes.filter((note) => !note.tags.includes(value));
  return target === "trash" ? notes : [];
}

export function dropOn(target: string, ids: string[]): void {
  if (target === "trash") void store.remove(...ids);
  else if (kindOf(target) === "tag:") void store.tagNotes(ids, valueOf(target));
  else void store.fileNotes(ids, valueOf(target));
}

/** De combien une liste défile quand la souris approche d'un de ses bords. */
export function edgeSpeed(y: number, { top, bottom }: Pick<DOMRect, "top" | "bottom">): number {
  const edge = 32;
  const depth = y < top + edge ? y - top - edge : Math.max(0, y - bottom + edge);
  return Math.max(-edge, Math.min(depth, edge)) / 4;
}
