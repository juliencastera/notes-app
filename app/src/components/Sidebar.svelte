<script lang="ts">
  import { CloudOff, GitCompareArrows, Hash, ListTodo, Moon, Notebook as NotebookIcon, NotebookText, Plus, RefreshCw, Sun } from "@lucide/svelte";

  import { shortDate } from "../lib/dates";
  import { menu } from "../lib/menu.svelte";
  import { notebookMenu, tagMenu } from "../lib/menus";
  import { type Scope, store } from "../lib/store.svelte";
  import { toggleTheme } from "../lib/theme.svelte";
  import ProfileMenu from "./ProfileMenu.svelte";

  let adding = $state(false);
  let name = $state("");
  let renaming = $state<string | null>(null);

  const current = (scope: Scope) =>
    store.view === "notes" &&
    !store.query &&
    scope.kind === store.scope.kind &&
    ("value" in scope ? scope.value : "") === ("value" in store.scope ? store.scope.value : "");

  const sync = $derived.by(() => {
    const { running, at, error, local } = store.sync;
    if (running) return { label: "Synchronisation…", detail: "" };
    if (error) return { label: "Non synchronisé", detail: error };
    if (local) return { label: "Sur ce PC", detail: "Aucun dépôt GitHub n'est relié à ce coffre" };
    if (store.unsent) return { label: "À envoyer", detail: "Partira tout seul dans quelques secondes" };
    if (!at) return { label: "Synchroniser", detail: "" };
    return { label: "À jour", detail: `Synchronisé à ${shortDate(at.toISOString())}` };
  });

  function rename(slug: string, input: HTMLInputElement) {
    renaming = null;
    const title = input.value.trim();
    const current = store.notebooks.find((notebook) => notebook.slug === slug)?.title;
    if (title && title !== current) void store.renameNotebook(slug, title);
  }

  async function add() {
    const title = name.trim();
    adding = false;
    name = "";
    if (!title) return;
    const slug = await store.createNotebook(title);
    if (slug) store.show({ kind: "notebook", value: slug });
  }
</script>

<nav class="sidebar" aria-label="Navigation">
  <div class="who"><ProfileMenu /></div>
  <div class="scroll">
    <ul>
      <li>
        <button aria-current={current({ kind: "all" }) || undefined} onclick={() => store.show({ kind: "all" })}>
          <NotebookText size={16} /><span>Toutes les notes</span>
          <small>{store.notes?.length ?? ""}</small>
        </button>
      </li>
      <li>
        <button aria-current={store.view === "todos" || undefined} onclick={() => (store.view = "todos")}>
          <ListTodo size={16} /><span>Todos</span>
          <small>{store.openTodos || ""}</small>
        </button>
      </li>
      {#if store.conflicts.length}
        <li>
          <button
            aria-current={current({ kind: "conflicts" }) || undefined}
            onclick={() => store.show({ kind: "conflicts" })}
          >
            <GitCompareArrows size={16} /><span>Conflits</span>
            <small>{store.conflicts.length}</small>
          </button>
        </li>
      {/if}
    </ul>

    <div class="heading">
      <h2>Carnets</h2>
      <button class="button icon" title="Nouveau carnet" aria-label="Nouveau carnet" onclick={() => (adding = true)}>
        <Plus size={15} />
      </button>
    </div>
    <ul>
      {#if adding}
        <li>
          <input
            class="field"
            aria-label="Nom du carnet"
            placeholder="Nom du carnet"
            {@attach (input) => input.focus()}
            bind:value={name}
            onblur={add}
            onkeydown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                name = "";
                event.currentTarget.blur();
              }
            }}
          />
        </li>
      {/if}
      {#each store.notebooks as { slug, title } (slug)}
        {const scope = $derived({ kind: "notebook", value: slug } as const)}
        <li>
          {#if renaming === slug}
            <input
              class="field"
              aria-label="Nom du carnet"
              value={title}
              {@attach (input) => input.select()}
              onblur={(event) => rename(slug, event.currentTarget)}
              onkeydown={(event) => {
                if (event.key === "Escape") event.currentTarget.value = title;
                if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
              }}
            />
          {:else}
            <button
              aria-current={current(scope) || undefined}
              onclick={() => store.show(scope)}
              ondblclick={() => (renaming = slug)}
              oncontextmenu={(event) => menu.show(event, title, () => notebookMenu(slug, () => (renaming = slug)))}
            >
              <NotebookIcon size={16} /><span>{title}</span>
            </button>
          {/if}
        </li>
      {:else}
        {#if store.notes === null}
          {#each [70, 55, 62] as width (width)}
            <li class="waiting"><div class="skeleton" style:width="{width}%"></div></li>
          {/each}
        {:else if !adding}
          <li class="hint">Range tes notes par sujet avec le bouton +</li>
        {/if}
      {/each}
    </ul>

    {#if store.tags.length}
      <div class="heading"><h2>Tags</h2></div>
      <ul>
        {#each store.tags as [tag, count] (tag)}
          {const scope = $derived({ kind: "tag", value: tag } as const)}
          <li>
            <button
              aria-current={current(scope) || undefined}
              onclick={() => store.show(scope)}
              oncontextmenu={(event) => menu.show(event, `#${tag}`, () => tagMenu(tag))}
            >
              <Hash size={16} /><span>{tag}</span><small>{count}</small>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <footer>
    <button
      class={["button", { failed: store.sync.error }]}
      title="{sync.detail && `${sync.detail}\n`}Synchroniser maintenant : Ctrl+S"
      onclick={() => store.syncNow()}
    >
      <span class={["spin", { on: store.sync.running }]}>
        {#if store.sync.error && !store.sync.running}<CloudOff size={15} />{:else}<RefreshCw size={15} />{/if}
      </span>
      {sync.label}
    </button>
    <button class="button icon" title="Thème clair ou sombre (Ctrl+Maj+L)" aria-label="Changer de thème" onclick={toggleTheme}>
      <span class="sun"><Sun size={16} /></span><span class="moon"><Moon size={16} /></span>
    </button>
  </footer>
</nav>

<style>
  .sidebar {
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: var(--side);
    border-right: 1px solid var(--line);
  }

  .who {
    padding: 0.45rem 0.6rem 0;
  }

  .scroll {
    flex: 1;
    overflow-y: auto;
    padding: 0.6rem;
  }

  ul {
    list-style: none;
  }

  li button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    height: 1.875rem;
    padding: 0 0.5rem;
    border: 0;
    border-radius: 6px;
    background: transparent;
    text-align: left;
    cursor: default;

    & :global(svg) {
      flex: none;
      color: var(--muted);
    }
    &:hover {
      background: var(--hover);
    }
    &[aria-current] {
      background: var(--selected);
      font-weight: 600;
    }
    &[aria-current] :global(svg) {
      color: var(--accent);
    }
  }

  span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }

  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 1.875rem;
    margin-top: 1rem;
    padding-left: 0.5rem;
  }

  h2 {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--muted);
  }

  .hint {
    padding: 0.15rem 0.5rem;
    color: var(--muted);
    font-size: 0.8125rem;
  }

  .waiting {
    display: flex;
    align-items: center;
    height: 1.875rem;
    padding: 0 0.5rem;

    & .skeleton {
      height: 0.75rem;
    }
  }

  .field {
    width: 100%;
  }

  footer {
    display: flex;
    justify-content: space-between;
    padding: 0.5rem 0.6rem;
    border-top: 1px solid var(--line);

    & span {
      flex: none;
      display: grid;
    }
  }

  .failed {
    color: var(--danger);
  }

  .spin.on {
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      rotate: 1turn;
    }
  }

  .moon {
    display: none !important;
  }

  :global(:root:has(> head > meta[name="color-scheme"][content="dark"])) {
    & .sun {
      display: none !important;
    }
    & .moon {
      display: grid !important;
    }
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not(:has(> head > meta[name="color-scheme"][content="light"]))) {
      & .sun {
        display: none !important;
      }
      & .moon {
        display: grid !important;
      }
    }
  }
</style>
