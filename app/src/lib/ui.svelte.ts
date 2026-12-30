import type { Action, NoteEditor } from "./editor/types";

export type Mode = "rich" | "source";

/** Ce qui ne concerne que l'affichage. */
class Ui {
  sidebar = $state(true);
  mode = $state<Mode>(localStorage.getItem("mode") === "source" ? "source" : "rich");
  palette = $state<"closed" | "open" | "link">("closed");
  editor = $state.raw<NoteEditor | null>(null);
  active = $state.raw<ReadonlySet<Action>>(new Set());
  reminder = $state(false);
  joplin = $state(false);
  /** `new-profile` : ouvre les réglages sur la saisie d'un profil. */
  settings = $state<"closed" | "open" | "new-profile">("closed");
  closeAnyway = false;

  setMode(mode: Mode): void {
    this.mode = mode;
    localStorage.setItem("mode", mode);
  }
}

export const ui = new Ui();
