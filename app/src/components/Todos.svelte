<script lang="ts">
  import { Bell, PanelLeft } from "@lucide/svelte";
  import { flip } from "svelte/animate";
  import { SvelteSet } from "svelte/reactivity";
  import { fade } from "svelte/transition";

  import { menu } from "../lib/menu.svelte";
  import { todoMenu } from "../lib/menus";
  import { store } from "../lib/store.svelte";
  import { formatDue, localMinute } from "../lib/tokens";
  import type { TodoRow } from "../lib/types";
  import { ui } from "../lib/ui.svelte";

  let status = $state<"open" | "done" | "all">("open");
  let priority = $state("");
  let notebook = $state("");
  let tag = $state("");
  let due = $state("");
  /** Tout juste cochés : ils restent un instant à l'écran, le temps de se raviser. */
  const leaving = new SvelteSet<string>();

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const keyOf = (todo: TodoRow) => `${todo.note_id}:${todo.line}`;
  const day = (offset: number) => {
    const now = new Date();
    return localMinute(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)).slice(0, 10);
  };

  const noteTags = $derived(new Map((store.notes ?? []).map((note) => [note.id, note.tags])));
  const tags = $derived(
    [...new Set((store.todos ?? []).flatMap((todo) => [...todo.tags, ...(noteTags.get(todo.note_id) ?? [])]))].sort(),
  );

  const found = $derived(
    (store.todos ?? []).filter((todo) => {
      if (status !== "all" && todo.done !== (status === "done") && !leaving.has(keyOf(todo))) return false;
      if (priority && todo.priority !== Number(priority)) return false;
      if (notebook && todo.notebook !== notebook) return false;
      if (tag && !todo.tags.includes(tag) && !noteTags.get(todo.note_id)?.includes(tag)) return false;
      return !due || (todo.due !== null && todo.due.slice(0, 10) <= day(Number(due)));
    }),
  );

  const groups = $derived.by(() => {
    const [today, week] = [day(0), day(7)];
    const names = ["En retard", "Aujourd'hui", "Dans les 7 jours", "Plus tard", "Sans échéance", "Terminés"];
    const place = (todo: TodoRow) => {
      const date = todo.due?.slice(0, 10);
      if (todo.done && !leaving.has(keyOf(todo))) return 5;
      if (!date) return 4;
      return date < today ? 0 : date === today ? 1 : date <= week ? 2 : 3;
    };
    const sorted = names.map((name) => ({ name, todos: [] as TodoRow[] }));
    for (const todo of found) sorted[place(todo)]!.todos.push(todo);
    return sorted.filter((group) => group.todos.length);
  });

  const filtered = $derived(Boolean(priority || notebook || tag || due));

  function toggle(todo: TodoRow) {
    const key = keyOf(todo);
    if (!todo.done) {
      leaving.add(key);
      setTimeout(() => leaving.delete(key), 1400);
    } else leaving.delete(key);
    void store.toggleTodo(todo);
  }

  function clear() {
    priority = notebook = tag = due = "";
  }
</script>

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
    <h1>Todos</h1>
    <div class="filters">
      <select class="field" aria-label="Statut" bind:value={status}>
        <option value="open">À faire</option>
        <option value="done">Terminés</option>
        <option value="all">Tous</option>
      </select>
      <select class="field" aria-label="Échéance" bind:value={due}>
        <option value="">Toute échéance</option>
        <option value="-1">En retard</option>
        <option value="0">D'ici ce soir</option>
        <option value="7">D'ici 7 jours</option>
        <option value="30">D'ici 30 jours</option>
      </select>
      <select class="field" aria-label="Priorité" bind:value={priority}>
        <option value="">Toute priorité</option>
        <option value="1">Haute</option>
        <option value="2">Moyenne</option>
        <option value="3">Basse</option>
      </select>
      <select class="field" aria-label="Carnet" bind:value={notebook}>
        <option value="">Tous les carnets</option>
        {#each store.notebooks as { slug, title } (slug)}<option value={slug}>{title}</option>{/each}
      </select>
      <select class="field" aria-label="Tag" bind:value={tag}>
        <option value="">Tous les tags</option>
        {#each tags as name (name)}<option value={name}>#{name}</option>{/each}
      </select>
      {#if filtered}<button class="button" onclick={clear}>Effacer les filtres</button>{/if}
    </div>
  </header>

  <div class="scroll">
    {#if store.todos === null}
      <div class="column" aria-busy="true" aria-label="Chargement des todos">
        {#each [44, 61, 38, 55, 49, 33] as width, index (index)}
          <div class="todo waiting">
            <div class="skeleton box"></div>
            <div class="skeleton" style:width="{width}%"></div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="column">
        {#each groups as group (group.name)}
          <section aria-label={group.name}>
            <h2 class={{ late: group.name === "En retard" }}>{group.name} <small>{group.todos.length}</small></h2>
            <ul>
              {#each group.todos as todo (keyOf(todo))}
                <li
                  class={["todo", { done: todo.done }]}
                  animate:flip={{ duration: still ? 0 : 180 }}
                  out:fade={{ duration: still ? 0 : 120 }}
                  oncontextmenu={(event) => menu.show(event, "Todo", () => todoMenu(todo))}
                >
                  <input
                    type="checkbox"
                    checked={todo.done}
                    aria-label="Terminé : {todo.text}"
                    onchange={() => toggle(todo)}
                  />
                  <button
                    title="Ouvrir dans la note"
                    onpointerenter={() => store.prefetch(todo.note_id)}
                    onclick={() => store.select(todo.note_id, todo.line)}
                  >
                    <span class="text">{todo.text || "Todo sans texte"}</span>
                    {#each todo.tags as name (name)}<span class="tag">#{name}</span>{/each}
                    <span class="note">{todo.note_title}</span>
                  </button>
                  {#if todo.priority}<span class="priority" title="Priorité {todo.priority}">P{todo.priority}</span>{/if}
                  {#if todo.remind_at && !todo.done}
                    <span class="bell" title="Rappel : {formatDue(todo.remind_at)}"><Bell size={14} /></span>
                  {/if}
                  {#if todo.due}
                    <time datetime={todo.due} class={{ late: group.name === "En retard" }}>{formatDue(todo.due)}</time>
                  {/if}
                </li>
              {/each}
            </ul>
          </section>
        {:else}
          <div class="empty">
            {#if filtered || status !== "open"}
              <p>Aucun todo ne correspond à ces filtres.</p>
              {#if filtered}<button class="button" onclick={clear}>Effacer les filtres</button>{/if}
            {:else}
              <p>Rien à faire pour l'instant.</p>
              <p>Dans une note, le bouton Todo transforme la ligne en case à cocher. Elle apparaîtra ici.</p>
            {/if}
          </div>
        {/each}
      </div>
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
    margin-right: auto;
    font-size: 0.9375rem;
    font-weight: 650;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .scroll {
    flex: 1;
    overflow-y: auto;
  }

  .column {
    max-width: 58rem;
    padding: 0.5rem 1.25rem 3rem;
  }

  h2 {
    margin: 1.25rem 0 0.25rem;
    font-size: 0.8125rem;
    font-weight: 600;

    & small {
      font-size: inherit;
      font-weight: 400;
      color: var(--muted);
    }
  }

  ul {
    list-style: none;
    margin-inline: -0.5rem;
  }

  .todo {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-height: 2.25rem;
    padding: 0 0.5rem;
    border-radius: 7px;

    &:hover {
      background: var(--hover);
    }
    & input {
      flex: none;
      width: 1.05rem;
      height: 1.05rem;
      margin: 0;
    }
    & button {
      flex: 1;
      display: flex;
      align-items: baseline;
      gap: 0.6rem;
      min-width: 0;
      padding: 0.45rem 0;
      border: 0;
      background: none;
      text-align: left;
    }
  }

  .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 150ms;
  }

  .done .text {
    color: var(--muted);
    text-decoration: line-through;
  }

  .tag {
    flex: none;
    color: var(--accent);
    font-size: 0.8125rem;
  }

  .note {
    flex: 0 100 auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--muted);
    font-size: 0.8125rem;
  }

  time,
  .priority {
    flex: none;
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }

  time {
    color: var(--muted);
  }

  .priority {
    color: var(--warm);
    font-weight: 600;
  }

  .bell {
    display: grid;
    color: var(--muted);
  }

  .late {
    color: var(--danger);
  }

  .waiting {
    &:hover {
      background: none;
    }
    & .skeleton {
      height: 0.8rem;
    }
    & .box {
      width: 1.05rem;
      height: 1.05rem;
    }
  }

  .empty {
    display: grid;
    justify-items: start;
    gap: 0.5rem;
    max-width: 30rem;
    padding: 1.5rem 0;
    color: var(--muted);
  }
</style>
