import { flushSync } from "svelte";

import type { TableAction } from "./editor/types";
import { keymap } from "./keymap.svelte";
import { combosOf, type CommandId, shortcutOf, SHORTCUTS } from "./shortcuts";
import { server } from "./server.svelte";
import { store } from "./store.svelte";
import { theme } from "./theme.svelte";
import { ui } from "./ui.svelte";
import { t } from "./lang";

export interface Command {
  id?: CommandId;
  label: string;
  run: () => void;
}

function showNotes(): void {
  ui.focus = false;
  store.view = "notes";
}

/** Revient aux notes là où on en était. Si leur liste est déjà sous les yeux, les montre toutes. */
function backToNotes(): void {
  const listed = store.view === "notes" && !(ui.focus && store.selectedId);
  if (listed) store.show({ kind: "all" });
  else showNotes();
}

/** Le champ, affiché tout de suite : à l'image suivante, les premières lettres tapées seraient allées dans la note. */
function field(id: "search" | "find"): HTMLInputElement | null {
  flushSync();
  return document.querySelector<HTMLInputElement>(`#${id}`);
}

function focusSearch(): void {
  showNotes();
  field("search")?.select();
}

/** Cherche dans le texte des notes, depuis la palette qui ne connaît que leurs titres. */
export function searchNotes(query: string): void {
  showNotes();
  store.search(query);
  field("search")?.focus();
}

function findHere(): void {
  const { editor, find } = ui;
  if (!editor || !store.selectedId) return focusSearch();
  const chosen = editor.selectedText();
  const query = chosen && chosen.length < 100 && !chosen.includes("\n") ? chosen : (find?.query ?? "");
  ui.find = { note: store.selectedId, query, words: false };
  field("find")?.select();
}

/** Le bouton n'existe que pour une note qui a assez de titres. */
function showOutline(): void {
  const button = document.querySelector<HTMLElement>("#outline");
  if (button) button.click();
  else store.say(t("Un sommaire apparaît à partir de trois titres dans la note", "An outline appears once the note has three headings"));
}

/** Depuis la liste ou les carnets, on cherche une note ; depuis une note, un passage. */
function findAround(): void {
  if (document.activeElement?.closest(".note-pane")) findHere();
  else focusSearch();
}

/** Une todo est une ligne de liste : le Markdown n'en met pas dans un tableau. */
function outsideTable(run: () => void): void {
  if (ui.editor?.inTable()) store.say(t("Pas de todo ni de rappel dans un tableau", "No todos or reminders inside a table"));
  else run();
}

/** Le profil d'après, en boucle. Rien de ce qu'on était en train d'écrire ne se perd. */
function nextProfile(): void {
  // Un formulaire rempli mais pas validé ne sait pas s'enregistrer seul : on ne le ferme pas à sa place.
  if (ui.reminder) return store.say(t("Enregistre ou ferme d'abord le rappel, puis change de profil", "Save or close the reminder first, then switch profile"));
  if (store.comparing) return store.say(t("Termine ou ferme d'abord la comparaison, puis change de profil", "Finish or close the comparison first, then switch profile"));
  // Un nom de carnet, un tag… s'enregistrent quand on quitte leur champ.
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  if (store.nextProfile()) ui.announceProfile();
}

/** Ouvre la fenêtre « Partager » sur la note qu'on lit. */
function share(): void {
  if (store.view !== "notes" || !store.selectedId) return store.say(t("Ouvre d'abord la note à partager", "Open the note to share first"));
  if (server.saved) ui.sharing = store.selectedId;
  else
    store.say(t("Pour partager une note, relie d'abord ton serveur", "To share a note, connect your server first"), "info", {
      label: t("Réglages", "Settings"),
      run: () => (ui.settings = "open"),
    });
}

/** Ce que fait chaque raccourci qui vaut partout. */
const RUN: Readonly<Record<CommandId, () => void>> = {
  "note.new": () => void store.create(),
  "search.all": focusSearch,
  "search.note": findHere,
  outline: showOutline,
  palette: () => (ui.palette = "open"),
  back: () => store.go(-1),
  forward: () => store.go(1),
  "view.notes": backToNotes,
  "view.todos": () => (store.view = "todos"),
  "view.trash": () => (store.view = "trash"),
  sync: () => void store.syncNow(),
  // Sans note sous les yeux, rien ne montrerait que le mode a changé.
  mode: () => ui.editor && ui.setMode(ui.mode === "rich" ? "source" : "rich"),
  conflicts: () => (store.conflicts.length ? store.show({ kind: "conflicts" }) : store.say(t("Aucun conflit", "No conflicts"))),
  "profile.next": nextProfile,
  "profile.new": () => (ui.settings = "new-profile"),
  settings: () => (ui.settings = "open"),
  share,
  joplin: () => (ui.joplin = true),
  link: () => ui.editor && (ui.palette = "link"),
  reminder: () => outsideTable(() => (ui.reminder = ui.editor !== null)),
  todo: () => outsideTable(() => ui.editor?.run("todo")),
  table: () => (ui.tablePicker = ui.editor !== null),
  sidebar: () => (ui.focus ? (ui.focus = false) : (ui.sidebar = !ui.sidebar)),
  focus: () => ui.toggleFocus(),
  theme: () => theme.toggle(),
  "shortcuts.guide": () => (ui.guide = !ui.guide),
  "shortcuts.edit": () => (ui.shortcuts = true),
};

export const command = (id: CommandId): Command & { id: CommandId } => ({ id, label: shortcutOf(id).label, run: RUN[id] });

/** Celles de la palette, dans l'ordre où elle les propose. */
export const commands = (Object.keys(RUN) as CommandId[]).map(command);

/** Ce qu'un raccourci fait de plus au clavier, selon l'endroit où l'on est. */
const PRESS: Partial<Record<CommandId, () => void>> = { "search.note": findAround };

/** Les touches d'office que l'éditeur ou le moteur web prendraient pour eux si on les a libérées : Ctrl+R recharge la page. */
const CLAIMED: ReadonlySet<string | null> = new Set(
  SHORTCUTS.flatMap((shortcut) =>
    !("fixed" in shortcut) && (shortcut.context === "global" || shortcut.context === "editor") ? [shortcut.key] : [],
  ),
);

/** Une frappe, avant l'éditeur et ses propres raccourcis. */
export function press(event: KeyboardEvent): void {
  const writing = ui.editor?.focused() ?? false;
  const found = keymap.find(event, writing ? ["global", "editor"] : ["global"]);
  const free = combosOf(event)[0];
  if (!found) {
    if (!free || !CLAIMED.has(free)) return;
    // Rendue à la liste, à un carnet, à la corbeille : c'est là qu'elle agit.
    if (!writing && [...keymap.keys.values()].some(({ key }) => key === free)) return;
  }
  event.preventDefault();
  event.stopPropagation();
  if (!found) return;
  if (found.action) return ui.editor?.run(found.action);
  const id = found.id as CommandId;
  // Derrière une fenêtre ouverte, on ne verrait pas ce que le raccourci a fait. Le guide, lui, s'ouvre par-dessus.
  if (id === "shortcuts.guide" || !document.querySelector("dialog[open]")) (PRESS[id] ?? RUN[id])();
}

const TABLE_ACTIONS: [TableAction, string][] = [
  ["rowAbove", t("Tableau : ligne au-dessus", "Table: row above")],
  ["rowBelow", t("Tableau : ligne en dessous", "Table: row below")],
  ["columnBefore", t("Tableau : colonne à gauche", "Table: column to the left")],
  ["columnAfter", t("Tableau : colonne à droite", "Table: column to the right")],
  ["left", t("Tableau : aligner la colonne à gauche", "Table: align the column left")],
  ["center", t("Tableau : centrer la colonne", "Table: center the column")],
  ["right", t("Tableau : aligner la colonne à droite", "Table: align the column right")],
  ["rowDelete", t("Tableau : supprimer la ligne", "Table: delete the row")],
  ["columnDelete", t("Tableau : supprimer la colonne", "Table: delete the column")],
  ["delete", t("Supprimer le tableau", "Delete the table")],
];

/** Tout le configurateur au clavier, quand le curseur est dans un tableau. */
export function tableCommands(): Command[] {
  const { editor } = ui;
  if (!editor?.inTable()) return [];
  return TABLE_ACTIONS.map(([action, label]) => ({ label, run: () => editor.editTable(action) }));
}

/** Aller directement à un autre profil, ou y ranger la note ouverte. */
export function profileCommands(): Command[] {
  const others = store.profiles.filter(({ slug }) => slug !== store.profile.slug);
  const { session } = store;
  return [
    ...others.map(({ slug, title }) => ({ label: t(`Passer à ${title}`, `Switch to ${title}`), run: () => store.switchTo(slug) })),
    ...(session
      ? others.map(({ slug, title }) => ({
          label: t(`Ranger cette note dans ${title}`, `Move this note to ${title}`),
          run: () => void store.moveTo(session.id, slug),
        }))
      : []),
  ];
}
