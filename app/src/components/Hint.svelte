<script lang="ts">
  import { keymap } from "../lib/keymap.svelte";
  import type { ShortcutId } from "../lib/shortcuts";

  /** Le raccourci en vigueur, à côté de ce qu'il fait. Rien s'il n'en a plus. */
  let { id }: { id: ShortcutId } = $props();

  const hint = $derived(keymap.hint(id));
</script>

{#if hint}<small class="hint">{hint}</small>{/if}

<style>
  .hint {
    flex: none;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 400;
    white-space: nowrap;

    /* Sur un bouton de couleur, la sienne. */
    :global(.primary) & {
      color: inherit;
      opacity: 0.85;
    }
  }
</style>
