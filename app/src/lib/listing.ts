/** La liste des notes, avec ses repères de date. Les hauteurs sont fixes : seules les lignes visibles existent. */
import { spanName } from "./dates";
import type { NoteRow } from "./types";

export const ROW = 76;
export const HEAD = 28;

export type Line = { top: number } & ({ head: string } | { note: NoteRow; index: number });

export interface Listing {
  lines: Line[];
  /** Haut de chaque note, son repère compris quand elle le suit. */
  tops: number[];
  height: number;
}

/** `dated` : faux pour une recherche, rangée par pertinence. Les épinglées restent en tête, sans repère. */
export function listing(notes: readonly NoteRow[], dated: boolean, now = new Date()): Listing {
  const lines: Line[] = [];
  const tops: number[] = [];
  let height = 0;
  let last = "";
  notes.forEach((note, index) => {
    const head = dated && !note.pinned ? spanName(note.updated, now) : "";
    tops.push(height);
    if (head && head !== last) {
      lines.push({ top: height, head });
      height += HEAD;
    }
    last = head;
    lines.push({ top: height, note, index });
    height += ROW;
  });
  return { lines, tops, height };
}

/** Les lignes à dessiner autour de ce qu'on voit. */
export function windowOf({ lines }: Listing, top: number, room: number, margin = 6 * ROW): Line[] {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lines[middle]!.top + ROW <= top - margin) low = middle + 1;
    else high = middle;
  }
  let end = low;
  while (end < lines.length && lines[end]!.top < top + room + margin) end++;
  return lines.slice(low, end);
}
