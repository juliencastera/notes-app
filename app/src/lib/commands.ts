import { store } from "./store.svelte";
import { toggleTheme } from "./theme.svelte";
import { ui } from "./ui.svelte";

export interface Command {
  label: string;
  /** Ex. « Ctrl+Maj+L ». */
  keys?: string;
  /** Touche physique attendue avec Ctrl. */
  key?: string;
  shift?: boolean;
  run: () => void;
}

function focusSearch(): void {
  store.view = "notes";
  requestAnimationFrame(() => document.querySelector<HTMLInputElement>("#search")?.select());
}

export const commands: Command[] = [
  { label: "Nouvelle note", keys: "Ctrl+N", key: "n", run: () => void store.create() },
  { label: "Rechercher dans les notes", keys: "Ctrl+F", key: "f", run: focusSearch },
  { label: "Aller à une note ou une commande", keys: "Ctrl+K", key: "k", run: () => (ui.palette = "open") },
  { label: "Voir les notes", keys: "Ctrl+1", key: "1", run: () => (store.view = "notes") },
  { label: "Voir les todos", keys: "Ctrl+2", key: "2", run: () => (store.view = "todos") },
  { label: "Synchroniser", keys: "Ctrl+S", key: "s", run: () => void store.syncNow() },
  {
    label: "Passer du texte au Markdown",
    keys: "Ctrl+E",
    key: "e",
    run: () => ui.setMode(ui.mode === "rich" ? "source" : "rich"),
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
  { label: "Échéance et rappel", keys: "Ctrl+R", key: "r", run: () => (ui.reminder = ui.editor !== null) },
  { label: "Todo", keys: "Ctrl+T", key: "t", run: () => ui.editor?.run("todo") },
  { label: "Afficher ou masquer les carnets", keys: "Ctrl+Maj+B", key: "b", shift: true, run: () => (ui.sidebar = !ui.sidebar) },
  { label: "Thème clair ou sombre", keys: "Ctrl+Maj+L", key: "l", shift: true, run: toggleTheme },
];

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
  if (!command.key || !(event.ctrlKey || event.metaKey) || event.altKey) return false;
  // Sur un clavier AZERTY, « 1 » s'obtient avec Maj : on compare alors la touche physique.
  if (/\d/.test(command.key)) return event.code === `Digit${command.key}`;
  return event.key.toLowerCase() === command.key && event.shiftKey === (command.shift ?? false);
}
