import type { TableAction } from "./editor/types";
import { store } from "./store.svelte";
import { theme } from "./theme.svelte";
import { ui } from "./ui.svelte";

export interface Command {
  label: string;
  /** Ex. « Ctrl+Maj+L ». */
  keys?: string;
  /** Touche physique attendue avec Ctrl. */
  key?: string;
  shift?: boolean;
  /** Avec Alt au lieu de Ctrl. */
  alt?: boolean;
  /** Seule, sans Ctrl. */
  bare?: boolean;
  run: () => void;
  /** Ce que fait le raccourci, quand cela dépend de l'endroit où l'on est. */
  press?: () => void;
}

function showNotes(): void {
  ui.focus = false;
  store.view = "notes";
}

function focusSearch(): void {
  showNotes();
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#search")?.select());
}

function findHere(): void {
  const { editor, find } = ui;
  if (!editor || !store.selectedId) return focusSearch();
  const chosen = editor.selectedText();
  const query = chosen && chosen.length < 100 && !chosen.includes("\n") ? chosen : (find?.query ?? "");
  ui.find = { note: store.selectedId, query, words: false };
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#find")?.select());
}

/** Depuis la liste ou les carnets, on cherche une note ; depuis une note, un passage. */
function findAround(): void {
  if (document.activeElement?.closest(".note-pane")) findHere();
  else focusSearch();
}

/** Une todo est une ligne de liste : le Markdown n'en met pas dans un tableau. */
function outsideTable(run: () => void): void {
  if (ui.editor?.inTable()) store.say("Pas de todo ni de rappel dans un tableau");
  else run();
}

export const commands: Command[] = [
  { label: "Nouvelle note", keys: "Ctrl+N", key: "n", run: () => void store.create() },
  { label: "Rechercher dans les notes", keys: "Ctrl+Maj+F", key: "f", shift: true, run: focusSearch },
  { label: "Rechercher dans la note ouverte", keys: "Ctrl+F", key: "f", run: findHere, press: findAround },
  { label: "Aller à une note, un carnet, un tag ou une commande", keys: "Ctrl+K", key: "k", run: () => (ui.palette = "open") },
  { label: "Revenir à la note d'avant", keys: "Alt+←", key: "arrowleft", alt: true, run: () => store.go(-1) },
  { label: "Repartir vers la note d'après", keys: "Alt+→", key: "arrowright", alt: true, run: () => store.go(1) },
  { label: "Voir les notes", keys: "Ctrl+1", key: "1", run: showNotes },
  { label: "Voir les todos", keys: "Ctrl+2", key: "2", run: () => (store.view = "todos") },
  { label: "Voir la corbeille", keys: "Ctrl+3", key: "3", run: () => (store.view = "trash") },
  { label: "Synchroniser", keys: "Ctrl+S", key: "s", run: () => void store.syncNow() },
  {
    label: "Passer du texte au Markdown",
    keys: "Ctrl+E",
    key: "e",
    // Sans note sous les yeux, rien ne montrerait que le mode a changé.
    run: () => ui.editor && ui.setMode(ui.mode === "rich" ? "source" : "rich"),
  },
  {
    label: "Voir les conflits",
    run: () => (store.conflicts.length ? store.show({ kind: "conflicts" }) : store.say("Aucun conflit")),
  },
  { label: "Profil suivant", keys: "Ctrl+Maj+P", key: "p", shift: true, run: () => store.nextProfile() },
  { label: "Nouveau profil", run: () => (ui.settings = "new-profile") },
  { label: "Réglages", keys: "Ctrl+,", key: ",", run: () => (ui.settings = "open") },
  { label: "Importer depuis Joplin", run: () => (ui.joplin = true) },
  { label: "Citer une note", keys: "Ctrl+L", key: "l", run: () => ui.editor && (ui.palette = "link") },
  { label: "Échéance et rappel", keys: "Ctrl+R", key: "r", run: () => outsideTable(() => (ui.reminder = ui.editor !== null)) },
  { label: "Todo", keys: "Ctrl+T", key: "t", run: () => outsideTable(() => ui.editor?.run("todo")) },
  {
    label: "Insérer un tableau",
    keys: "Ctrl+Maj+T",
    key: "t",
    shift: true,
    run: () => (ui.tablePicker = ui.editor !== null),
  },
  { label: "Afficher ou masquer les carnets", keys: "Ctrl+Maj+B", key: "b", shift: true, run: () => (ui.focus ? (ui.focus = false) : (ui.sidebar = !ui.sidebar)) },
  { label: "Mode concentration : plus que la page", keys: "F11", key: "f11", bare: true, run: () => ui.toggleFocus() },
  { label: "Thème clair ou sombre", keys: "Ctrl+Maj+L", key: "l", shift: true, run: () => theme.toggle() },
];

const TABLE_ACTIONS: [TableAction, string][] = [
  ["rowAbove", "Tableau : ligne au-dessus"],
  ["rowBelow", "Tableau : ligne en dessous"],
  ["columnBefore", "Tableau : colonne à gauche"],
  ["columnAfter", "Tableau : colonne à droite"],
  ["left", "Tableau : aligner la colonne à gauche"],
  ["center", "Tableau : centrer la colonne"],
  ["right", "Tableau : aligner la colonne à droite"],
  ["rowDelete", "Tableau : supprimer la ligne"],
  ["columnDelete", "Tableau : supprimer la colonne"],
  ["delete", "Supprimer le tableau"],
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
    ...others.map(({ slug, title }) => ({ label: `Passer à ${title}`, run: () => store.switchTo(slug) })),
    ...(session
      ? others.map(({ slug, title }) => ({
          label: `Ranger cette note dans ${title}`,
          run: () => void store.moveTo(session.id, slug),
        }))
      : []),
  ];
}

export function matches(event: KeyboardEvent, command: Command): boolean {
  if (command.bare) return event.key.toLowerCase() === command.key && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
  if (command.alt) {
    return event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key.toLowerCase() === command.key;
  }
  if (!command.key || !(event.ctrlKey || event.metaKey) || event.altKey) return false;
  // Sur un clavier AZERTY, « 1 » s'obtient avec Maj : on compare alors la touche physique.
  if (/\d/.test(command.key)) return event.code === `Digit${command.key}`;
  return event.key.toLowerCase() === command.key && event.shiftKey === (command.shift ?? false);
}
