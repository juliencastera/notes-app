<script lang="ts">
  import { ChevronRight, FileText, PanelLeft, Trash2, Undo2 } from "@lucide/svelte";
  import { SvelteSet } from "svelte/reactivity";

  import { shortDate } from "../lib/dates";
  import { menu } from "../lib/menu.svelte";
  import { askErase, restore, trashMenu } from "../lib/menus";
  import { store } from "../lib/store.svelte";
  import { type Binned, daysLeft, tally } from "../lib/trash";
  import type { NoteRow } from "../lib/types";
  import { ui } from "../lib/ui.svelte";
  import NotebookMark from "./NotebookMark.svelte";
  import TrashDays from "./TrashDays.svelte";

  /** Carnets supprimés dont on regarde les notes. */
  const opened = new SvelteSet<string>();

  const titleOf = ({ notebook, notes }: Binned) => notebook?.title ?? notes[0]!.title;

  function left(at: string): string {
    const days = daysLeft(at, store.trash.days);
    return days === null ? "" : days ? `encore ${days} j` : "à la prochaine synchro";
  }

  /** Une note d'un carnet supprimé, seule. */
  const single = (note: NoteRow): Binned => ({ key: note.id, at: note.deleted!, notebook: null, notes: [note] });
</script>

{#snippet actions(line: Binned)}
  <button class="button" aria-label="Restaurer {titleOf(line)}" onclick={() => restore(line)}>
    <Undo2 size={15} />Restaurer
  </button>
  <button
    class="button icon"
    title="Supprimer définitivement"
    aria-label="Supprimer définitivement {titleOf(line)}"
    onclick={() => askErase([line])}
  >
    <Trash2 size={15} />
  </button>
{/snippet}

<main>
  <header>
    <button
      class="button icon"
      title="Carnets (Ctrl+Maj+B)"
      aria-label="Afficher ou masquer les carnets"
      onclick={() => (ui.sidebar = !ui.sidebar)}
    >
      <PanelLeft size={16} />
    </button>
    <h1>Corbeille</h1>
    <div class="tools">
      <TrashDays />
      <button class="button" disabled={!store.bins.length} onclick={() => askErase(store.bins)}>Vider la corbeille</button>
    </div>
  </header>

  <div class="scroll">
    {#if store.notes === null}
      <div class="column" aria-busy="true" aria-label="Chargement de la corbeille">
        {#each [44, 61, 38] as width (width)}
          <div class="line"><div class="skeleton" style:width="{width}%"></div></div>
        {/each}
      </div>
    {:else}
      <ul class="column">
        {#each store.bins as line (line.key)}
          {const { notebook, notes, at } = $derived(line)}
          {const open = $derived(opened.has(line.key))}
          <li>
            <div class="line" role="group" aria-label={titleOf(line)} oncontextmenu={(event) => menu.show(event, titleOf(line), () => trashMenu(line))}>
              {#if notebook}
                <NotebookMark {notebook} />
                {#if notes.length}
                  <button
                    class="text"
                    aria-expanded={open}
                    onclick={() => (open ? opened.delete(line.key) : opened.add(line.key))}
                  >
                    <b>{notebook.title}</b><small>Carnet, {tally(0, notes.length)}</small><ChevronRight size={14} />
                  </button>
                {:else}
                  <div class="text"><b>{notebook.title}</b><small>Carnet vide</small></div>
                {/if}
              {:else}
                <FileText size={16} />
                <div class="text"><b>{notes[0]!.title}</b><small>{notes[0]!.excerpt}</small></div>
              {/if}
              <time datetime={at} title="Dans la corbeille depuis : {shortDate(at)}">{left(at) || shortDate(at)}</time>
              {@render actions(line)}
            </div>
            {#if notebook && open}
              <ul class="inside" aria-label="Notes de {notebook.title}">
                {#each notes as note (note.id)}
                  <li
                    class="line"
                    oncontextmenu={(event) => menu.show(event, note.title, () => trashMenu(single(note)))}
                  >
                    <FileText size={16} />
                    <div class="text"><b>{note.title}</b><small>{note.excerpt}</small></div>
                    {@render actions(single(note))}
                  </li>
                {/each}
              </ul>
            {/if}
          </li>
        {:else}
          <li class="empty">La corbeille est vide. Les notes et les carnets supprimés attendront ici, prêts à être restaurés.</li>
        {/each}
      </ul>
    {/if}
  </div>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    background: var(--page);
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

  .scroll {
    flex: 1;
    overflow-y: auto;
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

    & b {
      flex: 0 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: inherit;
    }
    & small {
      flex: 0 100 auto;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--muted);
      font-size: 0.8125rem;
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
