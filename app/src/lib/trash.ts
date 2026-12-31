import type { Notebook, NoteRow } from "./types";
import { t } from "./lang";

/** Une ligne de la corbeille : un carnet et ce qui est parti avec lui, des notes parties ensemble, ou une note seule. */
export interface Binned {
  key: string;
  /** Depuis quand. */
  at: string;
  /** `null` : une note seule. */
  notebook: Notebook | null;
  /** Le carnet est lui-même dans la corbeille. Sinon il est déjà revenu, et la ligne ne vaut que pour ses notes. */
  whole: boolean;
  notes: NoteRow[];
}

/** Durées proposées avant le ménage ; 0 : jamais. */
export const DURATIONS: [number, string][] = [
  [7, t("après 7 jours", "after 7 days")],
  [30, t("après 30 jours", "after 30 days")],
  [90, t("après 3 mois", "after 3 months")],
  [365, t("après 1 an", "after 1 year")],
  [0, t("jamais", "never")],
];

/** Ce qu'il en reste après une suppression définitive. */
export const GONE = t("Plus de restauration possible ensuite : seul l'historique du dépôt en garde la trace.", "Nothing can be restored after that: only the repository's history keeps a trace.");

const DAY = 86_400_000;

export const alone = (note: NoteRow): Binned => ({
  key: note.id,
  at: note.deleted!,
  notebook: null,
  whole: false,
  notes: [note],
});

/**
 * Le dernier supprimé d'abord. Une note supprimée avant son carnet n'est pas partie avec lui : elle garde sa ligne.
 * `live` : les carnets hors de la corbeille. L'un d'eux a pu en revenir avec une seule de ses notes ; les autres, parties
 * au même instant, restent ensemble.
 */
export function binned(notes: NoteRow[], notebooks: Notebook[], live: Notebook[] = []): Binned[] {
  const lineOf = (notebook: Notebook, at: string, whole: boolean): Binned => ({
    key: whole ? `c-${notebook.slug}` : `c-${notebook.slug}-${at}`,
    at,
    notebook,
    whole,
    notes: [],
  });
  const lines = new Map(notebooks.map((notebook) => [notebook.slug, lineOf(notebook, notebook.deleted!, true)]));
  const known = new Map([...live, ...notebooks].map((notebook) => [notebook.slug, notebook]));
  const together = new Map<string, Binned>();
  const others: Binned[] = [];
  for (const note of notes) {
    const at = note.deleted!;
    const line = note.notebook ? lines.get(note.notebook) : undefined;
    const notebook = note.notebook ? known.get(note.notebook) : undefined;
    if (line && at >= line.at) line.notes.push(note);
    else if (notebook) {
      const group = lineOf(notebook, at, false);
      if (!together.has(group.key)) together.set(group.key, group);
      together.get(group.key)!.notes.push(note);
    } else others.push(alone(note));
  }
  const groups = [...together.values()].map((line) => (line.notes.length > 1 ? line : alone(line.notes[0]!)));
  return [...lines.values(), ...groups, ...others].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** La note à montrer quand `id` n'est plus là : la suivante, sinon la précédente. `before` : l'ordre d'avant. */
export function nextOf(before: string[], now: string[], id: string): string | null {
  const left = new Set(now);
  const at = before.indexOf(id);
  return before.slice(at + 1).find((other) => left.has(other)) ?? before.slice(0, Math.max(at, 0)).findLast((other) => left.has(other)) ?? null;
}

/** Jours avant le ménage, 0 si c'est pour la prochaine synchro ; `null` : jamais. */
export function daysLeft(at: string, days: number, now = Date.now()): number | null {
  return days ? Math.max(0, Math.ceil((Date.parse(at) - now) / DAY + days)) : null;
}

/** « 1 carnet et 3 notes » */
export function tally(notebooks: number, notes: number): string {
  const count = (n: number, word: string) => (n ? [`${n} ${word}${n > 1 ? "s" : ""}`] : []);
  return [...count(notebooks, t("carnet", "notebook")), ...count(notes, "note")].join(t(" et ", " and "));
}
