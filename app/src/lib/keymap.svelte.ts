/** Les raccourcis en vigueur : ceux de ce PC, puis ceux du dépôt, puis ceux d'office. */
import { allKeys, combosOf, type Keys, type Layer, resolve, SHORTCUTS, type Shortcut, type ShortcutId, written } from "./shortcuts";

export type KeymapMode = "synced" | "local";

/** Abîmé, le réglage local ne prive pas des raccourcis. */
function readLocal(): Layer {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem("keymap-local") ?? "{}");
    if (typeof stored !== "object" || stored === null || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).filter(([, key]) => typeof key === "string"));
  } catch {
    return {};
  }
}

class Keymap {
  /** `local` : ce PC ignore les raccourcis synchronisés et n'en envoie aucun. */
  mode = $state<KeymapMode>(localStorage.getItem("keymap-mode") === "local" ? "local" : "synced");
  /** Choisis pour ce PC. Gardés d'un mode à l'autre, jamais envoyés. */
  local = $state.raw<Layer>(readLocal());
  /** Ceux de `meta/keymap.yml`. */
  synced = $state.raw<Layer>({});
  readonly keys: Keys = $derived(resolve(this.local, this.mode === "synced" ? this.synced : null));
  /** On enregistre une combinaison : aucun raccourci ne doit agir. */
  listening = $state(false);

  setMode(mode: KeymapMode): void {
    this.mode = mode;
    if (mode === "local") localStorage.setItem("keymap-mode", mode);
    else localStorage.removeItem("keymap-mode");
  }

  /** Une valeur `null` retire le réglage de ce PC. */
  setLocal(changes: Readonly<Record<string, string | null>>): void {
    this.local = applied(this.local, changes);
    localStorage.setItem("keymap-local", JSON.stringify(this.local));
  }

  /** Ceux du disque. Pareils, ils ne redessinent rien. */
  receive(synced: Layer): void {
    const text = (from: Layer) => JSON.stringify(Object.entries(from).toSorted());
    if (text(synced) !== text(this.synced)) this.synced = synced;
  }

  /** « Ctrl+N », ou rien. */
  hint(id: ShortcutId): string | undefined {
    const { key } = this.keys.get(id)!;
    return key ? written(key) : undefined;
  }

  /** « Nouvelle note (Ctrl+N) ». */
  tip(label: string, id: ShortcutId): string {
    const hint = this.hint(id);
    return hint ? `${label} (${hint})` : label;
  }

  /** La frappe déclenche-t-elle ce raccourci ? */
  is(event: KeyboardEvent, id: ShortcutId): boolean {
    const { key } = this.keys.get(id)!;
    return key !== null && combosOf(event).includes(key);
  }

  /** Celui que la frappe déclenche, parmi ceux de ces endroits. */
  find(event: KeyboardEvent, contexts: readonly Shortcut["context"][]): Shortcut | undefined {
    for (const combo of combosOf(event)) {
      const found = (SHORTCUTS as readonly Shortcut[]).find(
        (shortcut) => !shortcut.fixed && contexts.includes(shortcut.context) && allKeys(shortcut, this.keys).includes(combo),
      );
      if (found) return found;
    }
    return undefined;
  }
}

export function applied(layer: Layer, changes: Readonly<Record<string, string | null>>): Layer {
  const kept = Object.entries({ ...layer, ...changes }).filter((entry): entry is [string, string] => entry[1] !== null);
  return Object.fromEntries(kept);
}

export const keymap = new Keymap();
