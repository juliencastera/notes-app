<script lang="ts">
  import { api } from "../lib/api";
  import { nameOf, restOf } from "../lib/names";
  import { store } from "../lib/store.svelte";
  import type { NoteRow } from "../lib/types";
  import { t } from "../lib/lang";

  let { id }: { id: string } = $props();
  let links = $state.raw<{ id: string; rows: NoteRow[] } | null>(null);

  // Relu à chaque actualisation de la liste : une citation ajoutée ailleurs apparaît ici.
  $effect(() => {
    const wanted = id;
    let current = true;
    void store.everyTodo;
    api.backlinks(wanted).then(
      (rows) => {
        if (current) links = { id: wanted, rows };
      },
      (error: unknown) => {
        if (current) store.fail(t("Citations illisibles", "Couldn't read the backlinks"), error);
      },
    );
    return () => (current = false);
  });

  const rows = $derived(links?.id === id ? links.rows.filter((note) => note.profile === store.profile.slug) : null);
</script>

{#if rows?.length}
  <aside aria-label={t("Notes qui citent celle-ci", "Notes that link to this one")}>
    <h2>{t(`Citée dans ${rows.length === 1 ? "une note" : `${rows.length} notes`}`, `Linked from ${rows.length === 1 ? "one note" : `${rows.length} notes`}`)}</h2>
    <ul>
      {#each rows as note (note.id)}
        <li>
          <button onpointerenter={() => store.prefetch(note.id)} onclick={() => store.select(note.id)}>
            <strong>{nameOf(note)}</strong><span>{restOf(note)}</span>
          </button>
        </li>
      {/each}
    </ul>
  </aside>
{/if}

<style>
  aside {
    max-width: 43.5rem;
    margin: 0 1.25rem 1.5rem calc(1.25rem + var(--gutter, 0px));
    padding-top: 0.9rem;
    border-top: 1px solid var(--line);
  }

  h2 {
    margin-bottom: 0.25rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--muted);
  }

  ul {
    list-style: none;
    margin-inline: -0.5rem;
  }

  button {
    display: flex;
    gap: 0.75rem;
    width: 100%;
    padding: 0.35rem 0.5rem;
    border: 0;
    border-radius: 6px;
    background: none;
    text-align: left;
    white-space: nowrap;

    &:hover {
      background: var(--hover);
    }
    & strong {
      flex: none;
      max-width: 50%;
      overflow: hidden;
      text-overflow: ellipsis;
      font-weight: 600;
    }
    & span {
      overflow: hidden;
      text-overflow: ellipsis;
      color: var(--muted);
    }
  }
</style>
