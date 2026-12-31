<script lang="ts">
  import { TableOfContents } from "@lucide/svelte";

  import { keymap } from "../lib/keymap.svelte";
  import type { Heading } from "../lib/outline";
  import { placeUnder } from "../lib/popup";
  import { t } from "../lib/lang";

  /** Les titres d'une longue note. `refresh` y rapatrie les dernières frappes, `reveal` mène à une ligne. */
  let { headings, refresh, reveal }: { headings: Heading[]; refresh: () => void; reveal: (line: number) => void } = $props();

  let open = $state(false);
  let trigger = $state<HTMLButtonElement>();
  let panel = $state<HTMLElement>();
  const top = $derived(Math.min(...headings.map(({ depth }) => depth)));

  function place(panel: HTMLElement) {
    placeUnder(panel, trigger!);
    panel.querySelector("button")?.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      open = false;
      trigger?.focus();
      return;
    }
    const rows = [...panel!.querySelectorAll("button")];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    rows[Math.min(Math.max(to, 0), rows.length - 1)]?.focus();
  }
</script>

<svelte:window
  onpointerdown={({ target }) => {
    if (!panel?.contains(target as Node) && !trigger?.contains(target as Node)) open = false;
  }}
  onresize={() => (open = false)}
/>

<button
  id="outline"
  class="button icon"
  title={keymap.tip(t("Sommaire", "Outline"), "outline")}
  aria-label={t("Sommaire", "Outline")}
  aria-haspopup="dialog"
  aria-expanded={open}
  bind:this={trigger}
  onclick={() => {
    if (!open) refresh();
    open = !open;
  }}
>
  <TableOfContents size={16} />
</button>
{#if open}
  <div class="popup" role="dialog" tabindex="-1" aria-label={t("Sommaire", "Outline")} bind:this={panel} {@attach place} {onkeydown}>
    <ul>
      {#each headings as { depth, text, line } (line)}
        <li>
          <button
            class={{ top: depth === top }}
            style:padding-left="{0.6 + (depth - top) * 0.9}rem"
            onclick={() => {
              open = false;
              reveal(line);
            }}>{text}</button
          >
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  .popup {
    z-index: 20;
    width: max-content;
    min-width: 14rem;
    max-width: min(26rem, calc(100vw - 1rem));
    overflow-y: auto;
    outline: none;
    font-size: 0.875rem;
  }

  ul {
    list-style: none;
  }

  li button {
    display: block;
    width: 100%;
    padding: 0.35rem 0.6rem;
    border: 0;
    border-radius: 6px;
    background: none;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;

    &:hover {
      background: var(--hover);
    }
    &:focus-visible {
      outline-offset: -2px;
    }
    &.top {
      font-weight: 600;
    }
  }
</style>
