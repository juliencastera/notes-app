import type { Action, Found, NoteEditor, TableState } from "./editor/types";
import { type Pane, readPanes } from "./panes";
import type { Search } from "./passages";

export type Mode = "rich" | "source";

/** Une question avant un geste qu'on ne peut pas annuler. */
export interface Question {
  title: string;
  text: string;
  /** Le bouton qui le fait. */
  action: string;
  run: () => void;
}

/** Changer de langue recharge la page depuis les réglages : on y revient. */
function reopened(): boolean {
  const again = sessionStorage.getItem("settings") !== null;
  sessionStorage.removeItem("settings");
  return again;
}

/** Ce qui ne concerne que l'affichage. */
class Ui {
  sidebar = $state(true);
  /** Largeurs choisies sur ce PC ; sans choix, celle d'office. */
  panes = $state.raw(readPanes(localStorage.getItem("panes")));
  /** Sections repliées de la barre latérale, sur ce PC. */
  folded = $state.raw(new Set((localStorage.getItem("folded") ?? "").split(" ").filter(Boolean)));
  /** Mode concentration : plus que la page. */
  focus = $state(false);
  mode = $state<Mode>(localStorage.getItem("mode") === "source" ? "source" : "rich");
  palette = $state<"closed" | "open" | "link" | "file">("closed");
  editor = $state.raw<NoteEditor | null>(null);
  active = $state.raw<ReadonlySet<Action>>(new Set());
  reminder = $state(false);
  /** « Terminés aujourd'hui », sous les todos à faire. */
  doneToday = $state(localStorage.getItem("done-today") !== "closed");
  /** Choix de la taille d'un nouveau tableau. */
  tablePicker = $state(false);
  /** Le tableau où l'on écrit, en texte riche. */
  table = $state.raw<TableState | null>(null);
  /** Recherche dans le texte d'une note ; elle se ferme avec elle. */
  find = $state.raw<(Search & { note: string }) | null>(null);
  found = $state.raw<Found>({ total: 0, current: 0 });
  /** Notes tenues à la souris, et l'endroit de la barre latérale où elles iraient. */
  carry = $state.raw<{ ids: string[]; label: string; x: number; y: number; over: string | null } | null>(null);
  joplin = $state(false);
  /** La note dont la fenêtre « Partager » est ouverte. */
  sharing = $state<string | null>(null);
  question = $state.raw<Question | null>(null);
  /** `new-profile` : ouvre les réglages sur la saisie d'un profil. */
  settings = $state<"closed" | "open" | "new-profile">(reopened() ? "open" : "closed");
  /** Le guide des raccourcis, et l'écran où on les règle. */
  guide = $state(false);
  shortcuts = $state(false);
  /** Montre un instant le profil où l'on vient d'arriver. Le numéro repousse la fin quand on enchaîne. */
  arrival = $state(0);
  /** Todo commencé et pas encore ajouté, par profil. */
  readonly drafts = new Map<string, { draft: string; refused: string }>();
  closeAnyway = false;
  #farewell: ReturnType<typeof setTimeout> | undefined;

  announceProfile(): void {
    clearTimeout(this.#farewell);
    this.arrival++;
    this.#farewell = setTimeout(() => (this.arrival = 0), 1300);
  }

  toggleFocus(): void {
    this.focus = !this.focus;
    // Ce qui avait le focus vient peut-être de disparaître avec la liste.
    if (this.focus && !document.activeElement?.closest(".note-pane")) this.editor?.focus();
  }

  setMode(mode: Mode): void {
    this.mode = mode;
    localStorage.setItem("mode", mode);
  }

  setPane(pane: Pane, width: number | null): void {
    const { [pane]: _, ...others } = this.panes;
    this.panes = width === null ? others : { ...others, [pane]: width };
    localStorage.setItem("panes", JSON.stringify(this.panes));
  }

  fold(section: "notebooks" | "tags", closed = !this.folded.has(section)): void {
    const { folded } = this;
    this.folded = new Set(closed ? [...folded, section] : [...folded].filter((other) => other !== section));
    localStorage.setItem("folded", [...this.folded].join(" "));
  }

  toggleDoneToday(): void {
    this.doneToday = !this.doneToday;
    localStorage.setItem("done-today", this.doneToday ? "open" : "closed");
  }
}

export const ui = new Ui();
