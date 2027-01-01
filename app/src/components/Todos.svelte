<script module lang="ts">
  const TABS = [
    ["open", t("À faire", "To do")],
    ["done", t("Terminés", "Done")],
  ] as const;
  const DUES = [
    ["-1", t("En retard", "Overdue")],
    ["0", t("D'ici ce soir", "By tonight")],
    ["7", t("D'ici 7 jours", "Within 7 days")],
    ["30", t("D'ici 30 jours", "Within 30 days")],
  ] as const;
  const PRIORITIES = [
    ["1", t("Haute", "High")],
    ["2", t("Moyenne", "Medium")],
    ["3", t("Basse", "Low")],
  ] as const;
</script>

<script lang="ts">
  import { Bell, Calendar, ChevronRight, ListFilter, PanelLeft, Plus, Repeat, X } from "@lucide/svelte";
  import { onDestroy } from "svelte";
  import { flip } from "svelte/animate";
  import { SvelteSet } from "svelte/reactivity";
  import { fade } from "svelte/transition";

  import { PRIORITY_COLORS } from "../lib/colors.svelte";
  import { keymap } from "../lib/keymap.svelte";
  import { menu } from "../lib/menu.svelte";
  import { todoMenu } from "../lib/menus";
  import { nameOf } from "../lib/names";
  import { readSpoken, withoutSpoken } from "../lib/spoken";
  import { store } from "../lib/store.svelte";
  import { byDone, byDue, dayFrom, doneToday, type Group, LATE } from "../lib/todos";
  import { formatDue, tokenLabel } from "../lib/tokens";
  import type { TodoRow } from "../lib/types";
  import { ui } from "../lib/ui.svelte";
  import Tag from "./Tag.svelte";
  import { t } from "../lib/lang";

  let status = $state<"open" | "done">("open");
  let priority = $state("");
  let notebook = $state("");
  let tag = $state("");
  let due = $state("");
  let filtering = $state(false);
  let picker = $state<HTMLElement>();
  let opener = $state<HTMLElement>();
  /** Tout juste cochés : ils restent un instant à l'écran, le temps de se raviser. */
  const leaving = new SvelteSet<string>();

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const keyOf = (todo: TodoRow) => `${todo.note_id}:${todo.line}`;

  /** Le nom des notes, pour celles qui n'ont pas de titre. */
  const names = $derived(new Map((store.notes ?? []).map((note) => [note.id, nameOf(note)])));
  const noteName = (todo: TodoRow) => names.get(todo.note_id) ?? todo.note_title;

  const noteTags = $derived(new Map((store.notes ?? []).map((note) => [note.id, note.tags])));
  const tags = $derived(
    [...new Set((store.todos ?? []).flatMap((todo) => [...todo.tags, ...(noteTags.get(todo.note_id) ?? [])]))].sort(),
  );

  const found = $derived(
    (store.todos ?? []).filter((todo) => {
      if (priority && todo.priority !== Number(priority)) return false;
      if (notebook && todo.notebook !== notebook) return false;
      if (tag && !todo.tags.includes(tag) && !noteTags.get(todo.note_id)?.includes(tag)) return false;
      // L'échéance d'un todo terminé n'intéresse plus : ce filtre n'y est pas proposé.
      return !due || status === "done" || (todo.due !== null && todo.due.slice(0, 10) <= dayFrom(Number(due)));
    }),
  );

  const groups = $derived(
    status === "open"
      ? byDue(found.filter((todo) => !todo.done || leaving.has(keyOf(todo))))
      : byDone(found.filter((todo) => !leaving.has(keyOf(todo)))),
  );

  /** Sous les todos à faire : ce qu'on vient de finir reste sous les yeux. */
  const finished = $derived(status === "open" ? doneToday(found.filter((todo) => !leaving.has(keyOf(todo)))) : []);

  /** Les filtres en cours, montrés à côté du bouton : une liste courte ne doit pas surprendre. */
  const active = $derived(
    [
      {
        on: due && status === "open",
        label: DUES.find(([value]) => value === due)?.[1],
        clear: () => (due = ""),
      },
      {
        on: priority,
        label: t(`Priorité ${PRIORITIES.find(([value]) => value === priority)?.[1].toLowerCase()}`, `${PRIORITIES.find(([value]) => value === priority)?.[1]} priority`),
        clear: () => (priority = ""),
      },
      {
        on: notebook,
        label: store.notebooks.find(({ slug }) => slug === notebook)?.title ?? notebook,
        clear: () => (notebook = ""),
      },
      { on: tag, label: `#${tag}`, clear: () => (tag = "") },
    ].filter(({ on }) => on),
  );

  function switchTab(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    status = status === "open" ? "done" : "open";
    document.querySelector<HTMLElement>(`#tab-${status}`)?.focus();
  }

  /** Sous un titre qui dit déjà le jour, l'heure suffit. */
  const doneLabel = (at: string) => (at.slice(0, 10) >= dayFrom(-1) && at.slice(11)) || formatDue(at);

  function toggle(todo: TodoRow) {
    const key = keyOf(todo);
    if (!todo.done) {
      leaving.add(key);
      setTimeout(() => leaving.delete(key), 1400);
    } else leaving.delete(key);
    void store.toggleTodo(todo);
  }

  function postpone(offset: number, label: string) {
    const late = groups.find(({ name }) => name === LATE)!.todos.filter((todo) => !todo.done);
    void store.postponeTodos(late, dayFrom(offset), label);
  }

  /** Commencé puis laissé là : on le retrouve en revenant, dans le profil où on l'écrivait. */
  const { slug: owner } = store.profile;
  const kept = ui.drafts.get(owner);
  let draft = $state(kept?.draft ?? "");
  /** L'échéance lue dans le texte et dont on n'a pas voulu : elle reste du texte. */
  let refused = $state(kept?.refused ?? "");
  let line = $state<HTMLInputElement>();
  const spoken = $derived(readSpoken(draft, refused));

  onDestroy(() => {
    if (draft.trim()) ui.drafts.set(owner, { draft, refused });
    else ui.drafts.delete(owner);
  });

  function refuse() {
    if (spoken) refused = draft.slice(spoken.from, spoken.to);
    line?.focus();
  }

  function onType(event: KeyboardEvent) {
    // Effacer juste après l'échéance retire la pastille, pas encore le texte.
    if (event.key !== "Backspace" || event.ctrlKey || !spoken || !line) return;
    if (line.selectionStart !== spoken.to || line.selectionEnd !== spoken.to) return;
    event.preventDefault();
    refuse();
  }

  async function add(event: Event) {
    event.preventDefault();
    const typed = draft.trim();
    if (!typed) return;
    const text = spoken ? `${withoutSpoken(draft, spoken)} due:${spoken.due}` : typed;
    // La ligne se vide tout de suite, pour enchaîner.
    draft = refused = "";
    status = "open";
    if (!(await store.addTodo(text))) draft ||= typed;
  }

  function clear() {
    priority = notebook = tag = due = "";
  }
</script>

<svelte:window
  onpointerdown={(event) => {
    if (filtering && !picker?.contains(event.target as Node)) filtering = false;
  }}
/>

{#snippet rows(group: Group)}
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
          aria-label={t(`Terminé : ${todo.text}`, `Done: ${todo.text}`)}
          onchange={() => toggle(todo)}
        />
        <button
          title={t("Ouvrir dans la note", "Open in the note")}
          onpointerenter={() => store.prefetch(todo.note_id)}
          onclick={() => store.select(todo.note_id, todo.line)}
        >
          <span class="text">{todo.text || t("Todo sans texte", "Todo with no text")}</span>
          {#each todo.tags as name (name)}<Tag {name} />{/each}
          <span class="note">{noteName(todo)}</span>
        </button>
        {#if todo.priority}<span class="priority" data-profile={PRIORITY_COLORS[todo.priority]} title={t(`Priorité ${todo.priority}`, `Priority ${todo.priority}`)}>P{todo.priority}</span>{/if}
        {#if todo.every}
          <span class="bell tint" data-profile="violet" title={t(`Se répète ${tokenLabel({ kind: 'every', value: todo.every })}`, `Repeats ${tokenLabel({ kind: 'every', value: todo.every })}`)}><Repeat size={14} /></span>
        {/if}
        {#if todo.remind_at && !todo.done}
          <span class="bell tint" data-profile="violet" title={t(`Rappel : ${formatDue(todo.remind_at)}`, `Reminder: ${formatDue(todo.remind_at)}`)}><Bell size={14} /></span>
        {/if}
        {#if todo.done && todo.done_at}
          <time datetime={todo.done_at} title={t(`Terminé ${formatDue(todo.done_at)}`, `Done ${formatDue(todo.done_at)}`)}>{doneLabel(todo.done_at)}</time>
        {:else if todo.due}
          <time datetime={todo.due} class={{ late: group.name === LATE }}>{formatDue(todo.due)}</time>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<main>
  <header>
    <button
      class="button icon"
      title={keymap.tip(t("Carnets", "Notebooks"), "sidebar")}
      aria-label={t("Afficher ou masquer les carnets", "Show or hide the notebooks")}
      onclick={() => (ui.sidebar = !ui.sidebar)}
    >
      <PanelLeft size={16} />
    </button>
    <h1>Todos</h1>
    <div class="tabs" role="tablist" aria-label={t("Todos à montrer", "Todos to show")}>
      {#each TABS as [value, label] (value)}
        <button
          type="button"
          role="tab"
          id="tab-{value}"
          aria-selected={status === value}
          tabindex={status === value ? 0 : -1}
          onclick={() => (status = value)}
          onkeydown={switchTab}>{label}</button
        >
      {/each}
    </div>
    <div class="filters">
      {#each active as { label, clear } (label)}
        <button class="button active" aria-label={t(`Retirer le filtre ${label}`, `Remove the filter ${label}`)} title={t("Retirer ce filtre", "Remove this filter")} onclick={clear}>
          {label}<X size={13} />
        </button>
      {/each}
      <div class="picker" bind:this={picker}>
        <button
          class="button"
          bind:this={opener}
          aria-expanded={filtering}
          aria-controls="todo-filters"
          onclick={() => (filtering = !filtering)}
        >
          <ListFilter size={15} />{t("Filtrer", "Filter")}
        </button>
        {#if filtering}
          <!-- Échap se traite ici : le panneau entier est la fenêtre. -->
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <div
            id="todo-filters"
            class="popup"
            role="group"
            aria-label={t("Filtres", "Filters")}
            onkeydown={(event) => {
              if (event.key !== "Escape") return;
              event.stopPropagation();
              filtering = false;
              opener?.focus();
            }}
            tabindex="-1"
            {@attach (panel) => panel.querySelector("select")?.focus()}
          >
            {#if status === "open"}
              <label for="filter-due">{t("Échéance", "Due date")}</label>
              <select id="filter-due" class="field" bind:value={due}>
                <option value="">{t("toutes", "all")}</option>
                {#each DUES as [value, label] (value)}<option {value}>{label.toLowerCase()}</option>{/each}
              </select>
            {/if}
            <label for="filter-priority">{t("Priorité", "Priority")}</label>
            <select id="filter-priority" class="field" bind:value={priority}>
              <option value="">{t("toutes", "all")}</option>
              {#each PRIORITIES as [value, label] (value)}<option {value}>{label.toLowerCase()}</option>{/each}
            </select>
            <label for="filter-notebook">{t("Carnet", "Notebook")}</label>
            <select id="filter-notebook" class="field" bind:value={notebook}>
              <option value="">{t("tous", "all")}</option>
              {#each store.notebooks as { slug, title } (slug)}<option value={slug}>{title}</option>{/each}
            </select>
            <label for="filter-tag">Tag</label>
            <select id="filter-tag" class="field" bind:value={tag}>
              <option value="">{t("tous", "all")}</option>
              {#each tags as name (name)}<option value={name}>#{name}</option>{/each}
            </select>
          </div>
        {/if}
      </div>
    </div>
  </header>

  <div class="scroll" role="tabpanel" aria-labelledby="tab-{status}">
    <form class="add" onsubmit={add}>
      <Plus size={16} />
      <input
        placeholder={t("Ajouter un todo, ex. : Appeler Paul demain 9h", "Add a todo, e.g. Call Paul tomorrow 9am")}
        aria-label={t("Ajouter un todo à la note « À trier »", "Add a todo to the inbox note")}
        title={t("Entrée pour l'ajouter à la note « À trier »", "Enter to add it to the inbox note")}
        autocomplete="off"
        aria-describedby="spoken"
        bind:this={line}
        bind:value={draft}
        onkeydown={onType}
        oninput={() => {
          if (!draft.trim()) refused = "";
        }}
      />
      <span id="spoken" role="status">
        {#if spoken}
          <button
            type="button"
            class="spoken"
            aria-label={t(`Échéance : ${formatDue(spoken.due)}. Ne pas en faire une échéance`, `Due: ${formatDue(spoken.due)}. Don't make it a due date`)}
            title={t("Échéance comprise. Retour arrière ou un clic pour la laisser en texte", "Due date understood. Backspace or a click to keep it as text")}
            onclick={refuse}
          >
            <Calendar size={13} />{formatDue(spoken.due)}<X size={13} />
          </button>
        {/if}
      </span>
      {#if draft.trim()}<button class="button primary">{t("Ajouter", "Add")}</button>{/if}
    </form>
    {#if store.todos === null}
      <div class="column" aria-busy="true" aria-label={t("Chargement des todos", "Loading todos")}>
        {#each [44, 61, 38, 55, 49, 33] as width, index (index)}
          <div class="todo waiting">
            <div class="skeleton box"></div>
            <div class="skeleton" style:width="{width}%"></div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="column">
        {#if status === "done" && groups.length}
          {const total = $derived(groups.reduce((sum, { todos }) => sum + todos.length, 0))}
          <p class="total">{total} {total > 1 ? t("todos terminés", "todos done") : t("todo terminé", "todo done")}</p>
        {/if}
        {#each groups as group (group.name)}
          <section aria-label={group.name}>
            <div class="title">
              <h2 class={{ late: group.name === LATE }}>{group.name} <small>{group.todos.length}</small></h2>
              {#if group.name === LATE}
                <div role="group" aria-label={t("Tout reporter", "Move all")}>
                  <span>{t("Tout reporter à", "Move all to")}</span>
                  <button class="button" onclick={() => postpone(0, t("aujourd'hui", "today"))}>{t("aujourd'hui", "today")}</button>
                  <button class="button" onclick={() => postpone(1, t("demain", "tomorrow"))}>{t("demain", "tomorrow")}</button>
                </div>
              {/if}
            </div>
            {@render rows(group)}
          </section>
        {:else}
          <div class="empty">
            {#if active.length}
              <p>{t("Aucun todo ne correspond à ces filtres.", "No todo matches these filters.")}</p>
              <button class="button" onclick={clear}>{t("Effacer les filtres", "Clear the filters")}</button>
            {:else if status === "done"}
              <p>{t("Rien de terminé pour l'instant. Coche un todo : tu retrouveras ici ce que tu as fait, jour par jour.", "Nothing done yet. Check a todo: you'll find here what you did, day by day.")}</p>
            {:else}
              <p>{t("Rien à faire pour l'instant.", "Nothing to do for now.")}</p>
              <p>{t("Écris un todo ci-dessus. Ou, dans une note, clique sur « Todo » : la ligne viendra aussi ici, sans la recopier.", "Write a todo above. Or click “Todo” in a note: the line will show up here too, no copying needed.")}</p>
            {/if}
          </div>
        {/each}
        {#if finished.length}
          <section class="finished" aria-labelledby="done-today">
            <div class="bar">
              <h2 id="done-today">
                <button aria-expanded={ui.doneToday} onclick={() => ui.toggleDoneToday()}>
                  <ChevronRight size={14} />{t("Terminés aujourd'hui", "Done today")} <small>{finished.length}</small>
                </button>
              </h2>
              <button class="button" onclick={() => (status = "done")}>{t("Voir les précédents", "See earlier ones")}</button>
            </div>
            {#if ui.doneToday}
              {@render rows({ name: t("Terminés aujourd'hui", "Done today"), todos: finished })}
            {/if}
          </section>
        {/if}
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
    font-size: 0.9375rem;
    font-weight: 650;
  }

  .tabs {
    display: flex;
    margin: 0 auto -0.6rem 0.5rem;
    align-self: stretch;

    & button {
      position: relative;
      padding: 0 0.7rem 0.6rem;
      border: 0;
      background: none;
      color: var(--muted);

      &:hover {
        color: var(--text);
      }
      &[aria-selected="true"] {
        color: var(--text);

        &::after {
          content: "";
          position: absolute;
          inset: auto 0.7rem -1px;
          border-bottom: 2px solid var(--accent);
        }
      }
      &:focus-visible {
        outline-offset: -3px;
      }
    }
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.35rem;
  }

  .active {
    max-width: 14rem;
    padding-right: 0.45rem;
    background: var(--selected);
    font-size: 0.8125rem;
  }

  .picker {
    position: relative;

    & .popup {
      position: absolute;
      z-index: 20;
      top: calc(100% + 0.35rem);
      right: 0;
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: 0.4rem 0.75rem;
      width: 17rem;
      padding: 0.7rem 0.8rem;
      outline: 0;
    }
    & .field {
      min-width: 0;
      width: 100%;
      background: var(--raised);
    }
  }

  .scroll {
    flex: 1;
    overflow-y: auto;
  }

  .add {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    max-width: 55.5rem;
    height: 2.5rem;
    margin: 0.75rem 1.25rem 0;
    padding: 0 0.3rem 0 0.75rem;
    border: 1px solid var(--control);
    border-radius: 8px;

    &:focus-within {
      border-color: var(--accent);
    }
    & > :global(svg) {
      flex: none;
      color: var(--muted);
    }
    & input {
      flex: 1;
      min-width: 0;
      height: 100%;
      border: 0;
      outline: 0;
      background: none;
      -webkit-user-select: text;
      user-select: text;
    }
  }

  .spoken {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    height: 1.625rem;
    padding: 0 0.45rem;
    border: 0;
    border-radius: 6px;
    background: var(--selected);
    color: var(--text);
    font-size: 0.8125rem;
    font-weight: 600;
    white-space: nowrap;

    &:hover {
      background: color-mix(in oklab, var(--selected) 80%, var(--accent));
    }
    & :global(svg) {
      flex: none;
    }
  }

  .column {
    max-width: 58rem;
    padding: 0.5rem 1.25rem 3rem;
  }

  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    min-height: 1.875rem;
    margin: 0.75rem 0 0;

    & [role="group"] {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      color: var(--muted);
      font-size: 0.8125rem;
    }
    & .button {
      height: 1.625rem;
      color: var(--text);
      background: var(--hover);

      &:hover {
        background: var(--selected);
      }
    }
  }

  h2 {
    font-size: 0.8125rem;
    font-weight: 600;

    & small {
      font-size: inherit;
      font-weight: 400;
      color: var(--muted);
    }
  }

  .total {
    margin-top: 0.75rem;
    color: var(--muted);
    font-size: 0.8125rem;
  }

  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 1.75rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);

    & h2 {
      margin: 0;
    }
    & h2 button {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      height: 1.875rem;
      margin-left: -0.3rem;
      padding: 0 0.5rem 0 0.3rem;
      border: 0;
      border-radius: 6px;
      background: none;
      font: inherit;

      &:hover {
        background: var(--hover);
      }
      & :global(svg) {
        color: var(--muted);
        transition: rotate 150ms var(--ease);
      }
      &[aria-expanded="true"] :global(svg) {
        rotate: 90deg;
      }
    }
    & > .button {
      color: var(--muted);
      font-size: 0.8125rem;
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
    padding-inline: 0.35rem;
    border-radius: 5px;
    background: var(--wash);
    color: var(--ink);
    font-weight: 600;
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
