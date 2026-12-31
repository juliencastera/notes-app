/**
 * Tous les raccourcis : seule source de vérité. Les gestionnaires, les réglages, le guide et les infobulles lisent cette
 * liste. En ajouter un : une ligne ici, et ce qu'il fait dans `commands.ts` s'il vaut partout.
 *
 * Une combinaison s'écrit `Mod+Alt+Shift+Touche`, dans cet ordre. `Mod` : Ctrl, ou ⌘ sur un Mac.
 */
import type { Action } from "./editor/types";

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

export const CATEGORIES = ["Se déplacer", "Notes", "Écrire", "Profils et synchro", "Affichage", "Corbeille et versions", "Touches fixes"] as const;
type Category = (typeof CATEGORIES)[number];

export const PLACES: Readonly<Record<Context, string>> = {
  global: "partout",
  editor: "dans le texte d'une note",
  find: "en cherchant dans la note",
  list: "dans la liste des notes",
  notebooks: "sur un carnet",
  trash: "dans la corbeille",
  past: "dans les versions précédentes",
  compare: "en comparant un conflit",
};

export const SHORTCUTS = [
  {
    id: "palette",
    label: "Aller à une note, un carnet, un tag ou une commande",
    category: "Se déplacer",
    context: "global",
    key: "Mod+K",
    why: "Tape trois lettres d'un titre et tu y es, sans toucher la souris. Toutes les commandes s'y trouvent aussi.",
  },
  { id: "search.all", label: "Rechercher dans les notes", category: "Se déplacer", context: "global", key: "Mod+Shift+F" },
  {
    id: "search.note",
    label: "Rechercher dans la note ouverte",
    category: "Se déplacer",
    context: "global",
    key: "Mod+F",
    why: "Depuis une note, il trouve un passage. Depuis la liste, il cherche dans toutes les notes.",
  },
  { id: "outline", label: "Sommaire de la note", category: "Se déplacer", context: "global", key: null },
  {
    id: "back",
    label: "Revenir à la note d'avant",
    category: "Se déplacer",
    context: "global",
    key: "Alt+ArrowLeft",
    why: "Tu as suivi un lien pour vérifier un détail : tu reviens où tu écrivais.",
  },
  { id: "forward", label: "Repartir vers la note d'après", category: "Se déplacer", context: "global", key: "Alt+ArrowRight" },
  { id: "view.notes", label: "Voir les notes, puis toutes les notes", category: "Se déplacer", context: "global", key: "Mod+1" },
  { id: "view.todos", label: "Voir les todos", category: "Se déplacer", context: "global", key: "Mod+2" },
  { id: "view.trash", label: "Voir la corbeille", category: "Se déplacer", context: "global", key: "Mod+3" },
  { id: "conflicts", label: "Voir les conflits", category: "Se déplacer", context: "global", key: null },

  {
    id: "note.new",
    label: "Nouvelle note",
    category: "Notes",
    context: "global",
    key: "Mod+N",
    why: "Une idée passe : une page vide s'ouvre, le curseur déjà dans le titre.",
  },
  { id: "list.all", label: "Choisir toutes les notes", category: "Notes", context: "list", key: "Mod+A" },
  { id: "list.delete", label: "Supprimer les notes choisies", category: "Notes", context: "list", key: "Delete" },
  { id: "notebook.up", label: "Monter le carnet", category: "Notes", context: "notebooks", key: "Alt+ArrowUp" },
  { id: "notebook.down", label: "Descendre le carnet", category: "Notes", context: "notebooks", key: "Alt+ArrowDown" },
  { id: "joplin", label: "Importer depuis Joplin", category: "Notes", context: "global", key: null },

  { id: "todo", label: "Todo", category: "Écrire", context: "global", key: "Mod+T" },
  {
    id: "reminder",
    label: "Échéance et rappel",
    category: "Écrire",
    context: "global",
    key: "Mod+R",
    why: "Sur n'importe quelle ligne : choisis « 30 min » ou « Demain matin », et Telegram te prévient.",
  },
  {
    id: "link",
    label: "Citer une note",
    category: "Écrire",
    context: "global",
    key: "Mod+L",
    why: "Relie ce que tu écris à une autre note, ou crée-la au passage.",
  },
  { id: "table", label: "Insérer un tableau", category: "Écrire", context: "global", key: "Mod+Shift+T" },
  { id: "mode", label: "Passer du texte au Markdown", category: "Écrire", context: "global", key: "Mod+E" },
  { id: "bold", label: "Gras", category: "Écrire", context: "editor", key: "Mod+B", action: "bold" },
  { id: "italic", label: "Italique", category: "Écrire", context: "editor", key: "Mod+I", action: "italic" },
  { id: "strike", label: "Barré", category: "Écrire", context: "editor", key: "Mod+Shift+S", action: "strike" },
  { id: "code", label: "Code", category: "Écrire", context: "editor", key: null, action: "code" },
  { id: "bullets", label: "Liste à puces", category: "Écrire", context: "editor", key: "Mod+Shift+8", action: "bullets" },
  { id: "numbers", label: "Liste numérotée", category: "Écrire", context: "editor", key: "Mod+Shift+7", action: "numbers" },
  { id: "todos", label: "Liste de todos", category: "Écrire", context: "editor", key: "Mod+Shift+9", action: "todo" },
  { id: "quote", label: "Citation", category: "Écrire", context: "editor", key: null, action: "quote" },
  { id: "paragraph", label: "Texte simple", category: "Écrire", context: "editor", key: "Mod+Alt+0", action: "paragraph" },
  { id: "heading1", label: "Titre 1", category: "Écrire", context: "editor", key: "Mod+Alt+1", action: "heading1" },
  { id: "heading2", label: "Titre 2", category: "Écrire", context: "editor", key: "Mod+Alt+2", action: "heading2" },
  { id: "heading3", label: "Titre 3", category: "Écrire", context: "editor", key: "Mod+Alt+3", action: "heading3" },

  {
    id: "profile.next",
    label: "Profil suivant",
    category: "Profils et synchro",
    context: "global",
    key: "Mod+Shift+P",
    why: "Du boulot au perso et retour, sans quitter le clavier. Chaque profil rouvre la note où tu l'avais laissé.",
  },
  { id: "profile.new", label: "Nouveau profil", category: "Profils et synchro", context: "global", key: null },
  { id: "sync", label: "Synchroniser", category: "Profils et synchro", context: "global", key: "Mod+S" },

  { id: "sidebar", label: "Afficher ou masquer les carnets", category: "Affichage", context: "global", key: "Mod+Shift+B" },
  {
    id: "focus",
    label: "Mode concentration : plus que la page",
    category: "Affichage",
    context: "global",
    key: "F11",
    why: "Listes et outils s'effacent pour écrire. La même touche les ramène.",
  },
  { id: "theme", label: "Thème clair ou sombre", category: "Affichage", context: "global", key: "Mod+Shift+L" },
  { id: "settings", label: "Réglages", category: "Affichage", context: "global", key: "Mod+," },
  { id: "shortcuts.guide", label: "Guide des raccourcis", category: "Affichage", context: "global", key: "F1" },
  { id: "shortcuts.edit", label: "Personnaliser les raccourcis", category: "Affichage", context: "global", key: null },

  { id: "trash.restore", label: "Restaurer depuis la corbeille", category: "Corbeille et versions", context: "trash", key: "Mod+Enter" },
  { id: "trash.erase", label: "Supprimer définitivement", category: "Corbeille et versions", context: "trash", key: "Delete" },
  { id: "trash.previous", label: "Note précédente dans la corbeille", category: "Corbeille et versions", context: "trash", key: "Alt+ArrowUp" },
  { id: "trash.next", label: "Note suivante dans la corbeille", category: "Corbeille et versions", context: "trash", key: "Alt+ArrowDown" },
  { id: "past.restore", label: "Revenir à la version montrée", category: "Corbeille et versions", context: "past", key: "Mod+Enter" },
  { id: "compare.finish", label: "Réunir les deux versions d'un conflit", category: "Corbeille et versions", context: "compare", key: "Mod+Enter" },

  { id: "copy", label: "Copier", category: "Touches fixes", context: "global", key: "Mod+C", fixed: true },
  { id: "cut", label: "Couper", category: "Touches fixes", context: "global", key: "Mod+X", fixed: true },
  { id: "paste", label: "Coller", category: "Touches fixes", context: "global", key: "Mod+V", fixed: true },
  { id: "undo", label: "Annuler la frappe", category: "Touches fixes", context: "editor", key: "Mod+Z", fixed: true },
  { id: "redo", label: "Rétablir la frappe", category: "Touches fixes", context: "editor", key: "Mod+Y", more: ["Mod+Shift+Z"], fixed: true },
  { id: "all", label: "Tout sélectionner", category: "Touches fixes", context: "editor", key: "Mod+A", fixed: true },
  { id: "break", label: "Aller à la ligne sans nouveau paragraphe", category: "Touches fixes", context: "editor", key: "Shift+Enter", fixed: true },
  { id: "codeblock", label: "Bloc de code", category: "Touches fixes", context: "editor", key: "Mod+Alt+C", fixed: true },
  { id: "headings", label: "Titres 4 à 6", category: "Touches fixes", context: "editor", key: "Mod+Alt+4", more: ["Mod+Alt+5", "Mod+Alt+6"], fixed: true },
  { id: "line.move", label: "Déplacer la ligne, en Markdown", category: "Touches fixes", context: "editor", key: "Alt+ArrowUp", more: ["Alt+ArrowDown"], fixed: true },
  { id: "line.delete", label: "Supprimer la ligne, en Markdown", category: "Touches fixes", context: "editor", key: "Mod+Shift+K", fixed: true },
  { id: "find.next", label: "Passage suivant", category: "Touches fixes", context: "find", key: "Enter", fixed: true },
  { id: "find.previous", label: "Passage précédent", category: "Touches fixes", context: "find", key: "Shift+Enter", fixed: true },
  { id: "list.walk", label: "Parcourir la liste", category: "Touches fixes", context: "list", key: "ArrowUp", more: ["ArrowDown"], fixed: true },
  { id: "list.extend", label: "Choisir plusieurs notes", category: "Touches fixes", context: "list", key: "Shift+ArrowUp", more: ["Shift+ArrowDown"], fixed: true },
  { id: "list.open", label: "Écrire dans la note choisie", category: "Touches fixes", context: "list", key: "Enter", fixed: true },
  { id: "close", label: "Fermer ou annuler", category: "Touches fixes", context: "global", key: "Escape", fixed: true },
] as const satisfies readonly Shortcut[];

type Entry = (typeof SHORTCUTS)[number];
export type ShortcutId = Entry["id"];
/** Ceux que `commands.ts` exécute. */
export type CommandId = Exclude<Extract<Entry, { context: "global" }>, { fixed: true }>["id"];

const BY_ID = new Map<string, Shortcut>(SHORTCUTS.map((shortcut) => [shortcut.id, shortcut]));
export const shortcutOf = (id: string): Shortcut => BY_ID.get(id)!;

/* ——— Combinaisons ——— */

const os = /Mac/i.test(navigator.userAgent) ? "mac" : /Windows/i.test(navigator.userAgent) ? "windows" : "linux";

const NAMES: Readonly<Record<string, string>> = {
  Shift: "Maj",
  Mod: "Ctrl",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Enter: "Entrée",
  Escape: "Échap",
  Delete: "Suppr",
  Insert: "Inser",
  Backspace: "Retour arrière",
  Space: "Espace",
  Tab: "Tab",
  Home: "Début",
  End: "Fin",
  PageUp: "Page haut",
  PageDown: "Page bas",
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
  return combo.split("+").map((key) => NAMES[key] ?? (/^Num\d$/.test(key) ? `${key.slice(3)} (pavé)` : key));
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
  "Alt+F4": "ferme la fenêtre",
  "Alt+Tab": "change de fenêtre",
  "Alt+Space": "ouvre le menu de la fenêtre",
  "Alt+Escape": "change de fenêtre",
  ...(os === "windows" && {
    "Mod+Escape": "ouvre le menu Démarrer",
    "Mod+Shift+Escape": "ouvre le Gestionnaire des tâches",
    "Mod+Alt+Delete": "ouvre l'écran de sécurité",
    "Mod+Alt+Tab": "change de fenêtre",
  }),
  ...(os === "linux" && {
    "Alt+F2": "lance une commande",
    "Mod+Alt+T": "ouvre un terminal",
    "Mod+Alt+L": "verrouille l'écran",
    "Mod+Alt+Delete": "ferme la session",
    "Mod+Alt+ArrowUp": "change de bureau",
    "Mod+Alt+ArrowDown": "change de bureau",
    "Mod+Alt+ArrowLeft": "change de bureau",
    "Mod+Alt+ArrowRight": "change de bureau",
  }),
  ...(os === "mac" && { "Mod+Q": "quitte l'application", "Mod+H": "masque la fenêtre", "Mod+M": "réduit la fenêtre", "Mod+Tab": "change d'application", "Mod+Space": "ouvre Spotlight" }),
};
const SYSTEM = { windows: "Windows", linux: "Ubuntu", mac: "macOS" }[os];

export function warningOf(combo: string): string | undefined {
  if (combo in RESERVED) return `${SYSTEM} s'en sert : elle ${RESERVED[combo]}. Elle risque de ne jamais arriver jusqu'ici.`;
  if (os === "windows" && /^Mod\+Alt\+(Shift\+)?.$/.test(combo))
    return "Ctrl+Alt équivaut à AltGr : selon le clavier, elle tape un caractère au lieu d'agir.";
  return undefined;
}

export function examine(id: string, combo: string, keys: Keys): Verdict {
  if (!readCombo(combo)) return { refusal: "Cette touche ne peut pas servir de raccourci.", conflicts: [] };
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
  if (fixed) return { refusal: `${written(combo)} reste réservée à « ${fixed.label} ».`, conflicts: [] };
  if (!strong && !/^F\d+$/.test(key)) {
    if (key.length === 1 || key === "Space" || key === "Plus" || key.startsWith("Num"))
      return { refusal: "Ajoute Ctrl ou Alt : seule, cette touche sert à écrire.", conflicts: [] };
    const elsewhere = context === "global" || context === "editor";
    if (elsewhere || (key !== "Delete" && key !== "Insert" && key !== "Backspace"))
      return { refusal: "Ajoute Ctrl ou Alt : seule, cette touche sert à se déplacer ou à corriger.", conflicts: [] };
  }
  return { conflicts, warning: warningOf(combo) };
}
