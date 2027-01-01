/**
 * Tous les raccourcis : seule source de vérité. Les gestionnaires, les réglages, le guide et les infobulles lisent cette
 * liste. En ajouter un : une ligne ici, et ce qu'il fait dans `commands.ts` s'il vaut partout.
 *
 * Une combinaison s'écrit `Mod+Alt+Shift+Touche`, dans cet ordre. `Mod` : Ctrl, ou ⌘ sur un Mac.
 */
import type { Action } from "./editor/types";
import { t } from "./lang";

export type Context = "global" | "editor" | "find" | "list" | "notebooks" | "trash" | "past" | "compare";

export interface Shortcut {
  id: string;
  label: string;
  category: Category;
  /** Où il agit. Deux raccourcis d'endroits différents peuvent partager une combinaison. */
  context: Context;
  /** `null` : aucune touche d'office. */
  key: string | null;
  /** Ce qu'on y gagne ; sa présence le met en avant dans le guide. */
  why?: string;
  /** Mise en forme appliquée au texte. */
  action?: Action;
  /** Touche d'usage du système ou de l'éditeur : elle se montre, mais ne se change pas. */
  fixed?: true;
  /** Ses autres combinaisons. */
  more?: readonly string[];
}

/** Dans l'ordre où elles se montrent. */
export const CATEGORIES = {
  move: t("Se déplacer", "Getting around"),
  notes: "Notes",
  write: t("Écrire", "Writing"),
  profiles: t("Profils et synchro", "Profiles and sync"),
  view: t("Affichage", "View"),
  past: t("Corbeille et versions", "Trash and versions"),
  fixed: t("Touches fixes", "Fixed keys"),
} as const;
type Category = keyof typeof CATEGORIES;

export const PLACES: Readonly<Record<Context, string>> = {
  global: t("partout", "everywhere"),
  editor: t("dans le texte d'une note", "in a note's text"),
  find: t("en cherchant dans la note", "while searching in the note"),
  list: t("dans la liste des notes", "in the list of notes"),
  notebooks: t("sur un carnet", "on a notebook"),
  trash: t("dans la corbeille", "in the trash"),
  past: t("dans les versions précédentes", "in the previous versions"),
  compare: t("en comparant un conflit", "while comparing a conflict"),
};

export const SHORTCUTS = [
  {
    id: "palette",
    label: t("Aller à une note, un carnet, un tag ou une commande", "Go to a note, a notebook, a tag or a command"),
    category: "move",
    context: "global",
    key: "Mod+K",
    why: t("Tape trois lettres d'un titre et tu y es, sans toucher la souris. Toutes les commandes s'y trouvent aussi.", "Type three letters of a title and you're there, without touching the mouse. Every command is in there too."),
  },
  { id: "search.all", label: t("Rechercher dans les notes", "Search in notes"), category: "move", context: "global", key: "Mod+Shift+F" },
  {
    id: "search.note",
    label: t("Rechercher dans la note ouverte", "Find in the open note"),
    category: "move",
    context: "global",
    key: "Mod+F",
    why: t("Depuis une note, il trouve un passage. Depuis la liste, il cherche dans toutes les notes.", "From a note, it finds a passage. From the list, it searches all notes."),
  },
  { id: "outline", label: t("Sommaire de la note", "Note outline"), category: "move", context: "global", key: null },
  {
    id: "back",
    label: t("Revenir à la note d'avant", "Back to the previous note"),
    category: "move",
    context: "global",
    key: "Alt+ArrowLeft",
    why: t("Tu as suivi un lien pour vérifier un détail : tu reviens où tu écrivais.", "You followed a link to check something: you're back where you were writing."),
  },
  { id: "forward", label: t("Repartir vers la note d'après", "Forward to the next note"), category: "move", context: "global", key: "Alt+ArrowRight" },
  { id: "view.notes", label: t("Voir les notes, puis toutes les notes", "See the notes, then all notes"), category: "move", context: "global", key: "Mod+1" },
  { id: "view.todos", label: t("Voir les todos", "See the todos"), category: "move", context: "global", key: "Mod+2" },
  { id: "view.trash", label: t("Voir la corbeille", "See the trash"), category: "move", context: "global", key: "Mod+3" },
  { id: "conflicts", label: t("Voir les conflits", "See the conflicts"), category: "move", context: "global", key: null },

  {
    id: "note.new",
    label: t("Nouvelle note", "New note"),
    category: "notes",
    context: "global",
    key: "Mod+N",
    why: t("Une idée passe : une page vide s'ouvre, le curseur déjà dans le titre.", "Got an idea: a blank page opens, with the cursor already in the title."),
  },
  { id: "list.all", label: t("Choisir toutes les notes", "Select all notes"), category: "notes", context: "list", key: "Mod+A" },
  { id: "list.delete", label: t("Supprimer les notes choisies", "Delete the selected notes"), category: "notes", context: "list", key: "Delete" },
  { id: "notebook.up", label: t("Monter le carnet", "Move the notebook up"), category: "notes", context: "notebooks", key: "Alt+ArrowUp" },
  { id: "notebook.down", label: t("Descendre le carnet", "Move the notebook down"), category: "notes", context: "notebooks", key: "Alt+ArrowDown" },
  {
    id: "share",
    label: t("Partager la note par un lien", "Share the note with a link"),
    category: "notes",
    context: "global",
    key: "Mod+Shift+E",
    why: t("Entrée, et le lien est copié : celui à qui tu l'envoies lit la note dans son navigateur, sans compte.", "Press Enter and the link is copied: whoever you send it to reads the note in their browser, no account needed."),
  },
  { id: "joplin", label: t("Importer depuis Joplin", "Import from Joplin"), category: "notes", context: "global", key: null },

  { id: "todo", label: "Todo", category: "write", context: "global", key: "Mod+T" },
  {
    id: "reminder",
    label: t("Échéance et rappel", "Due date and reminder"),
    category: "write",
    context: "global",
    key: "Mod+R",
    why: t("Sur n'importe quelle ligne : choisis « 30 min » ou « Demain matin ». Avec ton serveur, Telegram te prévient.", "On any line: pick “30 min” or “Tomorrow morning”. With your server, Telegram lets you know."),
  },
  {
    id: "link",
    label: t("Citer une note", "Link to a note"),
    category: "write",
    context: "global",
    key: "Mod+L",
    why: t("Relie ce que tu écris à une autre note, ou crée-la au passage.", "Link what you're writing to another note, or create it on the way."),
  },
  { id: "table", label: t("Insérer un tableau", "Insert a table"), category: "write", context: "global", key: "Mod+Shift+T" },
  { id: "mode", label: t("Passer du texte au Markdown", "Switch between text and Markdown"), category: "write", context: "global", key: "Mod+E" },
  { id: "bold", label: t("Gras", "Bold"), category: "write", context: "editor", key: "Mod+B", action: "bold" },
  { id: "italic", label: t("Italique", "Italic"), category: "write", context: "editor", key: "Mod+I", action: "italic" },
  { id: "strike", label: t("Barré", "Strikethrough"), category: "write", context: "editor", key: "Mod+Shift+S", action: "strike" },
  { id: "code", label: "Code", category: "write", context: "editor", key: null, action: "code" },
  { id: "bullets", label: t("Liste à puces", "Bulleted list"), category: "write", context: "editor", key: "Mod+Shift+8", action: "bullets" },
  { id: "numbers", label: t("Liste numérotée", "Numbered list"), category: "write", context: "editor", key: "Mod+Shift+7", action: "numbers" },
  { id: "todos", label: t("Liste de todos", "Todo list"), category: "write", context: "editor", key: "Mod+Shift+9", action: "todo" },
  { id: "quote", label: t("Citation", "Quote"), category: "write", context: "editor", key: null, action: "quote" },
  { id: "paragraph", label: t("Texte simple", "Plain text"), category: "write", context: "editor", key: "Mod+Alt+0", action: "paragraph" },
  { id: "heading1", label: t("Titre 1", "Heading 1"), category: "write", context: "editor", key: "Mod+Alt+1", action: "heading1" },
  { id: "heading2", label: t("Titre 2", "Heading 2"), category: "write", context: "editor", key: "Mod+Alt+2", action: "heading2" },
  { id: "heading3", label: t("Titre 3", "Heading 3"), category: "write", context: "editor", key: "Mod+Alt+3", action: "heading3" },

  {
    id: "profile.next",
    label: t("Profil suivant", "Next profile"),
    category: "profiles",
    context: "global",
    key: "Mod+Shift+P",
    why: t("Du boulot au perso et retour, sans quitter le clavier. Chaque profil rouvre la note où tu l'avais laissé.", "From work to personal and back, without leaving the keyboard. Each profile reopens the note you left there."),
  },
  { id: "profile.new", label: t("Nouveau profil", "New profile"), category: "profiles", context: "global", key: null },
  { id: "sync", label: t("Synchroniser", "Sync"), category: "profiles", context: "global", key: "Mod+S" },

  { id: "sidebar", label: t("Afficher ou masquer les carnets", "Show or hide the notebooks"), category: "view", context: "global", key: "Mod+Shift+B" },
  {
    id: "focus",
    label: t("Mode concentration : plus que la page", "Focus mode: nothing but the page"),
    category: "view",
    context: "global",
    key: "F11",
    why: t("Listes et outils s'effacent pour écrire. La même touche les ramène.", "Lists and tools step aside so you can write. The same key brings them back."),
  },
  { id: "theme", label: t("Thème clair ou sombre", "Light or dark theme"), category: "view", context: "global", key: "Mod+Shift+L" },
  { id: "settings", label: t("Réglages", "Settings"), category: "view", context: "global", key: "Mod+," },
  { id: "shortcuts.guide", label: t("Guide des raccourcis", "Keyboard shortcuts"), category: "view", context: "global", key: "F1" },
  { id: "shortcuts.edit", label: t("Personnaliser les raccourcis", "Customize shortcuts"), category: "view", context: "global", key: null },

  { id: "trash.restore", label: t("Restaurer depuis la corbeille", "Restore from the trash"), category: "past", context: "trash", key: "Mod+Enter" },
  { id: "trash.erase", label: t("Supprimer définitivement", "Delete permanently"), category: "past", context: "trash", key: "Delete" },
  { id: "trash.previous", label: t("Note précédente dans la corbeille", "Previous note in the trash"), category: "past", context: "trash", key: "Alt+ArrowUp" },
  { id: "trash.next", label: t("Note suivante dans la corbeille", "Next note in the trash"), category: "past", context: "trash", key: "Alt+ArrowDown" },
  { id: "past.restore", label: t("Revenir à la version montrée", "Go back to the version shown"), category: "past", context: "past", key: "Mod+Enter" },
  { id: "compare.finish", label: t("Réunir les deux versions d'un conflit", "Merge both versions of a conflict"), category: "past", context: "compare", key: "Mod+Enter" },

  { id: "copy", label: t("Copier", "Copy"), category: "fixed", context: "global", key: "Mod+C", fixed: true },
  { id: "cut", label: t("Couper", "Cut"), category: "fixed", context: "global", key: "Mod+X", fixed: true },
  { id: "paste", label: t("Coller", "Paste"), category: "fixed", context: "global", key: "Mod+V", fixed: true },
  { id: "undo", label: t("Annuler la frappe", "Undo typing"), category: "fixed", context: "editor", key: "Mod+Z", fixed: true },
  { id: "redo", label: t("Rétablir la frappe", "Redo typing"), category: "fixed", context: "editor", key: "Mod+Y", more: ["Mod+Shift+Z"], fixed: true },
  { id: "all", label: t("Tout sélectionner", "Select all"), category: "fixed", context: "editor", key: "Mod+A", fixed: true },
  { id: "break", label: t("Aller à la ligne sans nouveau paragraphe", "New line without a new paragraph"), category: "fixed", context: "editor", key: "Shift+Enter", fixed: true },
  { id: "codeblock", label: t("Bloc de code", "Code block"), category: "fixed", context: "editor", key: "Mod+Alt+C", fixed: true },
  { id: "headings", label: t("Titres 4 à 6", "Headings 4 to 6"), category: "fixed", context: "editor", key: "Mod+Alt+4", more: ["Mod+Alt+5", "Mod+Alt+6"], fixed: true },
  { id: "line.move", label: t("Déplacer la ligne, en Markdown", "Move the line, in Markdown"), category: "fixed", context: "editor", key: "Alt+ArrowUp", more: ["Alt+ArrowDown"], fixed: true },
  { id: "line.delete", label: t("Supprimer la ligne, en Markdown", "Delete the line, in Markdown"), category: "fixed", context: "editor", key: "Mod+Shift+K", fixed: true },
  { id: "find.next", label: t("Passage suivant", "Next match"), category: "fixed", context: "find", key: "Enter", fixed: true },
  { id: "find.previous", label: t("Passage précédent", "Previous match"), category: "fixed", context: "find", key: "Shift+Enter", fixed: true },
  { id: "list.walk", label: t("Parcourir la liste", "Move through the list"), category: "fixed", context: "list", key: "ArrowUp", more: ["ArrowDown"], fixed: true },
  { id: "list.extend", label: t("Choisir plusieurs notes", "Select several notes"), category: "fixed", context: "list", key: "Shift+ArrowUp", more: ["Shift+ArrowDown"], fixed: true },
  { id: "list.open", label: t("Écrire dans la note choisie", "Write in the selected note"), category: "fixed", context: "list", key: "Enter", fixed: true },
  { id: "close", label: t("Fermer ou annuler", "Close or cancel"), category: "fixed", context: "global", key: "Escape", fixed: true },
] as const satisfies readonly Shortcut[];

type Entry = (typeof SHORTCUTS)[number];
export type ShortcutId = Entry["id"];
/** Ceux que `commands.ts` exécute. */
export type CommandId = Exclude<Extract<Entry, { context: "global" }>, { fixed: true }>["id"];

const BY_ID = new Map<string, Shortcut>(SHORTCUTS.map((shortcut) => [shortcut.id, shortcut]));
export const shortcutOf = (id: string): Shortcut => BY_ID.get(id)!;

/* ——— Combinaisons ——— */

export const os = /Mac/i.test(navigator.userAgent) ? "mac" : /Windows/i.test(navigator.userAgent) ? "windows" : "linux";

const NAMES: Readonly<Record<string, string>> = {
  Shift: t("Maj", "Shift"),
  Mod: "Ctrl",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Enter: t("Entrée", "Enter"),
  Escape: t("Échap", "Esc"),
  Delete: t("Suppr", "Del"),
  Insert: t("Inser", "Ins"),
  Backspace: t("Retour arrière", "Backspace"),
  Space: t("Espace", "Space"),
  Tab: "Tab",
  Home: t("Début", "Start"),
  End: t("Fin", "End"),
  PageUp: t("Page haut", "Page Up"),
  PageDown: t("Page bas", "Page Down"),
  Plus: "+",
  ...(os === "mac" && { Mod: "⌘", Alt: "⌥", Shift: "⇧", Enter: "↩", Escape: "esc", Delete: "⌦", Backspace: "⌫" }),
};

const COMBO = /^(Mod\+)?(Alt\+)?(Shift\+)?([^\s+]|F([1-9]|1\d|2[0-4])|Num\d|[A-Z][a-z]+([A-Z][a-z]+)?)$/;

/** Rend la combinaison si elle a un sens ici. Celle d'une version plus récente, ou abîmée, ne vaut rien. */
export function readCombo(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const key = COMBO.exec(text)?.[4];
  if (!key || (key.length === 1 && key !== key.toUpperCase())) return null;
  return key.length === 1 || /^(F\d+|Num\d)$/.test(key) || (key in NAMES && !["Mod", "Alt", "Shift"].includes(key)) ? text : null;
}

/** Les touches, comme gravées sur le clavier. */
export function keysOf(combo: string): string[] {
  return combo.split("+").map((key) => NAMES[key] ?? (/^Num\d$/.test(key) ? t(`${key.slice(3)} (pavé)`, `${key.slice(3)} (numpad)`) : key));
}

/** Ex. « Ctrl+Maj+L ». */
export const written = (combo: string): string => keysOf(combo).join(os === "mac" ? "" : "+");

const MODIFIERS = ["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "NumLock", "Fn", "Dead", "Process", "Unidentified"];

export const heldKeys = (event: KeyboardEvent): string[] => [
  ...(event.ctrlKey || event.metaKey ? ["Mod"] : []),
  ...(event.altKey ? ["Alt"] : []),
  ...(event.shiftKey ? ["Shift"] : []),
];

/** La combinaison frappée ; `null` tant qu'il n'y a que Ctrl, Alt ou Maj, ou quand AltGr écrit un caractère. */
export function comboOf(event: KeyboardEvent): string | null {
  if (MODIFIERS.includes(event.key) || event.getModifierState("AltGraph")) return null;
  let { key } = event;
  // Sur un clavier AZERTY, « 1 » s'obtient avec Maj : on lit alors la touche physique.
  const digit = /^(Digit|Numpad)(\d)$/.exec(event.code);
  if (digit?.[1] === "Digit") key = digit[2]!;
  else if (digit && key.length === 1) key = `Num${digit[2]}`;
  else if (os === "mac" && event.altKey && /^Key[A-Z]$/.test(event.code)) key = event.code.slice(3);
  else if (key === " ") key = "Space";
  else if (key === "+") key = "Plus";
  else if (key.length === 1) key = key.toUpperCase();
  return [...heldKeys(event), key].join("+");
}

/** Ce à quoi la frappe peut répondre, du plus exact au moins exact : Ctrl+Maj+1 vaut Ctrl+1 s'il n'a pas d'autre sens. */
export function combosOf(event: KeyboardEvent): string[] {
  const combo = comboOf(event);
  if (!combo) return [];
  return /^Mod\+Shift\+\d$/.test(combo) ? [combo, combo.replace("Shift+", "")] : [combo];
}

/* ——— Couches ——— */

/** Raccourci désactivé. */
export const OFF = "none";
/** Ce qu'on a changé, par identifiant : une combinaison, ou `none`. */
export type Layer = Readonly<Record<string, string>>;
export type Origin = "local" | "synced" | "default";

export interface Binding {
  /** Combinaison qui agit vraiment. */
  key: string | null;
  /** Celle qu'on a voulue. */
  wanted: string | null;
  origin: Origin;
  /** Un autre raccourci, prioritaire, occupe la combinaison voulue. */
  maskedBy: string | null;
}

export type Keys = ReadonlyMap<string, Binding>;

const RANKS: readonly Origin[] = ["local", "synced", "default"];

export const overlap = (a: Context, b: Context): boolean => a === b || a === "global" || b === "global";

/** Une valeur illisible ne compte pas : la couche suivante répond. */
export function readKey(layer: Layer, id: string): string | null | undefined {
  const value = Object.hasOwn(layer, id) ? layer[id] : undefined;
  return value === OFF ? null : (readCombo(value) ?? undefined);
}

/**
 * Réglage de ce PC, sinon réglage synchronisé, sinon touche d'office. Si deux raccourcis veulent encore la même
 * combinaison (deux PC réglés chacun de leur côté), le même ordre décide, puis celui de la liste.
 */
export function resolve(local: Layer, synced: Layer | null): Keys {
  const keys = new Map<string, Binding>();
  for (const { id, key, fixed } of SHORTCUTS as readonly Shortcut[]) {
    const here = fixed ? undefined : readKey(local, id);
    const shared = fixed || !synced ? undefined : readKey(synced, id);
    const origin = here !== undefined ? "local" : shared !== undefined ? "synced" : "default";
    const wanted = here !== undefined ? here : shared !== undefined ? shared : key;
    keys.set(id, { key: wanted, wanted, origin, maskedBy: null });
  }
  const rank = ({ id, fixed }: Shortcut) => (fixed ? -1 : RANKS.indexOf(keys.get(id)!.origin));
  const taken: Shortcut[] = [];
  for (const shortcut of (SHORTCUTS as readonly Shortcut[]).toSorted((a, b) => rank(a) - rank(b))) {
    const binding = keys.get(shortcut.id)!;
    if (!binding.wanted) continue;
    const holder = taken.find((other) => overlap(other.context, shortcut.context) && allKeys(other, keys).includes(binding.wanted!));
    if (holder) keys.set(shortcut.id, { ...binding, key: null, maskedBy: holder.id });
    else taken.push(shortcut);
  }
  return keys;
}

/** Toutes les combinaisons d'un raccourci. */
export function allKeys(shortcut: Shortcut, keys: Keys): string[] {
  const { key } = keys.get(shortcut.id)!;
  return key ? [key, ...(shortcut.more ?? [])] : [];
}

/* ——— Choisir une combinaison ——— */

export interface Verdict {
  /** Pourquoi elle est impossible. */
  refusal?: string;
  /** Les raccourcis à qui elle serait retirée. */
  conflicts: Shortcut[];
  /** Le système peut la garder pour lui. */
  warning?: string;
}

const RESERVED: Readonly<Record<string, string>> = {
  "Alt+F4": t("ferme la fenêtre", "closes the window"),
  "Alt+Tab": t("change de fenêtre", "switches windows"),
  "Alt+Space": t("ouvre le menu de la fenêtre", "opens the window menu"),
  "Alt+Escape": t("change de fenêtre", "switches windows"),
  ...(os === "windows" && {
    "Mod+Escape": t("ouvre le menu Démarrer", "opens the Start menu"),
    "Mod+Shift+Escape": t("ouvre le Gestionnaire des tâches", "opens the Task Manager"),
    "Mod+Alt+Delete": t("ouvre l'écran de sécurité", "opens the security screen"),
    "Mod+Alt+Tab": t("change de fenêtre", "switches windows"),
  }),
  ...(os === "linux" && {
    "Alt+F2": t("lance une commande", "runs a command"),
    "Mod+Alt+T": t("ouvre un terminal", "opens a terminal"),
    "Mod+Alt+L": t("verrouille l'écran", "locks the screen"),
    "Mod+Alt+Delete": t("ferme la session", "logs out"),
    "Mod+Alt+ArrowUp": t("change de bureau", "switches desktops"),
    "Mod+Alt+ArrowDown": t("change de bureau", "switches desktops"),
    "Mod+Alt+ArrowLeft": t("change de bureau", "switches desktops"),
    "Mod+Alt+ArrowRight": t("change de bureau", "switches desktops"),
  }),
  ...(os === "mac" && { "Mod+Q": t("quitte l'application", "quits the app"), "Mod+H": t("masque la fenêtre", "hides the window"), "Mod+M": t("réduit la fenêtre", "minimizes the window"), "Mod+Tab": t("change d'application", "switches apps"), "Mod+Space": t("ouvre Spotlight", "opens Spotlight") }),
};
const SYSTEM = { windows: "Windows", linux: "Ubuntu", mac: "macOS" }[os];

export function warningOf(combo: string): string | undefined {
  if (combo in RESERVED) return t(`${SYSTEM} s'en sert : elle ${RESERVED[combo]}. Elle risque de ne jamais arriver jusqu'ici.`, `${SYSTEM} uses it: it ${RESERVED[combo]}. It may never reach Notes.`);
  if (os === "windows" && /^Mod\+Alt\+(Shift\+)?.$/.test(combo))
    return t(
      "Ctrl+Alt équivaut à AltGr : selon le clavier, elle tape un caractère au lieu d'agir.",
      "Ctrl+Alt is the same as AltGr: on some keyboards, it types a character instead.",
    );
  return undefined;
}

export function examine(id: string, combo: string, keys: Keys): Verdict {
  if (!readCombo(combo)) return { refusal: t("Cette touche ne peut pas servir de raccourci.", "This key can't be used as a shortcut."), conflicts: [] };
  const { context } = shortcutOf(id);
  const key = combo.split("+").at(-1)!;
  const strong = /^(Mod|Alt)\+/.test(combo);
  const conflicts = (SHORTCUTS as readonly Shortcut[]).filter(
    (other) =>
      other.id !== id &&
      overlap(other.context, context) &&
      (keys.get(other.id)!.wanted === combo || (other.fixed && other.more?.includes(combo))),
  );
  const fixed = conflicts.find((other) => other.fixed);
  if (fixed) return { refusal: t(`${written(combo)} reste réservée à « ${fixed.label} ».`, `${written(combo)} is reserved for “${fixed.label}”.`), conflicts: [] };
  if (!strong && !/^F\d+$/.test(key)) {
    if (key.length === 1 || key === "Space" || key === "Plus" || key.startsWith("Num"))
      return { refusal: t("Ajoute Ctrl ou Alt : seule, cette touche sert à écrire.", "Add Ctrl or Alt: on its own, this key is for typing."), conflicts: [] };
    const elsewhere = context === "global" || context === "editor";
    if (elsewhere || (key !== "Delete" && key !== "Insert" && key !== "Backspace"))
      return { refusal: t("Ajoute Ctrl ou Alt : seule, cette touche sert à se déplacer ou à corriger.", "Add Ctrl or Alt: on its own, this key is for moving around or editing."), conflicts: [] };
  }
  return { conflicts, warning: warningOf(combo) };
}
