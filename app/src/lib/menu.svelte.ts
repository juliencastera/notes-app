import type { Plus } from "@lucide/svelte";

export interface Item {
  label: string;
  icon?: typeof Plus;
  /** Raccourci, ou précision. */
  hint?: string;
  /** Défini : un choix parmi d'autres, coché ou non. */
  checked?: boolean;
  disabled?: boolean;
  run?: () => void;
  /** Reste ouvert après le clic, pour cocher plusieurs choix. */
  stay?: boolean;
  /** Un second niveau, affiché à la place du premier. */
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
