<script lang="ts">
  import {
    AlignCenter,
    AlignLeft,
    AlignRight,
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    BetweenHorizontalEnd,
    BetweenHorizontalStart,
    BetweenVerticalEnd,
    BetweenVerticalStart,
    Ellipsis,
    EllipsisVertical,
    Plus,
    Trash2,
  } from "@lucide/svelte";

  import type { NoteEditor, TableAction, TableAlign, TableState } from "../lib/editor/types";
  import { type Entry, type Item, menu } from "../lib/menu.svelte";

  let { table, editor, scroller }: { table: TableState; editor: NoteEditor; scroller: HTMLElement } = $props();

  type Axis = "row" | "column";

  let open = $state<Axis | null>(null);
  /** Tableau et cellules choisies, dans le repère de la zone qui défile. */
  let box = $state.raw({ left: 0, top: 0, width: 0, height: 0, bottom: 0, x: 0, y: 0, columnShown: false });

  const aligns: [TableAlign, string, typeof Plus][] = [
    ["left", "Aligner à gauche", AlignLeft],
    ["center", "Centrer", AlignCenter],
    ["right", "Aligner à droite", AlignRight],
  ];

  function entries(axis: Axis): Entry[] {
    const [first, end] = table[axis];
    const several = end - first > 1;
    const item = (action: TableAction, label: string, icon: typeof Plus, disabled = false): Item => ({
      label,
      icon,
      disabled,
      run: () => editor.editTable(action),
    });
    const common: Entry[] = ["line", item("delete", "Supprimer le tableau", Trash2)];
    if (axis === "row") {
      return [
        item("rowAbove", "Insérer au-dessus", BetweenHorizontalStart),
        item("rowBelow", "Insérer en dessous", BetweenHorizontalEnd),
        item("rowUp", "Monter", ArrowUp, several || first === 0),
        item("rowDown", "Descendre", ArrowDown, several || end === table.rows),
        item("rowDelete", several ? `Supprimer les ${end - first} lignes` : "Supprimer la ligne", Trash2),
        ...common,
      ];
    }
    return [
      { row: aligns.map(([value, label, icon]) => ({ ...item(value, label, icon), checked: table.align === value })) },
      "line",
      item("columnBefore", "Insérer à gauche", BetweenVerticalStart),
      item("columnAfter", "Insérer à droite", BetweenVerticalEnd),
      item("columnLeft", "Déplacer à gauche", ArrowLeft, several || first === 0),
      item("columnRight", "Déplacer à droite", ArrowRight, several || end === table.columns),
      item("columnDelete", several ? `Supprimer les ${end - first} colonnes` : "Supprimer la colonne", Trash2),
      ...common,
    ];
  }

  function measure({ element, row, column }: TableState) {
    const wrapper = element.parentElement!;
    const first = element.rows[row[0]]?.cells[column[0]]?.getBoundingClientRect();
    const last = element.rows[row[1] - 1]?.cells[column[1] - 1]?.getBoundingClientRect();
    if (!first || !last) return;
    const origin = scroller.getBoundingClientRect();
    const [dx, dy] = [scroller.scrollLeft - origin.left, scroller.scrollTop - origin.top];
    const grid = element.getBoundingClientRect();
    const view = wrapper.getBoundingClientRect();
    const right = Math.min(grid.right, view.right);
    const x = (first.left + last.right) / 2;
    box = {
      left: view.left + dx,
      top: grid.top + dy,
      width: right - view.left,
      height: grid.height,
      bottom: view.bottom + dy,
      x: x + dx,
      y: (first.top + last.bottom) / 2 + dy,
      columnShown: x > view.left && x < view.right,
    };
  }

  $effect(() => {
    const current = table;
    const update = () => measure(current);
    update();
    const wrapper = current.element.parentElement!;
    const sizes = new ResizeObserver(update);
    // Le texte entier aussi : ce qui grandit au-dessus déplace le tableau.
    for (const element of [current.element, wrapper, wrapper.parentElement!]) sizes.observe(element);
    wrapper.addEventListener("scroll", update);
    return () => {
      sizes.disconnect();
      wrapper.removeEventListener("scroll", update);
    };
  });

  function toggle(axis: Axis, button: Element) {
    open = axis;
    menu.under(button, axis === "row" ? "Ligne" : "Colonne", () => entries(axis));
  }

  /** Garde le curseur dans la cellule. */
  const keepFocus = (event: Event) => event.preventDefault();
</script>

{#snippet handle(axis: Axis, label: string, Icon: typeof Plus, style: string)}
  <button
    type="button"
    class={["handle", axis]}
    {style}
    tabindex="-1"
    title={label}
    aria-label={label}
    aria-haspopup="menu"
    aria-expanded={menu.current !== null && open === axis}
    onmousedown={keepFocus}
    onclick={(event) => toggle(axis, event.currentTarget)}
  >
    <Icon size={14} />
  </button>
{/snippet}

{#snippet add(action: TableAction, label: string, style: string)}
  <button
    type="button"
    class="add"
    {style}
    tabindex="-1"
    title={label}
    aria-label={label}
    onmousedown={keepFocus}
    onclick={() => editor.editTable(action)}
  >
    <Plus size={12} />
  </button>
{/snippet}

<div class="table-tools">
  {#if box.columnShown}
    {@render handle("column", "Régler la colonne", Ellipsis, `left:${box.x}px;top:${box.top}px`)}
  {/if}
  {@render handle("row", "Régler la ligne", EllipsisVertical, `left:${box.left}px;top:${box.y}px`)}
  {@render add("columnEnd", "Ajouter une colonne", `left:${box.left + box.width + 2}px;top:${box.top}px;width:14px;height:${box.height}px`)}
  {@render add("rowEnd", "Ajouter une ligne", `left:${box.left}px;top:${box.bottom + 3}px;width:${box.width}px;height:18px`)}
</div>

<style>
  .handle,
  .add {
    position: absolute;
    z-index: 5;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 5px;
    color: var(--muted);
    background: var(--hover);

    &:hover,
    &[aria-expanded="true"] {
      color: var(--on-accent);
      background: var(--accent);
    }
  }

  .column {
    width: 2rem;
    height: 16px;
    translate: -50% calc(-100% - 2px);
  }

  .row {
    width: 14px;
    height: 1.75rem;
    translate: calc(-100% - 2px) -50%;
  }
</style>
