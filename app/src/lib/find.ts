import { nameOf } from "./names";
import { fold } from "./store.svelte";
import type { NoteRow } from "./types";

/** Les notes dont le titre contient tous les mots ; celles qui commencent par la saisie d'abord. */
export function findNotes(notes: NoteRow[], query: string, limit: number): NoteRow[] {
  const text = fold(query.trim());
  if (!text) return notes.slice(0, limit);
  const words = text.split(/\s+/);
  const found: NoteRow[] = [];
  const later: NoteRow[] = [];
  for (const note of notes) {
    const title = fold(nameOf(note));
    if (title.startsWith(text)) found.push(note);
    else if (words.every((word) => title.includes(word))) later.push(note);
    if (found.length >= limit) break;
  }
  return [...found, ...later].slice(0, limit);
}
