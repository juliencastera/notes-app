<script lang="ts">
  import { onMount } from "svelte";

  import type { NoteEditor } from "../lib/editor/types";
  import { ui } from "../lib/ui.svelte";
  import { t } from "../lib/lang";

  let { editor }: { editor: NoteEditor } = $props();

  const SIZE = 8;
  let columns = $state(3);
  let rows = $state(3);
  let panel = $state<HTMLElement>();
  let position = $state({ left: 0, top: 0 });

  const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;
  const size = (columns: number, rows: number) => `${plural(columns, t("colonne", "column"))}, ${plural(rows, t("ligne", "row"))}`;

  function insert() {
    ui.tablePicker = false;
    editor.insertTable(rows, columns);
  }

  function close(returnFocus: boolean) {
    ui.tablePicker = false;
    if (returnFocus) editor.focus();
  }

  const focusCell = () => panel?.querySelector<HTMLElement>(`[data-cell="${columns}-${rows}"]`)?.focus();

  function onkeydown(event: KeyboardEvent) {
    const within = (value: number) => Math.min(Math.max(value, 1), SIZE);
    if (event.key === "ArrowRight") columns = within(columns + 1);
    else if (event.key === "ArrowLeft") columns = within(columns - 1);
    else if (event.key === "ArrowDown") rows = within(rows + 1);
    else if (event.key === "ArrowUp") rows = within(rows - 1);
    else if (event.key === "Escape") close(true);
    else return;
    event.preventDefault();
    event.stopPropagation();
    focusCell();
  }

  onMount(() => {
    const anchor = document.querySelector("#table-button")!.getBoundingClientRect();
    const box = panel!.getBoundingClientRect();
    position = {
      left: Math.max(8, Math.min(anchor.left, innerWidth - box.width - 8)),
      top: Math.max(8, Math.min(anchor.bottom + 6, innerHeight - box.height - 8)),
    };
    focusCell();
  });
</script>

<svelte:window
  onpointerdown={(event) => {
    const target = event.target as HTMLElement;
    if (!panel?.contains(target) && !target.closest("#table-button")) close(false);
  }}
/>

<!-- Les flèches et Échap valent pour toute la grille. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="popup"
  role="group"
  aria-label={t("Taille du tableau", "Table size")}
  bind:this={panel}
  style:left="{position.left}px"
  style:top="{position.top}px"
  {onkeydown}
>
  <div class="grid" style:--size={SIZE}>
    {#each { length: SIZE }, row}
      {#each { length: SIZE }, column}
        <button
          type="button"
          data-cell="{column + 1}-{row + 1}"
          class={{ chosen: column < columns && row < rows, head: row === 0 }}
          tabindex={column + 1 === columns && row + 1 === rows ? 0 : -1}
          aria-label={size(column + 1, row + 1)}
          onpointerenter={() => {
            columns = column + 1;
            rows = row + 1;
          }}
          onclick={insert}
        ></button>
      {/each}
    {/each}
  </div>
  <p>{size(columns, rows)}</p>
</div>

<style>
  .popup {
    z-index: 20;
    padding: 0.6rem;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(var(--size), 1.5rem);
  }

  /* Le bouton touche ses voisins : aucun trou où le pointeur perdrait la sélection. */
  button {
    width: 1.5rem;
    height: 1.5rem;
    padding: 1.5px;
    border: 0;
    outline-offset: -1px;
    background: none;

    &::before {
      content: "";
      display: block;
      height: 100%;
      border: 1px solid var(--control);
      border-radius: 3px;
    }
    &.chosen::before {
      border-color: var(--accent);
      background: color-mix(in oklab, var(--accent) 22%, transparent);
    }
    &.chosen.head::before {
      background: color-mix(in oklab, var(--accent) 60%, transparent);
    }
  }

  p {
    margin: 0.45rem 0 0;
    text-align: center;
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
</style>
