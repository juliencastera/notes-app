import type { Action, NoteEditor, TableState } from "./editor/types";

export type Mode = "rich" | "source";

/** Ce qui ne concerne que l'affichage. */
class Ui {
  sidebar = $state(true);
  mode = $state<Mode>(localStorage.getItem("mode") === "source" ? "source" : "rich");
  palette = $state<"closed" | "open" | "link">("closed");
  editor = $state.raw<NoteEditor | null>(null);
  active = $state.raw<ReadonlySet<Action>>(new Set());
  reminder = $state(false);
  /** « Terminés aujourd'hui », sous les todos à faire. */
  doneToday = $state(localStorage.getItem("done-today") !== "closed");
  /** Choix de la taille d'un nouveau tableau. */
  tablePicker = $state(false);
  /** Le tableau où l'on écrit, en texte riche. */
  table = $state.raw<TableState | null>(null);
  joplin = $state(false);
  /** `new-profile` : ouvre les réglages sur la saisie d'un profil. */
  settings = $state<"closed" | "open" | "new-profile">("closed");
  closeAnyway = false;

  setMode(mode: Mode): void {
    this.mode = mode;
    localStorage.setItem("mode", mode);
  }

  toggleDoneToday(): void {
    this.doneToday = !this.doneToday;
    localStorage.setItem("done-today", this.doneToday ? "open" : "closed");
  }
}

export const ui = new Ui();
