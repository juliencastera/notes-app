<script lang="ts">
  import { Notebook as Plain } from "@lucide/svelte";

  import { ICONS } from "../lib/icons";
  import { emojiIn } from "../lib/notebooks";
  import type { Notebook } from "../lib/types";

  let { notebook }: { notebook: Partial<Pick<Notebook, "icon" | "color">> } = $props();

  // Une icône inconnue vient d'une version plus récente : on montre celle d'office.
  const Icon = $derived(ICONS.find(([name]) => name === notebook.icon)?.[1] ?? Plain);
  const emoji = $derived(notebook.icon && emojiIn(notebook.icon));
</script>

<i data-profile={notebook.color ?? undefined} aria-hidden="true">
  {#if emoji}{emoji}{:else}<Icon size={16} />{/if}
</i>

<style>
  i {
    flex: none;
    display: grid;
    place-items: center;
    width: 16px;
    height: 16px;
    font: 400 14px/1 "Segoe UI Emoji", "Noto Color Emoji", sans-serif;
    white-space: nowrap;

    /* `stroke` et non `color` : la couleur des icônes d'un menu ou d'une liste ne s'applique plus. */
    &[data-profile] :global(svg) {
      stroke: var(--profile);
    }
  }
</style>
