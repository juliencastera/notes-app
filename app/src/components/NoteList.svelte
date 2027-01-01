<script lang="ts">
  import { ListChecks, ListTodo, NotebookPen, PanelLeft, Pin, Search, Share2, SquarePen, Trash2, TriangleAlert, X } from "@lucide/svelte";

  import { shortDate } from "../lib/dates";
  import { dropOn, movedBy } from "../lib/drop";
  import { keymap } from "../lib/keymap.svelte";
  import { listing, ROW, windowOf } from "../lib/listing";
  import { menu } from "../lib/menu.svelte";
  import { listMenu, noteMenu, notesMenu } from "../lib/menus";
  import { nameOf, restOf } from "../lib/names";
  import { matcher, pieces } from "../lib/passages";
  import { shares } from "../lib/shares.svelte";
  import { store } from "../lib/store.svelte";
  import { leftOf } from "../lib/todos";
  import { ui } from "../lib/ui.svelte";
  import Hint from "./Hint.svelte";
  import NotebookMark from "./NotebookMark.svelte";
  import Splitter from "./Splitter.svelte";
  import Tag from "./Tag.svelte";
  import { t } from "../lib/lang";

  let list = $state<HTMLElement>();
  let top = $state(0);
  let height = $state(800);

  const rows = $derived(store.visible);
  const chosen = $derived(new Set(store.chosen.map(({ id }) => id)));
  const held = $derived(new Set(ui.carry?.ids));
  const whole = $derived(listing(rows ?? [], !store.query));
  const shown = $derived(windowOf(whole, top, height));
  const names = $derived(new Map(store.notebooks.map((notebook) => [notebook.slug, notebook])));
  const title = $derived(
    store.scope.kind === "all"
      ? t("Toutes les notes", "All notes")
      : store.scope.kind === "conflicts"
        ? t("Conflits", "Conflicts")
        : store.scope.kind === "shared"
        ? t("Partagées", "Shared")
        : store.scope.kind === "tag"
        ? `#${store.scope.value}`
        : store.scope.kind === "notebook"
        ? (names.get(store.scope.value)?.title ?? store.scope.value)
        : "",
  );

  $effect(() => {
    void store.scope;
    void store.query;
    list?.scrollTo(0, 0);
  });

  const match = $derived(matcher({ query: store.query, words: true }));

  /** Depuis une recherche, la note s'ouvre au passage trouvé. */
  function open(id: string) {
    ui.find = store.query.trim() ? { note: id, query: store.query, words: true } : null;
    store.unpick();
    store.select(id);
  }

  function onclick(event: MouseEvent, id: string) {
    if (dragged) return;
    if (event.shiftKey) store.pickTo(id);
    else if (event.ctrlKey || event.metaKey) store.pick(id);
    else open(id);
  }

  /** Appui sur une note : un clic, tant que la souris n'a pas bougé. */
  let press: { id: string; pointer: number; x: number; y: number } | null = null;
  /** Le relâchement est suivi d'un clic, qui n'en est pas un. */
  let dragged = false;

  function grab(event: PointerEvent) {
    dragged = false;
    const row = (event.target as Element).closest<HTMLElement>("[id^=note-]");
    if (!row || (event.target as Element).closest(".pin") || event.button !== 0 || event.pointerType === "touch") return;
    press = { id: row.id.slice("note-".length), pointer: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function follow({ pointerId, clientX: x, clientY: y }: PointerEvent) {
    if (!press || pointerId !== press.pointer) return;
    if (!ui.carry) {
      if (Math.hypot(x - press.x, y - press.y) < 6) return;
      list!.setPointerCapture(pointerId);
      dragged = true;
    }
    const { id } = press;
    // Prise hors du lot, une note part seule.
    const ids = ui.carry?.ids ?? (chosen.has(id) ? [...chosen] : [id]);
    const notes = store.rows?.filter((row) => ids.includes(row.id)) ?? [];
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop;
    const held = notes.find((row) => row.id === id);
    ui.carry = {
      ids,
      x,
      y,
      label: ui.carry?.label ?? (held ? nameOf(held) : ""),
      over: target && movedBy(target, notes).length ? target : null,
    };
  }

  function release() {
    const { carry } = ui;
    cancel();
    if (carry?.over) dropOn(carry.over, carry.ids);
  }

  function cancel() {
    press = ui.carry = null;
  }

  function clear() {
    store.search("");
    if (ui.find?.words) ui.find = null;
  }

  function onkeydown(event: KeyboardEvent) {
    if (!rows?.length) return;
    const extending = event.shiftKey || chosen.size > 0;
    const from = (extending && store.head) || store.selectedId;
    const index = rows.findIndex((row) => row.id === from);
    const move = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 }[event.key];
    if (move !== undefined) {
      event.preventDefault();
      const next = Math.min(Math.max(move, 0), rows.length - 1);
      if (event.shiftKey) store.pickTo(rows[next]!.id);
      else open(rows[next]!.id);
      if (!list) return;
      const bottom = whole.lines.find((line) => "note" in line && line.index === next)!.top + ROW;
      if (whole.tops[next]! < list.scrollTop) list.scrollTop = whole.tops[next]!;
      if (bottom > list.scrollTop + height) list.scrollTop = bottom - height;
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (ui.find) ui.editor?.focusFound();
      else ui.editor?.focus();
    } else if (keymap.is(event, "list.all")) {
      event.preventDefault();
      store.pickAll();
    } else if (event.key === "Escape" && chosen.size) {
      event.preventDefault();
      store.unpick();
    } else if (keymap.is(event, "list.delete") && chosen.size) {
      event.preventDefault();
      void store.remove(...chosen);
    } else if (keymap.is(event, "list.delete") && index >= 0) {
      // La note ouverte peut venir d'ailleurs : on ne supprime que ce que la liste montre.
      event.preventDefault();
      void store.remove(rows[index]!.id);
    }
  }

  /** Note visée par le clic droit, montrée tant que son menu est ouvert. */
  let aimed = $state<string | null>(null);

  function oncontextmenu(event: MouseEvent) {
    const row = (event.target as Element).closest<HTMLElement>("[id^=note-]");
    // Au clavier, c'est la liste qui a le focus : le menu porte sur la note choisie.
    const current = event.button === 2 ? null : document.querySelector(`#note-${store.head ?? store.selectedId}`);
    const target = row ?? current;
    if (!target) return void menu.show(event, "Notes", listMenu);
    const id = target.id.slice("note-".length);
    const ids = [...chosen];
    if (ids.length > 1 && chosen.has(id)) menu.show(event, t("Notes choisies", "Selected notes"), () => notesMenu(ids), current?.getBoundingClientRect());
    else if (menu.show(event, "Note", () => noteMenu(id), current?.getBoundingClientRect())) aimed = id;
  }

  /** Découpe un passage trouvé autour de ses marques U+0001 … U+0002. */
  function parts(snippet: string) {
    return snippet.split("\u0001").flatMap((piece, index) => {
      if (index === 0) return [{ text: piece, hit: false }];
      const [hit = "", rest = ""] = piece.split("\u0002");
      return [
        { text: hit, hit: true },
        { text: rest, hit: false },
      ];
    });
  }
</script>

{#snippet marked(parts: { text: string; hit: boolean }[])}
  {#each parts as part, i (i)}{#if part.hit}<mark>{part.text}</mark>{:else}{part.text}{/if}{/each}
{/snippet}

<svelte:window
  onkeydowncapture={(event) => {
    if (!ui.carry || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }}
/>

<section aria-label={t("Liste des notes", "List of notes")}>
  <header>
    {#if chosen.size}
      <h1 class="count" role="status">{chosen.size === 1 ? t("1 choisie", "1 selected") : t(`${chosen.size} choisies`, `${chosen.size} selected`)}</h1>
      <button class="button icon" title={t("Ranger dans un carnet", "Move to a notebook")} aria-label={t("Ranger les notes choisies", "Move the selected notes")} onclick={() => (ui.palette = "file")}>
        <NotebookPen size={16} />
      </button>
      <button class="button icon" title={keymap.tip(t("Supprimer", "Delete"), "list.delete")} aria-label={t("Supprimer les notes choisies", "Delete the selected notes")} onclick={() => store.remove(...chosen)}>
        <Trash2 size={16} />
      </button>
      <button class="button icon" title={keymap.tip(t("Ne plus choisir", "Clear the selection"), "close")} aria-label={t("Ne plus choisir", "Clear the selection")} onclick={() => store.unpick()}>
        <X size={16} />
      </button>
    {:else}
      <button
        class="button icon"
        title={keymap.tip(t("Carnets", "Notebooks"), "sidebar")}
        aria-label={t("Afficher ou masquer les carnets", "Show or hide the notebooks")}
        onclick={() => (ui.sidebar = !ui.sidebar)}
      >
        <PanelLeft size={16} />
      </button>
      <h1>{store.query ? t("Recherche", "Search") : title}</h1>
      <button class="button icon" title={keymap.tip(t("Nouvelle note", "New note"), "note.new")} aria-label={t("Nouvelle note", "New note")} onclick={() => store.create()}>
        <SquarePen size={16} />
      </button>
    {/if}
  </header>

  <div class="search">
    <Search size={15} />
    <input
      id="search"
      class="field"
      type="text"
      placeholder={t("Rechercher", "Search")}
      aria-label={t("Rechercher dans les notes", "Search in notes")}
      value={store.query}
      oninput={(event) => store.search(event.currentTarget.value)}
      onkeydown={(event) => {
        if (event.key === "Escape") clear();
        if (event.key === "ArrowDown" || event.key === "Enter") {
          event.preventDefault();
          const target = store.visible?.[0];
          if (target) open(target.id);
          list?.focus();
        }
      }}
    />
    {#if store.query}
      <button class="button icon" title={keymap.tip(t("Effacer la recherche", "Clear the search"), "close")} aria-label={t("Effacer la recherche", "Clear the search")} onclick={clear}><X size={14} /></button>
    {:else}
      <span class="hint"><Hint id="search.all" /></span>
    {/if}
  </div>

  {#if store.problems.length}
    <details class="problems">
      <summary><TriangleAlert size={14} />
        {store.problems.length === 1 ? t("Un fichier illisible", "One unreadable file") : t(`${store.problems.length} fichiers illisibles`, `${store.problems.length} unreadable files`)}</summary>
      {#each store.problems as problem (problem)}<p>{problem}</p>{/each}
    </details>
  {/if}

  {#if rows === null}
    <div class="rows" aria-busy="true" aria-label={t("Chargement des notes", "Loading notes")}>
      {#each [62, 48, 70, 55, 66, 40, 58] as width, index (index)}
        <div class="row waiting">
          <div class="skeleton" style:width="{width}%"></div>
          <div class="skeleton thin" style:width="92%"></div>
          <div class="skeleton thin" style:width="{width / 2}%"></div>
        </div>
      {/each}
    </div>
  {:else if rows.length === 0}
    <div class="empty">
      {#if store.query}
        <p>{t(`Aucune note ne contient « ${store.query} ».`, `No note contains “${store.query}”.`)}</p>
      {:else if store.scope.kind === "conflicts"}
        <p>{t("Tous les conflits sont réglés.", "All conflicts are resolved.")}</p>
        <button class="button" onclick={() => store.show({ kind: "all" })}>{t("Voir toutes les notes", "See all notes")}</button>
      {:else if store.scope.kind === "shared"}
        <p>{t("Aucune note partagée. Pour en envoyer une par un lien, ouvre-la et clique sur « Partager ».", "No shared notes. To send one with a link, open it and click “Share”.")}</p>
        <button class="button" onclick={() => store.show({ kind: "all" })}>{t("Voir toutes les notes", "See all notes")}</button>
      {:else}
        <p>{t("Pas encore de note ici.", "No notes here yet.")}</p>
        <button class="button primary" onclick={() => store.create()}>{t("Écrire une note", "Write a note")}<Hint id="note.new" /></button>
        {#if store.notes?.length === 0}
          <button class="button" onclick={() => (ui.joplin = true)}>{t("Importer depuis Joplin", "Import from Joplin")}</button>
        {/if}
      {/if}
    </div>
  {:else}
    <div
      class="rows"
      role="listbox"
      aria-label="Notes"
      aria-multiselectable="true"
      tabindex="0"
      aria-activedescendant={store.selectedId ? `note-${store.head ?? store.selectedId}` : undefined}
      bind:this={list}
      bind:clientHeight={height}
      onscroll={() => (top = list?.scrollTop ?? 0)}
      onpointerdown={grab}
      onpointermove={follow}
      onpointerup={release}
      onpointercancel={cancel}
      onlostpointercapture={cancel}
      {onkeydown}
      {oncontextmenu}
    >
      <div style:height="{whole.height}px" style:padding-top="{shown[0]?.top ?? 0}px">
        {#each shown as line ("note" in line ? line.note.id : `${line.head} ${line.top}`)}
          {#if "note" in line}
            {const note = $derived(line.note)}
            {const snippet = $derived(store.hits?.get(note.id))}
            <!-- Le clavier passe par la liste, qui garde le focus. -->
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <div
              id="note-{note.id}"
              class={["row", { aimed: menu.current && aimed === note.id, held: held.has(note.id), pinned: note.pinned }]}
              role="option"
              tabindex="-1"
              aria-selected={chosen.size ? chosen.has(note.id) : note.id === store.selectedId}
              aria-setsize={rows.length}
              aria-posinset={line.index + 1}
              onpointerenter={() => store.prefetch(note.id)}
              onclick={(event) => onclick(event, note.id)}
            >
              <strong>{@render marked(pieces(nameOf(note), match))}</strong>
              <!-- Au clavier : menu de la note, ou la palette. -->
              <button
                class="button icon pin"
                tabindex="-1"
                title={note.pinned ? t("Détacher", "Unpin") : t("Épingler en tête", "Pin to the top")}
                aria-label={note.pinned
                  ? t(`Détacher « ${nameOf(note)} »`, `Unpin “${nameOf(note)}”`)
                  : t(`Épingler en tête « ${nameOf(note)} »`, `Pin “${nameOf(note)}” to the top`)}
                onclick={(event) => {
                  event.stopPropagation();
                  void store.pinNotes([note.id], !note.pinned);
                }}
              >
                <Pin size={14} />
              </button>
              <p>
                <!-- Sans marque : la note répond par son titre, un tag ou l'adresse d'un lien. -->
                {#if snippet?.includes("\u0001")}{@render marked(parts(snippet))}
                {:else}{@render marked(pieces(restOf(note) || (note.excerpt ? "" : t("Note vide", "Empty note")), match))}{/if}
              </p>
              <small>
                <time datetime={note.updated}>{shortDate(note.updated)}</time>
                {#if shares.live(note.id)}
                  <span class="shared" role="img" aria-label={t("Partagée par un lien", "Shared with a link")} title={t("Partagée par un lien", "Shared with a link")}>
                    <i class="tint" data-profile="blue"><Share2 size={13} /></i>
                  </span>
                {/if}
                {const todos = $derived(store.todosIn.get(note.id))}
                {#if todos}
                  {const left = $derived(leftOf(todos))}
                  <span class="todos" title={left ? t(`${left} todo${left > 1 ? "s" : ""} à faire`, `${left} todo${left > 1 ? "s" : ""} left`) : t("Tous les todos sont faits", "All todos are done")}>
                    {#if left}<i class="tint" data-profile="green"><ListTodo size={13} /></i>{left}
                    {:else}<ListChecks size={13} />{/if}
                  </span>
                {/if}
                {#if note.notebook && (store.query || store.scope.kind !== "notebook")}{const notebook = $derived(names.get(note.notebook))}
                  <span class="in"><NotebookMark notebook={notebook ?? {}} /><span>{notebook?.title ?? note.notebook}</span></span>{/if}
                {#if note.conflict_of}<span class="conflict">{t("Copie de conflit", "Conflict copy")}</span>{/if}
                <!-- Le tag affiché est sur toutes les lignes : inutile de le répéter. -->
                {const tags = $derived(note.tags.filter((tag) => store.query || store.scope.kind !== "tag" || tag !== store.scope.value))}
                {#if tags.length}<span class="tags">{#each tags as tag (tag)}<Tag name={tag} />{/each}</span>{/if}
              </small>
            </div>
          {:else}
            <!-- Chaque ligne donne déjà sa date aux lecteurs d'écran. -->
            <p class="span" aria-hidden="true">{line.head}</p>
          {/if}
        {/each}
      </div>
    </div>
  {/if}
  <Splitter pane="list" label={t("Largeur de la liste des notes", "Width of the note list")} />
</section>

<style>
  section {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: var(--panel);
    border-right: 1px solid var(--line);
  }

  header {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.6rem 0.6rem 0.4rem;
  }

  h1 {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.9375rem;
    font-weight: 650;
  }

  .search {
    position: relative;
    display: flex;
    align-items: center;
    padding: 0 0.6rem 0.6rem;

    & > :global(svg) {
      position: absolute;
      left: 1.15rem;
      color: var(--muted);
      pointer-events: none;
    }
    & .hint {
      position: absolute;
      right: 1.2rem;
      pointer-events: none;
    }
    & input {
      width: 100%;
      padding: 0 1.9rem;
    }
    & .button {
      position: absolute;
      right: 0.7rem;
      width: 1.6rem;
      height: 1.6rem;
    }
  }

  .rows {
    flex: 1;
    overflow-y: auto;

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  .row {
    position: relative;
    height: 76px;
    margin: 0 0.4rem;
    padding: 0.5rem 0.6rem;
    border-radius: 8px;

    &:hover {
      background: var(--hover);
    }
    &[aria-selected="true"] {
      background: var(--selected);
    }
    &.aimed {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }

    & strong,
    & p {
      display: block;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    & strong {
      font-weight: 600;
    }
    & p {
      font-size: 0.8125rem;
      color: color-mix(in oklab, var(--text) 82%, var(--muted));
    }
    & small {
      display: flex;
      gap: 0.6rem;
      overflow: hidden;
      white-space: nowrap;
      font-size: 0.75rem;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
  }

  /* Une seule rangée : un tag qui n'y tient pas passe dessous, hors de vue. */
  .tags {
    flex: 1 1 3.5rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.3rem;
    min-width: 3.5rem;
    height: 1.45em;
    overflow: hidden;
  }

  .row[aria-selected="true"] small {
    color: color-mix(in oklab, var(--muted) 60%, var(--text));
  }

  .pin {
    position: absolute;
    top: 0.3rem;
    right: 0.3rem;
    width: 1.6rem;
    height: 1.6rem;
    color: var(--muted);
    opacity: 0;

    .row:hover &,
    .pinned & {
      opacity: 1;
    }
    .pinned & {
      color: var(--accent);

      & :global(svg) {
        fill: currentColor;
      }
    }
  }

  .row:is(:hover, .pinned) strong {
    padding-right: 1.5rem;
  }

  .span {
    height: 28px;
    padding: 0 1rem;
    color: var(--muted);
    font-size: 0.8125rem;
    font-weight: 600;
    line-height: 30px;
  }

  .shared {
    flex: none;
  }

  .todos {
    flex: none;
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .in {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    min-width: 0;

    & > :global(i) {
      scale: 0.85;
    }
    & span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .count {
    padding-left: 0.35rem;
  }

  .held {
    opacity: 0.5;
  }

  .conflict {
    color: var(--warning);
  }

  mark {
    border-radius: 3px;
    color: var(--text);
    font-weight: 600;
    background: var(--mark);
  }

  .waiting {
    display: grid;
    align-content: center;
    gap: 0.45rem;

    &:hover {
      background: none;
    }
    & .skeleton {
      height: 0.8rem;
    }
    & .thin {
      height: 0.6rem;
    }
  }

  .empty {
    display: grid;
    justify-items: start;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    color: var(--muted);
  }

  .problems {
    margin: 0 0.6rem 0.6rem;
    font-size: 0.8125rem;
    color: var(--warning);

    & summary {
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }
    & p {
      padding: 0.3rem 0;
      overflow-wrap: anywhere;
      user-select: text;
    }
  }
</style>
