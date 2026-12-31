import type { Plus } from "@lucide/svelte";

import type { Notebook } from "./types";

export interface Item {
  label: string;
  icon?: typeof Plus;
  /** Montre l'icône de ce carnet. */
  notebook?: Notebook;
  /** Teinte son icône, ou montre une pastille s'il n'en a pas. */
  color?: string;
  /** Pastille creuse : la couleur d'office. */
  auto?: boolean;
  /** Raccourci, ou précision. */
  hint?: string;
  /** Défini : un choix parmi d'autres, coché ou non. */
  checked?: boolean;
  disabled?: boolean;
  run?: () => void;
  /** Reste ouvert après le clic, pour cocher plusieurs choix. */
  stay?: boolean;
  /** Un second niveau, déplié à côté au survol. */
  items?: () => Entry[];
}

/** `row` : une rangée d'icônes. */
export type Entry = Item | { row: Item[] } | { note: string } | "line";

export interface Opened {
  label: string;
  /** Une fonction : les coches suivent ce qui change pendant que le menu est ouvert. */
  entries: () => Entry[];
  /** Le point cliqué, ou le bouton d'où sort le menu. */
  anchor: DOMRect;
  keyboard: boolean;
  /** Le bouton qui l'a ouvert : cliquer dessus une seconde fois le ferme. */
  button?: Element;
}

interface Point {
  x: number;
  y: number;
}

/** La souris, partie de `exit`, va-t-elle vers le sous-menu `side` ? Vrai tant qu'elle avance dans le triangle qui les relie. */
export function headsFor(
  exit: Point,
  from: Point,
  to: Point,
  side: Pick<DOMRect, "left" | "right" | "top" | "bottom">,
): boolean {
  const right = side.left + side.right > 2 * exit.x;
  const edge = right ? side.left : side.right;
  if (right ? to.x < from.x : to.x > from.x) return false;
  const ratio = (to.x - exit.x) / (edge - exit.x || 1);
  // Quelques pixels de jeu : les premiers pas d'une diagonale sont presque verticaux.
  const slack = 6;
  return (
    ratio >= 0 &&
    ratio <= 1.05 &&
    to.y >= exit.y + (side.top - exit.y) * ratio - slack &&
    to.y <= exit.y + (side.bottom - exit.y) * ratio + slack
  );
}

class Menu {
  current = $state.raw<Opened | null>(null);
  private dismissed: Element | null = null;

  /** Rend `false` quand on laisse le menu du système, qui seul connaît l'orthographe. */
  show(event: MouseEvent, label: string, entries: () => Entry[], place?: DOMRect): boolean {
    if (event.shiftKey && event.button === 2) return false;
    event.preventDefault();
    event.stopPropagation();
    // La touche Menu du clavier n'a pas de position : on prend celle de l'élément.
    const keyboard = event.button !== 2;
    const target = event.target as Element;
    const anchor = place ?? (keyboard ? target.getBoundingClientRect() : new DOMRect(event.clientX, event.clientY, 0, 0));
    this.current = { label, entries, anchor, keyboard };
    return true;
  }

  under(button: Element, label: string, entries: () => Entry[]): void {
    const again = this.dismissed === button;
    this.dismissed = null;
    if (again) return;
    const anchor = button.getBoundingClientRect();
    this.current = { label, entries, anchor, keyboard: button.matches(":focus-visible"), button };
  }

  /** Appui hors du menu : le clic qui suit, s'il vise le même bouton, ne doit pas le rouvrir. */
  dismiss(target: Node): void {
    const button = this.current?.button;
    this.dismissed = button?.contains(target) ? button : null;
    this.current = null;
  }

  close(): void {
    this.current = null;
  }
}

export const menu = new Menu();
