<script lang="ts">
  import { FilePlus, NotebookText } from "@lucide/svelte";

  import type { Mention } from "../lib/editor/types";
  import { findNotes } from "../lib/find";
  import { hrefTo } from "../lib/links";
  import { nameOf } from "../lib/names";
  import { store } from "../lib/store.svelte";
  import { ui } from "../lib/ui.svelte";
  import { t } from "../lib/lang";

  let { mention, close }: { mention: Mention; close: () => void } = $props();
  let index = $state(0);

  const query = $derived(mention.query.trim());
  const found = $derived(
    findNotes(
      (store.notes ?? []).filter((note) => note.id !== store.selectedId),
      query,
      7,
    ),
  );
  const count = $derived(found.length + (query ? 1 : 0));
  const above = $derived(mention.bottom + 290 > innerHeight);

  $effect(() => {
    void query;
    index = 0;
  });

  function choose(position: number) {
    const note = found[position];
    // La note citée peut ne pas exister encore : on la crée sans quitter celle qu'on écrit.
    const id = note?.id ?? store.create(query, { open: false });
    ui.editor?.insertLink(note ? nameOf(note) : query, hrefTo(id));
    close();
  }

  export function onkeydown(event: KeyboardEvent): boolean {
    if (!count) return false;
    if (event.key === "ArrowDown") index = (index + 1) % count;
    else if (event.key === "ArrowUp") index = (index + count - 1) % count;
    else if (event.key === "Enter" || event.key === "Tab") choose(index);
    else if (event.key === "Escape") close();
    else return false;
    event.preventDefault();
    return true;
  }
</script>

{#if count}
  <div
    class="popup"
    role="listbox"
    aria-label={t("Citer une note", "Link to a note")}
    style:left="{Math.min(mention.x, innerWidth - 330)}px"
    style:top={above ? null : `${mention.bottom + 6}px`}
    style:bottom={above ? `${innerHeight - mention.top + 6}px` : null}
  >
    {#each found as note, position (note.id)}
      <button
        role="option"
        aria-selected={position === index}
        onpointermove={() => (index = position)}
        onmousedown={(event) => {
          event.preventDefault();
          choose(position);
        }}
      >
        <NotebookText size={15} /><span>{nameOf(note)}</span>
      </button>
    {/each}
    {#if query}
      <button
        role="option"
        aria-selected={index === found.length}
        onpointermove={() => (index = found.length)}
        onmousedown={(event) => {
          event.preventDefault();
          choose(found.length);
        }}
      >
        <FilePlus size={15} /><span>{t(`Créer « ${query} »`, `Create “${query}”`)}</span>
      </button>
    {/if}
  </div>
{/if}

<style>
  .popup {
    z-index: 15;
    width: 20rem;
  }

  button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    height: 2rem;
    padding: 0 0.5rem;
    border: 0;
    border-radius: 6px;
    background: none;
    text-align: left;

    &[aria-selected="true"] {
      background: var(--selected);
    }
    & :global(svg) {
      flex: none;
      color: var(--muted);
    }
    & span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>
