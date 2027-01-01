import type { Search } from "../passages";
import type { TodoTokens } from "../tokens";

export type Action =
  | "paragraph"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bold"
  | "italic"
  | "strike"
  | "code"
  | "bullets"
  | "numbers"
  | "todo"
  | "quote";

/** Restent possibles dans une cellule de tableau. */
export const INLINE: ReadonlySet<Action> = new Set<Action>(["bold", "italic", "strike", "code"]);

export type TableAlign = "left" | "center" | "right";

export type TableAction =
  | "rowAbove"
  | "rowBelow"
  | "rowEnd"
  | "rowUp"
  | "rowDown"
  | "rowDelete"
  | "columnBefore"
  | "columnAfter"
  | "columnEnd"
  | "columnLeft"
  | "columnRight"
  | "columnDelete"
  | TableAlign
  | "delete";

/** Le tableau du curseur, et les cellules choisies : de la première à celle d'après la dernière. */
export interface TableState {
  element: HTMLTableElement;
  rows: number;
  columns: number;
  row: [number, number];
  column: [number, number];
  align: TableAlign;
}

/** Une citation `[[…` en cours de frappe. */
export interface Mention {
  query: string;
  x: number;
  top: number;
  bottom: number;
}

export interface EditorEvents {
  changed: () => void;
  /** Mises en forme actives sous le curseur, pour la barre d'actions. */
  active: (actions: ReadonlySet<Action>) => void;
  mention: (mention: Mention | null) => void;
  table: (table: TableState | null) => void;
  /** Rend `true` si la touche a servi au menu de citation. */
  mentionKey: (event: KeyboardEvent) => boolean;
  openLink: (href: string) => void;
  editTokens: () => void;
  images: (files: File[]) => void;
  /** Un collage arrivé vide : voir [`isBlank`]. */
  blankPaste: () => void;
  /** Passages surlignés, et celui qu'on montre. */
  found: (found: Found) => void;
}

export interface Found {
  total: number;
  current: number;
}

export interface NoteEditor {
  focus(): void;
  body(): string;
  run(action: Action): void;
  /** Remplace le `[[…` en cours, ou insère au curseur. */
  insertLink(title: string, href: string): void;
  insertImage(src: string, alt: string): void;
  /** `rows` compte la ligne d'en-tête. */
  insertTable(rows: number, columns: number): void;
  editTable(action: TableAction): void;
  inTable(): boolean;
  /** Amène le curseur sous le pointeur, sauf dans une sélection : le clic droit agit sur ce qu'il vise. */
  aim(x: number, y: number): void;
  hasSelection(): boolean;
  /** Rend `false` si le navigateur refuse. */
  copy(cut: boolean): boolean;
  paste(): Promise<void>;
  /** Retire le lien sous le curseur, garde son texte. */
  unlink(): void;
  tokens(): TodoTokens;
  /** Transforme la ligne en todo au besoin, puis écrit échéance, rappel et priorité. */
  setTokens(tokens: TodoTokens): void;
  caret(): DOMRect;
  /** Position du curseur dans le texte Markdown, à l'échelle du bloc en mode riche. */
  offset(): number;
  reveal(offset: number): void;
  /** Curseur dans son bloc, là où `offset` s'arrête au bloc. */
  inner(): number;
  /** Remet le curseur sans rien faire défiler. */
  place(offset: number, inner: number, focus: boolean): void;
  focused(): boolean;
  /** Surligne ce qui répond, sans rien écrire dans la note. `current` : celui à montrer ; d'office, le meilleur. */
  find(search: Search | null, current?: number): void;
  /** Passe `step` passages plus loin, en boucle, et l'amène à l'écran. */
  showFound(step: number): void;
  /** Reprend la main sur le texte, au passage montré s'il y en a un. */
  focusFound(): void;
  selectedText(): string;
  /** Redessine les tags, dont la couleur vient de changer. */
  repaint(): void;
  destroy(): void;
}

/** Le presse-papiers, hors d'un collage au clavier. */
export async function readClipboard(): Promise<{ html: string; text: string; files: File[] }> {
  const content = { html: "", text: "", files: [] as File[] };
  for (const item of await navigator.clipboard.read()) {
    for (const type of item.types) {
      const blob = await item.getType(type);
      if (type === "text/html") content.html = await blob.text();
      else if (type === "text/plain") content.text = await blob.text();
      else if (type.startsWith("image/")) content.files.push(new File([blob], `image.${type.slice(6)}`, { type }));
    }
  }
  return content;
}

export const OPEN_MENTION = /\[\[([^[\]\n]{0,60})$/;

/**
 * Sous Linux, une image collée au clavier n'est pas dans l'événement : seul `readClipboard` la donne. Le texte d'un
 * terminal, lui, y est, mais sans être annoncé.
 */
export const isBlank = (data: DataTransfer | null): boolean => data?.types.length === 0 && !data.getData("text/plain");

export function imagesIn(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((file) => file.type.startsWith("image/"));
}
