<script lang="ts">
  import { ChevronLeft, ChevronRight } from "@lucide/svelte";
  import { onMount, tick } from "svelte";

  import { type Item, menu, type Opened } from "../lib/menu.svelte";

  let { opened }: { opened: Opened } = $props();

  let panel = $state<HTMLElement>();
  let level = $state.raw<Item | null>(null);
  let position = $state({ left: 0, top: 0 });
  const entries = $derived(level?.items ? level.items() : opened.entries());
  const before = document.activeElement as HTMLElement | null;

  const buttons = () => [...panel!.querySelectorAll<HTMLButtonElement>("button:enabled")];

  function place() {
    const { anchor } = opened;
    const { width, height } = panel!.getBoundingClientRect();
    const gap = anchor.height ? 4 : 0;
    const below = anchor.bottom + gap;
    const top = below + height > innerHeight - 8 ? anchor.top - height - gap : below;
    position = {
      left: Math.max(8, Math.min(anchor.left, innerWidth - width - 8)),
      top: Math.max(8, Math.min(top, innerHeight - height - 8)),
    };
  }

  onMount(() => {
    place();
    if (opened.keyboard) buttons()[0]?.focus({ preventScroll: true });
    else panel!.focus({ preventScroll: true });
  });

  async function go(next: Item | null, keyboard: boolean) {
    const from = level;
    level = next;
    await tick();
    place();
    const back = from && buttons().find((button) => button.dataset.label === from.label);
    if (keyboard) (back ?? buttons()[next ? 1 : 0] ?? buttons()[0])?.focus();
    else panel!.focus();
  }

  function choose(item: Item, event: MouseEvent) {
    // Entrée ou Espace : le clic n'a pas de rang.
    if (item.items) return void go(item, event.detail === 0);
    if (!item.stay) leave();
    item.run?.();
  }

  /** Le focus revient d'où il venait avant d'agir : l'action peut alors écrire dans l'éditeur. */
  function leave() {
    menu.close();
    before?.focus({ preventScroll: true });
  }

  function onkeydown(event: KeyboardEvent) {
    const all = buttons();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const { key } = event;
    const inRow = Boolean(all[at]?.closest(".row"));
    if (key === "Escape" || key === "Tab") {
      if (key === "Escape" && level) void go(null, true);
      else leave();
    } else if (key === "ArrowDown" || (key === "ArrowRight" && inRow)) all[(at + 1) % all.length]?.focus();
    else if (key === "ArrowUp" || (key === "ArrowLeft" && inRow)) all.at(at > 0 ? at - 1 : -1)?.focus();
    else if (key === "Home") all[0]?.focus();
    else if (key === "End") all.at(-1)?.focus();
    else if (key === "ArrowRight" && all[at]?.ariaHasPopup) all[at]!.click();
    else if (key === "ArrowLeft" && level) void go(null, true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<svelte:window
  onpointerdown={(event) => !panel?.contains(event.target as Node) && menu.dismiss(event.target as Node)}
  onresize={() => menu.close()}
  onblur={() => menu.close()}
/>

{#snippet button(item: Item, compact: boolean)}
  <button
    type="button"
    role={item.checked === undefined ? "menuitem" : item.stay ? "menuitemcheckbox" : "menuitemradio"}
    tabindex="-1"
    data-label={item.label}
    disabled={item.disabled}
    aria-checked={item.checked}
    aria-haspopup={item.items ? "menu" : undefined}
    aria-label={compact ? item.label : undefined}
    title={compact ? `${item.label}${item.hint ? ` (${item.hint})` : ""}` : undefined}
    onpointermove={(event) => event.currentTarget.focus({ preventScroll: true })}
    onclick={(event) => choose(item, event)}
  >
    {#if item.icon}{const Icon = $derived(item.icon)}<Icon size={16} />{:else if !compact}<i></i>{/if}
    {#if !compact}
      <span>{item.label}</span>
      {#if item.hint}<small>{item.hint}</small>{/if}
      {#if item.items}<ChevronRight size={14} />{/if}
    {/if}
  </button>
{/snippet}

<!-- Le clic droit sur le menu lui-même n'ouvre rien. -->
<div
  class="popup menu"
  role="menu"
  tabindex="-1"
  aria-label={level?.label ?? opened.label}
  bind:this={panel}
  style:left="{position.left}px"
  style:top="{position.top}px"
  oncontextmenu={(event) => event.preventDefault()}
  {onkeydown}
>
  {#if level}
    <button type="button" role="menuitem" tabindex="-1" class="back" onclick={(event) => go(null, event.detail === 0)}>
      <ChevronLeft size={16} /><span>{level.label}</span>
    </button>
    <hr />
  {/if}
  {#each entries as entry, index (index)}
    {#if entry === "line"}<hr />
    {:else if "row" in entry}
      <div class="row" role="group">{#each entry.row as item (item.label)}{@render button(item, true)}{/each}</div>
    {:else if "note" in entry}<p>{entry.note}</p>
    {:else}{@render button(entry, false)}{/if}
  {/each}
</div>

<style>
  .menu {
    z-index: 30;
    min-width: 14rem;
    max-width: 20rem;
    max-height: calc(100dvh - 1rem);
    overflow-y: auto;
    outline: none;
  }

  button {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    width: 100%;
    height: 1.875rem;
    padding: 0 0.6rem;
    border: 0;
    border-radius: 6px;
    background: none;
    text-align: left;

    &:focus {
      outline: none;
      background: var(--hover);
    }
    &:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    &:disabled {
      opacity: 0.45;
    }
    &[aria-checked="true"] {
      background: var(--selected);
    }
    & :global(svg) {
      flex: none;
      color: var(--muted);
    }
    &[aria-checked="true"] :global(svg) {
      color: var(--text);
    }
  }

  .back {
    font-weight: 600;
  }

  i {
    flex: none;
    width: 16px;
  }

  span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small,
  p {
    color: var(--muted);
    font-size: 0.75rem;
  }

  p {
    padding: 0.2rem 0.6rem 0.3rem;
  }

  .row {
    display: flex;
    gap: 2px;

    & button {
      flex: 1;
      justify-content: center;
      padding: 0;
    }
  }

  hr {
    margin: 0.3rem 0.6rem;
    border: 0;
    border-top: 1px solid var(--line);
  }
</style>
