import type { Notebook, NoteRow } from "./types";

/** Une ligne de la corbeille : un carnet et ce qui est parti avec lui, ou une note seule. */
export interface Binned {
  key: string;
  /** Depuis quand. */
  at: string;
  notebook: Notebook | null;
  notes: NoteRow[];
}

/** Durées proposées avant le ménage ; 0 : jamais. */
export const DURATIONS: [number, string][] = [
  [7, "après 7 jours"],
  [30, "après 30 jours"],
  [90, "après 3 mois"],
  [365, "après 1 an"],
  [0, "jamais"],
];

/** Ce qu'il en reste après une suppression définitive. */
export const GONE = "Plus de restauration possible ensuite : seul l'historique du dépôt en garde la trace.";

const DAY = 86_400_000;

/** Le dernier supprimé d'abord. Une note supprimée avant son carnet n'est pas partie avec lui : elle garde sa ligne. */
export function binned(notes: NoteRow[], notebooks: Notebook[]): Binned[] {
  const lines = new Map<string, Binned>(
    notebooks.map((notebook) => [notebook.slug, { key: `c-${notebook.slug}`, at: notebook.deleted!, notebook, notes: [] }]),
  );
  const alone: Binned[] = [];
  for (const note of notes) {
    const line = note.notebook ? lines.get(note.notebook) : undefined;
    if (line && note.deleted! >= line.at) line.notes.push(note);
    else alone.push({ key: note.id, at: note.deleted!, notebook: null, notes: [note] });
  }
  return [...lines.values(), ...alone].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** Jours avant le ménage, 0 si c'est pour la prochaine synchro ; `null` : jamais. */
export function daysLeft(at: string, days: number, now = Date.now()): number | null {
  return days ? Math.max(0, Math.ceil((Date.parse(at) - now) / DAY + days)) : null;
}

/** « 1 carnet et 3 notes » */
export function tally(notebooks: number, notes: number): string {
  const count = (n: number, word: string) => (n ? [`${n} ${word}${n > 1 ? "s" : ""}`] : []);
  return [...count(notebooks, "carnet"), ...count(notes, "note")].join(" et ");
}
