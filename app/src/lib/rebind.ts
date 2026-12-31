/** Changer un raccourci. Chaque changement va dans une seule couche : ce PC, ou le dépôt partagé. */
import { keymap } from "./keymap.svelte";
import { type Layer, OFF, readKey, SHORTCUTS, type Shortcut, shortcutOf } from "./shortcuts";
import { store } from "./store.svelte";

type Changes = Record<string, string | null>;

function save(local: Changes, synced: Changes): void {
  if (Object.keys(local).length) keymap.setLocal(local);
  if (Object.keys(synced).length) store.setKeymap(synced);
}

/** Désactive ceux à qui l'on prend leur combinaison, là où ils sont réglés. */
function release(conflicts: readonly Shortcut[], here: boolean, local: Changes, synced: Changes): void {
  for (const { id } of conflicts) (here || id in keymap.local ? local : synced)[id] = OFF;
}

/**
 * `key` à `null` : désactivé. `here` : pour ce PC seulement ; sinon pour tous, et le réglage de ce PC s'efface devant.
 * En mode local, tout reste ici.
 */
export function assign(id: string, key: string | null, here: boolean, conflicts: readonly Shortcut[] = []): void {
  const local: Changes = {};
  const synced: Changes = {};
  const only = here || keymap.mode === "local";
  if (only) local[id] = key ?? OFF;
  else {
    synced[id] = key === shortcutOf(id).key ? null : (key ?? OFF);
    if (id in keymap.local) local[id] = null;
  }
  release(conflicts, only, local, synced);
  save(local, synced);
}

/** Ce que donnerait `reset` : la valeur juste en dessous. */
export function inherited(id: string): string | null {
  const shared = keymap.mode === "synced" && id in keymap.local ? readKey(keymap.synced, id) : undefined;
  return shared !== undefined ? shared : shortcutOf(id).key;
}

/** Retire le réglage le plus prioritaire : celui de ce PC, sinon celui de tous. */
export function reset(id: string, conflicts: readonly Shortcut[] = []): void {
  const local: Changes = {};
  const synced: Changes = {};
  const here = id in keymap.local;
  if (here) local[id] = null;
  else if (keymap.mode === "synced") synced[id] = null;
  release(conflicts, here || keymap.mode === "local", local, synced);
  save(local, synced);
}

const known = (layer: Layer): Changes =>
  Object.fromEntries((SHORTCUTS as readonly Shortcut[]).filter(({ id }) => id in layer).map(({ id }) => [id, null]));

/** Oublie ce qui est propre à ce PC. */
export function forgetLocal(): void {
  save(known(keymap.local), {});
}

/** Les touches d'office partout ; en mode local, sur ce PC seulement. */
export function resetAll(): void {
  save(known(keymap.local), keymap.mode === "synced" ? known(keymap.synced) : {});
}
