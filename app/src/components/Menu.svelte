<script lang="ts">
  import { ChevronRight } from "@lucide/svelte";
  import { onMount, tick } from "svelte";

  import { type Entry, headsFor, type Item, menu, type Opened } from "../lib/menu.svelte";
  import NotebookMark from "./NotebookMark.svelte";

  let { opened }: { opened: Opened } = $props();

  let panel = $state<HTMLElement>();
  let side = $state<HTMLElement>();
  let position = $state({ left: 0, top: 0 });
  let sidePosition = $state({ left: 0, top: 0 });
  /** Élément dont le sous-menu est ouvert, par son nom : `entries` refait ses éléments dès qu'une coche change. */
  let expanded = $state<string | null>(null);
  const entries = $derived(opened.entries());
  const level = $derived(
    entries.find((entry): entry is Item => entry !== "line" && "label" in entry && entry.label === expanded),
  );
  const before = document.activeElement as HTMLElement | null;

  /** De quoi traverser le menu sans déplier au passage. */
  const PAUSE = 80;
  /** Au repos plus longtemps, la souris n'allait pas vers le sous-menu. */
  const REST = 300;
  let timer = 0;
  let hovered: HTMLButtonElement | null = null;
  /** Où la souris a quitté l'élément déplié, puis sa dernière position. */
  let exit = { x: 0, y: 0 };
  let last = { x: 0, y: 0 };

  const buttons = (of: HTMLElement) => [...of.querySelectorAll<HTMLButtonElement>("button:enabled")];
  const trigger = () => panel!.querySelector<HTMLButtonElement>("[aria-expanded=true]");
  const clamp = (value: number, size: number, room: number) => Math.max(8, Math.min(value, room - size - 8));

  function place() {
    const { anchor } = opened;
    const { width, height } = panel!.getBoundingClientRect();
    const gap = anchor.height ? 4 : 0;
    const below = anchor.bottom + gap;
    const top = below + height > innerHeight - 8 ? anchor.top - height - gap : below;
    position = { left: clamp(anchor.left, width, innerWidth), top: clamp(top, height, innerHeight) };
  }

  /** À droite de son élément, sinon à gauche. */
  function placeSide() {
    const main = panel!.getBoundingClientRect();
    const { width, height } = side!.getBoundingClientRect();
    const right = main.right - 3;
    const left = right + width > innerWidth - 8 ? main.left - width + 3 : right;
    const first = side!.querySelector("button")!.offsetTop;
    const top = trigger()!.getBoundingClientRect().top - first;
    sidePosition = { left: clamp(left, width, innerWidth), top: clamp(top, height, innerHeight) };
  }

  onMount(() => {
    place();
    if (opened.keyboard) focus(buttons(panel!)[0]);
    else panel!.focus({ preventScroll: true });
    return () => clearTimeout(timer);
  });

  async function expand(label: string | null, enter = false) {
    clearTimeout(timer);
    if (expanded !== label) {
      expanded = label;
      await tick();
      if (side) placeSide();
    }
    if (enter && side) buttons(side)[0]?.focus({ preventScroll: true });
  }

  /** Choisit un élément du premier niveau, et déplie le sien s'il en a. */
  function focus(button: HTMLButtonElement | undefined, pause = 0) {
    if (!button) return;
    clearTimeout(timer);
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "nearest" });
    const label = button.ariaHasPopup ? button.dataset.label! : null;
    if (label === expanded) return;
    if (!label || !pause) return void expand(label);
    expanded = null;
    timer = window.setTimeout(() => void expand(label), pause);
  }

  function onpointermove(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (event.pointerType === "touch") return;
    const button = event.currentTarget;
    const point = { x: event.clientX, y: event.clientY };
    const from = last;
    last = point;
    if (side?.contains(button)) {
      clearTimeout(timer);
      hovered = button;
      return button.focus({ preventScroll: true });
    }
    if (button.dataset.label === expanded) exit = point;
    else if (side && headsFor(exit, from, point, side.getBoundingClientRect())) {
      // En route vers le sous-menu : les éléments traversés ne le referment pas.
      clearTimeout(timer);
      timer = window.setTimeout(() => focus(button), REST);
      return;
    }
    if (hovered === button && document.activeElement === button) return;
    hovered = button;
    focus(button, PAUSE);
  }

  function choose(item: Item, event: MouseEvent) {
    // Entrée ou Espace : le clic n'a pas de rang.
    if (item.items) return void expand(item.label, event.detail === 0);
    if (!item.stay) leave();
    item.run?.();
  }

  /** Le focus revient d'où il venait avant d'agir : l'action peut alors écrire dans l'éditeur. */
  function leave() {
    clearTimeout(timer);
    menu.close();
    before?.focus({ preventScroll: true });
  }

  function onkeydown(event: KeyboardEvent) {
    const inSide = side?.contains(document.activeElement) ?? false;
    const all = buttons(inSide ? side! : panel!);
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const { key } = event;
    const inRow = Boolean(all[at]?.closest(".row"));
    const go = (button: HTMLButtonElement | undefined) => (inSide ? button?.focus() : focus(button));
    const back = () => {
      trigger()?.focus();
      void expand(null);
    };
    if (key === "Tab") leave();
    else if (key === "Escape") inSide ? back() : leave();
    else if (key === "ArrowDown" || (key === "ArrowRight" && inRow)) go(all[(at + 1) % all.length]);
    else if (key === "ArrowUp" || (key === "ArrowLeft" && inRow)) go(all.at(at > 0 ? at - 1 : -1));
    else if (key === "Home") go(all[0]);
    else if (key === "End") go(all.at(-1));
    else if (key === "ArrowRight" && all[at]?.ariaHasPopup) void expand(all[at]!.dataset.label!, true);
    else if (key === "ArrowLeft" && inSide) back();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }
</script>

<svelte:window
  onpointerdown={({ target }) =>
    !panel?.contains(target as Node) && !side?.contains(target as Node) && menu.dismiss(target as Node)}
  onresize={() => menu.close()}
  onblur={() => menu.close()}
/>

{#snippet button(item: Item, compact: boolean)}
  <button
    type="button"
    role={item.checked === undefined ? "menuitem" : item.stay ? "menuitemcheckbox" : "menuitemradio"}
    tabindex="-1"
    data-label={item.label}
    data-profile={item.color}
    disabled={item.disabled}
    aria-checked={item.checked}
    aria-haspopup={item.items ? "menu" : undefined}
    aria-label={compact ? item.label : undefined}
    title={compact ? `${item.label}${item.hint ? ` (${item.hint})` : ""}` : undefined}
    aria-expanded={item.items ? expanded === item.label : undefined}
    {onpointermove}
    onclick={(event) => choose(item, event)}
  >
    {#if item.icon}{const Icon = $derived(item.icon)}<Icon size={16} />{:else if item.notebook}<NotebookMark notebook={item.notebook} />{:else if item.color}<b class={["dot", { auto: item.auto }]}></b>{:else if !compact}<i></i>{/if}
    {#if !compact}
      <span>{item.label}</span>
      {#if item.hint}<small>{item.hint}</small>{/if}
      {#if item.items}<ChevronRight size={14} />{/if}
    {/if}
  </button>
{/snippet}

{#snippet list(entries: Entry[])}
  {#each entries as entry, index (index)}
    {#if entry === "line"}<hr />
    {:else if "row" in entry}
      <div class="row" role="group">{#each entry.row as item (item.label)}{@render button(item, true)}{/each}</div>
    {:else if "note" in entry}<p>{entry.note}</p>
    {:else}{@render button(entry, false)}{/if}
  {/each}
{/snippet}

<!-- Le clic droit sur le menu lui-même n'ouvre rien. -->
<div
  class="popup menu"
  role="menu"
  tabindex="-1"
  aria-label={opened.label}
  bind:this={panel}
  style:left="{position.left}px"
  style:top="{position.top}px"
  oncontextmenu={(event) => event.preventDefault()}
  {onkeydown}
>
  {@render list(entries)}
</div>
{#if level?.items}
  <div
    class="popup menu"
    role="menu"
    tabindex="-1"
    aria-label={level.label}
    bind:this={side}
    style:left="{sidePosition.left}px"
    style:top="{sidePosition.top}px"
    oncontextmenu={(event) => event.preventDefault()}
    {onkeydown}
  >
    {@render list(level.items())}
  </div>
{/if}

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

    &:focus,
    &[aria-expanded="true"] {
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
    &[data-profile] > :global(svg:first-child) {
      color: var(--profile);
    }
  }

  i {
    flex: none;
    width: 16px;
  }

  .dot {
    flex: none;
    width: 14px;
    height: 14px;
    margin: 1px;
    border: 3px solid var(--profile);
    border-radius: 50%;
    background: var(--profile);

    &.auto {
      background: none;
    }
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
