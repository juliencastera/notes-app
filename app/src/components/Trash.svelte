<script lang="ts">
  import { ChevronRight, FileText, PanelLeft, Trash2, Undo2 } from "@lucide/svelte";
  import { onMount, tick, untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";

  import { shortDate } from "../lib/dates";
  import { keymap } from "../lib/keymap.svelte";
  import { menu } from "../lib/menu.svelte";
  import { askErase, restore, trashMenu } from "../lib/menus";
  import { nameOf, restOf } from "../lib/names";
  import { store } from "../lib/store.svelte";
  import { alone, type Binned, daysLeft, tally } from "../lib/trash";
  import type { NoteRow } from "../lib/types";
  import { ui } from "../lib/ui.svelte";
  import NotebookMark from "./NotebookMark.svelte";
  import TrashDays from "./TrashDays.svelte";
  import TrashPreview from "./TrashPreview.svelte";
  import { t } from "../lib/lang";

  /** Carnets dont on regarde les notes. */
  const opened = new SvelteSet<string>();

  let root = $state<HTMLElement>();
  let list = $state<HTMLElement>();
  let preview = $state<ReturnType<typeof TrashPreview>>();

  const previewed = $derived(store.bins.flatMap(({ notes }) => notes).find(({ id }) => id === store.previewing));

  const titleOf = ({ notebook, notes }: Binned) => notebook?.title ?? nameOf(notes[0]!);

  function left(at: string): string {
    const days = daysLeft(at, store.trash.days);
    return days === null ? "" : days ? t(`encore ${days} j`, `${days} day${days > 1 ? "s" : ""} left`) : t("à la prochaine synchro", "at the next sync");
  }

  // Les lignes qui prennent le focus, dans l'ordre où elles se lisent.
  const stops = () => [...(list?.querySelectorAll<HTMLElement>("[data-line]") ?? [])];
  const stopOf = (key: string | null) => stops().find((stop) => stop.dataset.line === key);
  /** Faute de place, l'aperçu a remplacé la liste. */
  const covered = () => !list?.checkVisibility();

  function goTo(stop: HTMLElement | undefined): void {
    stop?.focus({ preventScroll: true });
    stop?.scrollIntoView({ block: "nearest" });
  }

  /** Là où le clavier continue : la ligne de la note lue, ou son texte si la liste est cachée. */
  function resume(fallback = 0): void {
    if (covered()) return preview?.focus();
    const all = stops();
    goTo(stopOf(store.previewing) ?? all[Math.min(fallback, all.length - 1)] ?? root);
  }

  async function show(note: NoteRow, enter: boolean) {
    const again = store.previewing === note.id;
    store.previewing = note.id;
    await tick();
    if (covered() || (again && enter)) preview?.focus();
  }

  async function close() {
    const last = store.previewing;
    store.previewing = null;
    await tick();
    goTo(stopOf(last) ?? stops()[0] ?? root);
  }

  /** Toutes les notes, même celles d'un carnet replié. */
  function move(step: 1 | -1) {
    const order = store.bins.flatMap(({ notes }) => notes);
    const next = order[order.findIndex(({ id }) => id === store.previewing) + step];
    if (next) store.previewing = next.id;
  }

  // La note lue est toujours visible dans la liste.
  $effect(() => {
    const id = store.previewing;
    if (!id) return;
    const slug = untrack(() => store.bins.find(({ notes }) => notes.some((note) => note.id === id))?.notebook?.slug);
    if (slug) opened.add(slug);
    void tick().then(() => stopOf(id)?.scrollIntoView({ block: "nearest" }));
  });

  // Ce qu'on vient de restaurer ou d'effacer emporte le focus : il passe à la ligne qui prend sa place.
  $effect.pre(() => {
    void store.bins;
    const active = document.activeElement;
    if (!root?.contains(active)) return;
    const line = active?.closest(".line")?.querySelector<HTMLElement>("[data-line]");
    const index = line ? stops().indexOf(line) : 0;
    void tick().then(() => {
      if (!document.activeElement || document.activeElement === document.body) resume(index);
    });
  });

  onMount(() => {
    // On arrive par un lien vers une note supprimée.
    if (store.previewing) return resume();
    // Arrivé au clavier depuis une note, le focus est parti avec elle : les flèches doivent marcher tout de suite.
    void tick().then(() => {
      if (document.activeElement === document.body) resume();
    });
  });

  /** La ligne où est le focus, sinon la note lue. */
  function target(): Binned | null {
    const active = document.activeElement?.closest(".line")?.querySelector<HTMLElement>("[data-line]");
    const key = active?.dataset.line;
    for (const line of store.bins) {
      if (line.key === key) return line;
      const note = line.notes.find(({ id }) => id === (key ?? store.previewing));
      if (note) return alone(note);
    }
    return null;
  }

  function onkeydown(event: KeyboardEvent) {
    const from = event.target as HTMLElement;
    if (from.closest("select")) return;
    const line = keymap.is(event, "trash.restore") || keymap.is(event, "trash.erase") ? target() : null;
    if (line) {
      if (keymap.is(event, "trash.restore")) restore(line);
      else askErase([line]);
    } else if (previewed && keymap.is(event, "trash.next")) move(1);
    else if (previewed && keymap.is(event, "trash.previous")) move(-1);
    else if (event.shiftKey || event.metaKey || event.altKey || event.ctrlKey) return;
    else if (event.key === "Escape" && store.previewing) {
      if (list?.contains(from) || covered()) void close();
      else resume();
    } else if (list?.contains(from) || from === root) {
      if (!walk(event.key)) return;
    } else return;
    event.preventDefault();
  }

  /** Les flèches, dans la liste. */
  function walk(key: string): boolean {
    const all = stops();
    const here = all.indexOf(document.activeElement?.closest(".line")?.querySelector("[data-line]") as HTMLElement);
    const { slug } = all[here]?.dataset ?? {};
    if (slug && (key === "ArrowRight" || key === "ArrowLeft")) {
      if (key === "ArrowRight") opened.add(slug);
      else opened.delete(slug);
      return true;
    }
    if (key === "ArrowLeft") {
      // D'une note à son carnet.
      const parent = all[here]?.closest(".inside")?.parentElement?.querySelector<HTMLElement>("[data-line]");
      goTo(parent ?? undefined);
      return Boolean(parent);
    }
    const next = { ArrowDown: here + 1, ArrowUp: Math.max(here - 1, 0), Home: 0, End: all.length - 1 }[key];
    if (next === undefined) return false;
    const stop = all[next];
    goTo(stop);
    // L'aperçu suit, dès qu'il est ouvert.
    if (stop && !stop.dataset.slug && store.previewing) store.previewing = stop.dataset.line!;
    return true;
  }
</script>

{#snippet actions(line: Binned)}
  <button class="button" title={t("Restaurer", "Restore")} aria-label={t(`Restaurer ${titleOf(line)}`, `Restore ${titleOf(line)}`)} onclick={() => restore(line)}>
    <Undo2 size={15} /><span>{t("Restaurer", "Restore")}</span>
  </button>
  <button
    class="button icon"
    title={t("Supprimer définitivement", "Delete permanently")}
    aria-label={t(`Supprimer définitivement ${titleOf(line)}`, `Permanently delete ${titleOf(line)}`)}
    onclick={() => askErase([line])}
  >
    <Trash2 size={15} />
  </button>
{/snippet}

{#snippet noteLine(note: NoteRow, showTime: boolean)}
  <div
    class={["line", "note", { current: store.previewing === note.id }]}
    role="group"
    aria-label={nameOf(note)}
    oncontextmenu={(event) => menu.show(event, nameOf(note), () => trashMenu(alone(note)))}
  >
    <FileText size={16} />
    <button
      class="text"
      data-line={note.id}
      aria-current={store.previewing === note.id ? "true" : undefined}
      onclick={(event) => show(note, event.detail === 0)}
    >
      <b>{nameOf(note)}</b><small>{restOf(note)}</small>
    </button>
    {#if showTime}{@render time(note.deleted!)}{/if}
    {@render actions(alone(note))}
  </div>
{/snippet}

{#snippet time(at: string)}
  <time datetime={at} title={t(`Dans la corbeille depuis : ${shortDate(at)}`, `In the trash since: ${shortDate(at)}`)}>{left(at) || shortDate(at)}</time>
{/snippet}

<!-- Les touches de la corbeille valent où que soit le focus, liste ou aperçu. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<main bind:this={root} tabindex="-1" {onkeydown}>
  <header>
    <button
      class="button icon"
      title={keymap.tip(t("Carnets", "Notebooks"), "sidebar")}
      aria-label={t("Afficher ou masquer les carnets", "Show or hide the notebooks")}
      onclick={() => (ui.sidebar = !ui.sidebar)}
    >
      <PanelLeft size={16} />
    </button>
    <h1>{t("Corbeille", "Trash")}</h1>
    <div class="tools">
      <TrashDays />
      <button class="button" disabled={!store.bins.length} onclick={() => askErase(store.bins)}>{t("Vider la corbeille", "Empty the trash")}</button>
    </div>
  </header>

  <div class={["body", { reading: previewed }]}>
    <div class="scroll" bind:this={list}>
      {#if store.notes === null}
        <div class="column" aria-busy="true" aria-label={t("Chargement de la corbeille", "Loading the trash")}>
          {#each [44, 61, 38] as width (width)}
            <div class="line"><div class="skeleton" style:width="{width}%"></div></div>
          {/each}
        </div>
      {:else}
        <ul class="column">
          {#each store.bins as line (line.key)}
            {const { notebook, notes, at, whole } = $derived(line)}
            <li>
              {#if notebook}
                {const open = $derived(opened.has(notebook.slug))}
                <div
                  class="line"
                  role="group"
                  aria-label={notebook.title}
                  oncontextmenu={(event) => menu.show(event, notebook.title, () => trashMenu(line))}
                >
                  <NotebookMark {notebook} />
                  <button
                    class="text"
                    data-line={line.key}
                    data-slug={notes.length ? notebook.slug : ""}
                    aria-expanded={notes.length ? open : undefined}
                    onclick={() => (open ? opened.delete(notebook.slug) : opened.add(notebook.slug))}
                  >
                    <b>{notebook.title}</b>
                    <small class="count">
                      {#if !notes.length}{t("Carnet vide", "Empty notebook")}{:else}{#if whole}<i>{t("Carnet,", "Notebook,")} </i>{/if}{tally(0, notes.length)}{#if !whole}<i> {t("de ce carnet", "from this notebook")}</i>{/if}{/if}
                    </small>
                    {#if notes.length}<ChevronRight size={14} />{/if}
                  </button>
                  {@render time(at)}
                  {@render actions(line)}
                </div>
                {#if open && notes.length}
                  <ul class="inside" aria-label={t(`Notes de ${notebook.title}`, `Notes in ${notebook.title}`)}>
                    {#each notes as note (note.id)}<li>{@render noteLine(note, false)}</li>{/each}
                  </ul>
                {/if}
              {:else}
                {@render noteLine(notes[0]!, true)}
              {/if}
            </li>
          {:else}
            <li class="empty">{t("La corbeille est vide. Les notes et les carnets supprimés attendront ici, prêts à être restaurés.", "The trash is empty. Deleted notes and notebooks will wait here, ready to be restored.")}</li>
          {/each}
        </ul>
      {/if}
    </div>
    {#if previewed}<TrashPreview row={previewed} {move} {close} bind:this={preview} />{/if}
  </div>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--page);
    outline: none;
    container: trash / inline-size;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    padding: 0.6rem 1rem;
    border-bottom: 1px solid var(--line);
  }

  h1 {
    font-size: 0.9375rem;
    font-weight: 650;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.35rem 0.75rem;
    margin-left: auto;
  }

  .body {
    flex: 1;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    min-height: 0;
  }

  .scroll {
    overflow-y: auto;
  }

  /* La liste se resserre : le reste d'une ligne se lit dans l'aperçu. */
  .reading {
    grid-template-columns: 21rem minmax(0, 1fr);

    & .scroll {
      border-right: 1px solid var(--line);
    }
    & .column {
      padding-inline: 0.5rem;
    }
    & .note small,
    & .note > .button,
    & .line:not(.note) time,
    & .count i,
    & .line > .button span {
      display: none;
    }
    & .line > .button {
      width: 1.875rem;
      padding: 0;
    }
    & .note {
      padding-right: 0.6rem;
    }
    & .inside {
      margin-left: 1rem;
    }
  }

  @container trash (width < 46rem) {
    .reading {
      grid-template-columns: minmax(0, 1fr);

      & .scroll {
        display: none;
      }
    }
  }

  .column {
    max-width: 58rem;
    padding: 0.75rem 0.75rem 3rem;
  }

  ul {
    list-style: none;
  }

  .line {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 2.5rem;
    padding: 0 0.3rem 0 0.5rem;
    border-radius: 7px;
    /* Une corbeille longtemps gardée peut être longue : seules les lignes visibles sont dessinées. */
    content-visibility: auto;
    contain-intrinsic-height: auto 2.5rem;

    &:hover {
      background: var(--hover);
    }
    &.current {
      background: var(--selected);
    }
    /* Sur toute la ligne : `content-visibility` rognerait l'anneau du bouton. */
    &:has(.text:focus-visible) {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    & > :global(svg) {
      flex: none;
      color: var(--muted);
    }
    & > .button {
      flex: none;
      color: var(--muted);

      &:hover {
        color: var(--text);
        background: var(--selected);
      }
    }
    & .skeleton {
      height: 0.8rem;
    }
  }

  .text {
    flex: 1;
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
    min-width: 0;
    padding: 0.45rem 0;
    border: 0;
    background: none;
    text-align: left;
    outline: none;

    & b {
      flex: 0 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: inherit;
    }
    & small {
      /* Prend ce que le titre laisse, sans jamais le raccourcir. */
      flex: 1 1 0;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--muted);
      font-size: 0.8125rem;
    }
    & .count {
      flex: none;

      & i {
        font-style: normal;
      }
    }
    & :global(svg) {
      flex: none;
      align-self: center;
      color: var(--muted);
      transition: rotate 150ms var(--ease);
    }
    &[aria-expanded="true"] :global(svg) {
      rotate: 90deg;
    }
  }

  time {
    flex: none;
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }

  .inside {
    margin-left: 1.6rem;
  }

  .empty {
    max-width: 30rem;
    padding: 0.75rem 0.5rem;
    color: var(--muted);
  }
</style>
