<script lang="ts">
  import { keysOf, written } from "../lib/shortcuts";

  /** `held` : touches tenues, enfoncées à l'écran aussi. */
  let { combo, large = false, held = false }: { combo: string; large?: boolean; held?: boolean } = $props();
</script>

<span class={["caps", { large, held }]} role="img" aria-label={written(combo)}>
  {#each keysOf(combo) as key, index (index)}<kbd>{key}</kbd>{/each}
</span>

<style>
  .caps {
    display: inline-flex;
    flex: none;
    gap: 0.2rem;
    vertical-align: middle;
  }

  kbd {
    display: inline-grid;
    place-items: center;
    min-width: 1.55rem;
    height: 1.5rem;
    padding: 0 0.4rem 1px;
    border: 1px solid var(--control);
    border-radius: 5px;
    color: var(--text);
    background: var(--page);
    /* Le flanc de la touche, vu d'un peu au-dessus. */
    box-shadow: inset 0 -2px 0 color-mix(in oklab, var(--control) 45%, transparent);
    font: 600 0.75rem/1 var(--sans);
    white-space: nowrap;
    transition:
      translate 90ms var(--ease),
      box-shadow 90ms;
  }

  .large kbd {
    min-width: 2.5rem;
    height: 2.4rem;
    padding: 0 0.75rem 3px;
    border-radius: 8px;
    box-shadow:
      inset 0 -4px 0 color-mix(in oklab, var(--control) 45%, transparent),
      0 2px 5px var(--shade);
    font-size: 1rem;
  }

  .held kbd {
    translate: 0 2px;
    padding-bottom: 0;
    border-color: var(--accent);
    box-shadow: inset 0 -1px 0 color-mix(in oklab, var(--accent) 45%, transparent);
  }
</style>
