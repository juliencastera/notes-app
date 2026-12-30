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
  /** Rend `true` si la touche a servi au menu de citation. */
  mentionKey: (event: KeyboardEvent) => boolean;
  openLink: (href: string) => void;
  editTokens: () => void;
  images: (files: File[]) => void;
}

export interface NoteEditor {
  focus(): void;
  body(): string;
  run(action: Action): void;
  /** Remplace le `[[…` en cours, ou insère au curseur. */
  insertLink(title: string, href: string): void;
  insertImage(src: string, alt: string): void;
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
  destroy(): void;
}

export const OPEN_MENTION = /\[\[([^[\]\n]{0,60})$/;

export function imagesIn(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((file) => file.type.startsWith("image/"));
}
