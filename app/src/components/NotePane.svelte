<script module lang="ts">
  /** Où l'on en était dans chaque note, pour y revenir. */
  interface Place {
    serial: number;
    mode: "rich" | "source";
    body: string;
    offset: number;
    inner: number;
    focused: boolean;
    scroll: number;
  }
  const places = new Map<string, Place>();
</script>

<script lang="ts">
  import { ChevronDown, ListX, Maximize2, Minimize2, Plus, Share2, Trash2, X } from "@lucide/svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { tick, untrack } from "svelte";

  import { attachImage, resolveImage } from "../lib/assets";
  import { colorOf, tagColors } from "../lib/colors.svelte";
  import { carry } from "../lib/diff";
  import { createRichEditor } from "../lib/editor/rich";
  import { createSourceEditor } from "../lib/editor/source";
  import type { EditorEvents, Mention, NoteEditor } from "../lib/editor/types";
  import { keymap } from "../lib/keymap.svelte";
  import { noteIdOf } from "../lib/links";
  import { menu } from "../lib/menu.svelte";
  import { nameOf, UNTITLED } from "../lib/names";
  import { editorMenu, tagMenu } from "../lib/menus";
  import { outline } from "../lib/outline";
  import type { NoteSession } from "../lib/session.svelte";
  import { server } from "../lib/server.svelte";
  import { shares } from "../lib/shares.svelte";
  import { store } from "../lib/store.svelte";
  import { type Mode, ui } from "../lib/ui.svelte";
  import Backlinks from "./Backlinks.svelte";
  import FindBar from "./FindBar.svelte";
  import Hint from "./Hint.svelte";
  import Mentions from "./Mentions.svelte";
  import Keys from "./Keys.svelte";
  import NoteTodos from "./NoteTodos.svelte";
  import NotebookMark from "./NotebookMark.svelte";
  import Outline from "./Outline.svelte";
  import Prose from "./Prose.svelte";
  import Tag from "./Tag.svelte";
  import TableTools from "./TableTools.svelte";
  import Toolbar from "./Toolbar.svelte";
  import { t } from "../lib/lang";

  let mention = $state.raw<Mention | null>(null);
  let mentions = $state<ReturnType<typeof Mentions>>();
  let title = $state<HTMLInputElement>();
  /** Ce qui est saisi dans le titre, tel quel : une note sans titre montre un champ vide. */
  let typed = $state.raw<{ session: NoteSession; value: string } | null>(null);
  let newNotebook = $state(false);
  /** Position à retrouver en passant d'un mode à l'autre. */
  let place: Place | null = null;
  let mounted: { session: NoteSession; serial: number; mode: Mode; editor: NoteEditor } | null = null;

  let scroller = $state<HTMLElement>();

  const session = $derived(store.session);
  /** La copie de conflit à comparer, qu'on regarde la copie ou l'original. */
  const conflict = $derived(
    session?.draft.meta.conflict_of
      ? session.id
      : store.conflicts.find((note) => note.conflict_of === store.selectedId)?.id,
  );
  /** Pendant le chargement, la liste connaît déjà le titre : seul le texte attend. */
  const row = $derived(store.notes?.find((note) => note.id === store.selectedId));
  const heading = $derived(session?.draft.meta.title ?? row?.title ?? "");
  const body = $derived(session?.draft.body ?? "");
  const headings = $derived(outline(body));
  const status = $derived(
    session && {
      // Rien n'est écrit tant que la note est vierge.
      saved: session.blank ? "" : t("Enregistré", "Saved"),
      dirty: t("Modifié", "Changed"),
      saving: t("Enregistrement…", "Saving…"),
      error: t("Non enregistré", "Not saved"),
    }[session.status],
  );

  const events: EditorEvents = {
    changed: () => store.session?.touch(),
    active: (actions) => (ui.active = actions),
    mention: (next) => (mention = next),
    table: (table) => (ui.table = table),
    mentionKey: (event) => mentions?.onkeydown(event) ?? false,
    openLink(href) {
      const id = noteIdOf(href);
      if (id) store.select(id);
      else if (/^(https?:|mailto:)/i.test(href)) void openUrl(href).catch((error: unknown) => store.fail(t("Lien", "Link"), error));
      else store.say(t("Ce lien ne mène ni à une note ni au web", "This link leads neither to a note nor to the web"), "error");
    },
    editTokens: () => (ui.reminder = true),
    found(next) {
      const { total, current } = ui.found;
      if (next.total !== total || next.current !== current) ui.found = next;
    },
    blankPaste: () =>
      void ui.editor?.paste().catch(() => store.say(t("Le presse-papiers n'a pas répondu", "The clipboard didn't respond"), "error")),
    async images(files) {
      for (const file of files) {
        const path = await attachImage(file);
        ui.editor?.insertImage(path, file.name.replace(/\.\w+$/, ""));
      }
    },
  };

  function remember({ session, serial, mode, editor }: NonNullable<typeof mounted>): Place {
    const place = {
      serial,
      mode,
      body: editor.body(),
      offset: editor.offset(),
      inner: editor.inner(),
      focused: editor.focused(),
      scroll: scroller?.scrollTop ?? 0,
    };
    places.delete(session.id);
    places.set(session.id, place);
    if (places.size > 60) places.delete(places.keys().next().value!);
    return place;
  }

  function revealLine(editor: NoteEditor, line: number) {
    editor.reveal(line > 1 ? editor.body().split("\n", line - 1).join("\n").length + 1 : 0);
  }

  /** Un titre se lit avec ce qui le suit : il vient en haut de la page. */
  function revealHeading(line: number) {
    const { editor } = ui;
    if (!editor) return;
    revealLine(editor, line);
    // Le mode Markdown ne met en page qu'à l'image suivante.
    requestAnimationFrame(() => {
      if (ui.editor !== editor || !scroller) return;
      const { activeElement } = document;
      const at = activeElement instanceof HTMLTextAreaElement ? activeElement.getBoundingClientRect() : editor.caret();
      scroller.scrollBy(0, at.top - scroller.getBoundingClientRect().top - 24);
    });
  }

  /** Monte l'éditeur d'une note. Il est recréé à chaque note : l'historique d'annulation ne passe pas de l'une à l'autre. */
  function mount(host: HTMLElement, session: NoteSession, mode: Mode): () => void {
    session.collect();
    // Selon le cas, Svelte démonte l'ancien éditeur avant ou après avoir monté celui-ci.
    if (mounted) place ??= remember(mounted);
    const { serial } = session;
    const { body } = session.draft;
    let editor: NoteEditor | null = null;
    if (mode === "rich") {
      editor = createRichEditor(host, body, events, resolveImage);
      if (!editor) store.say(t("Cette note ne peut s'afficher qu'en Markdown", "This note can only be shown in Markdown"));
    }
    editor ??= createSourceEditor(host, body, events);
    const current = editor;
    const pull = () => current.body();
    ui.editor = current;
    const self = { session, serial, mode, editor: current };
    mounted = self;
    session.pull = pull;
    const leaving = () => (place = remember(self));
    session.leaving = leaving;

    if (store.reveal !== null) {
      revealLine(current, store.reveal);
      store.reveal = null;
    } else if (place?.serial === serial && place.mode === mode) {
      // Le texte a changé ailleurs pendant qu'on le lisait : ni le curseur ni la page ne doivent bouger.
      current.place(carry(place.offset, place.body, body), place.inner, place.focused);
      scroller?.scrollTo(0, place.scroll);
    } else if (place?.serial === serial) {
      current.reveal(place.offset);
    } else if (session.fresh) {
      session.fresh = false;
      title?.focus();
    } else {
      const last = places.get(session.id);
      if (last) current.place(carry(last.offset, last.body, body), last.mode === mode ? last.inner : 0, false);
      const top = last?.mode === mode ? last.scroll : 0;
      scroller?.scrollTo(0, top);
      void tick().then(() => {
        if (ui.editor !== current) return;
        // La barre d'outils vient de prendre sa place : la page peut enfin descendre aussi bas qu'avant.
        if (top) scroller?.scrollTo(0, top);
        // Un lien ou « Revenir » a retiré l'éditeur qui avait le focus : l'écriture reprend ici.
        if (last?.focused && document.activeElement === document.body) current.focus();
      });
    }
    place = null;

    return () => {
      if (session.pull === pull) {
        session.collect();
        session.pull = null;
      }
      if (session.leaving === leaving) session.leaving = null;
      if (mounted === self) {
        place ??= remember(self);
        mounted = null;
        ui.editor = null;
        ui.table = null;
        mention = null;
      }
      current.destroy();
    };
  }

  $effect(() => {
    void tagColors.chosen;
    untrack(() => ui.editor?.repaint());
  });

  function oncontextmenu(event: MouseEvent) {
    const { editor } = ui;
    const target = event.target as Element;
    // Un bloc protégé est un champ de saisie : le menu du système y suffit.
    if (!editor || target.closest("textarea")) return;
    const pointed = event.button === 2;
    const link = pointed ? (target.closest("a")?.getAttribute("href") ?? null) : null;
    if (pointed && !event.shiftKey) editor.aim(event.clientX, event.clientY);
    menu.show(event, t("Texte", "Text"), () => editorMenu(editor, link, events.openLink), pointed ? undefined : editor.caret());
  }

  async function chooseNotebook(value: string) {
    if (value === "+") newNotebook = true;
    else session?.editMeta({ notebook: value || null });
  }

  async function addNotebook(name: string) {
    newNotebook = false;
    const target = session;
    const slug = name.trim() && (await store.createNotebook(name.trim()));
    if (slug) target?.editMeta({ notebook: slug });
  }

  function addTag(input: HTMLInputElement) {
    const tag = input.value.trim().replace(/^#/, "").replace(/[\s,]+/g, "-");
    input.value = "";
    const tags = session?.draft.meta.tags ?? [];
    if (tag && !tags.includes(tag)) session?.editMeta({ tags: [...tags, tag] });
  }

  function removeTag(tag: string) {
    session?.editMeta({ tags: (session.draft.meta.tags ?? []).filter((other) => other !== tag) });
  }
</script>

<main class="note-pane">
  {#if store.selectedId || store.notes === null}
    <!-- En mode concentration, les outils n'apparaissent qu'au survol, ou quand on s'en sert. -->
    <header class={{ quiet: ui.focus && !ui.reminder && !ui.tablePicker }}>
      <div class="top">
        <input
          id="note-title"
          class="title"
          aria-label={t("Titre de la note", "Note title")}
          placeholder={row ? nameOf(row) : UNTITLED}
          bind:this={title}
          value={typed && typed.session === session ? typed.value : heading === UNTITLED ? "" : heading}
          readonly={!session}
          oninput={(event) => {
            const { value } = event.currentTarget;
            if (!session) return;
            typed = { session, value };
            session.editMeta({ title: value.trim() ? value : UNTITLED });
          }}
          onblur={() => (typed = null)}
          onkeydown={(event) => {
            if (event.key !== "Enter" && event.key !== "ArrowDown") return;
            event.preventDefault();
            ui.editor?.focus();
          }}
        />
        <span class={["status", { error: session?.status === "error" }]} role="status">{status ?? ""}</span>
        <div class="modes" role="group" aria-label={t("Mode d'écriture", "Writing mode")} title={keymap.tip(t("Changer de mode", "Switch mode"), "mode")}>
          <button class="button" aria-pressed={ui.mode === "rich"} onclick={() => ui.setMode("rich")}>{t("Texte", "Text")}</button>
          <button class="button" aria-pressed={ui.mode === "source"} onclick={() => ui.setMode("source")}>Markdown</button>
        </div>
        {#if headings.length}
          {#key store.selectedId}<Outline {headings} refresh={() => session?.collect()} reveal={revealHeading} />{/key}
        {/if}
        {#if server.saved && store.selectedId}
          {const live = $derived(shares.live(store.selectedId))}
          <button
            class={["button icon", { live }]}
            title={keymap.tip(live ? t("Partagée par un lien", "Shared with a link") : t("Partager", "Share"), "share")}
            aria-label={live ? t("Partagée par un lien", "Shared with a link") : t("Partager", "Share")}
            aria-haspopup="dialog"
            disabled={!session}
            onclick={() => (ui.sharing = store.selectedId)}
          >
            <Share2 size={16} />
          </button>
        {/if}
        <button
          class={["button icon focus", { on: ui.focus }]}
          title={keymap.tip(ui.focus ? t("Quitter le mode concentration", "Leave focus mode") : t("Mode concentration", "Focus mode"), "focus")}
          aria-label={t("Mode concentration", "Focus mode")}
          aria-pressed={ui.focus}
          onclick={() => ui.toggleFocus()}
        >
          {#if ui.focus}<Minimize2 size={16} />{:else}<Maximize2 size={16} />{/if}
        </button>
        <button
          class="button icon"
          title={t("Supprimer la note", "Delete the note")}
          aria-label={t("Supprimer la note", "Delete the note")}
          disabled={!session}
          onclick={() => session && store.remove(session.id)}
        >
          <Trash2 size={16} />
        </button>
      </div>
      <div class="meta">
        {#if newNotebook}
          <input
            class="field"
            placeholder={t("Nom du carnet", "Notebook name")}
            aria-label={t("Nom du carnet", "Notebook name")}
            {@attach (input) => input.focus()}
            onblur={(event) => addNotebook(event.currentTarget.value)}
            onkeydown={(event) => {
              if (event.key === "Escape") event.currentTarget.value = "";
              if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
            }}
          />
        {:else}
          {const slug = $derived((session ? session.draft.meta.notebook : row?.notebook) ?? "")}
          {const notebook = $derived(store.notebooks.find((other) => other.slug === slug))}
          <label>
            <span class="name">{t("Carnet", "Notebook")}</span>
            <span class="pick" data-profile={notebook && colorOf(notebook)}>
              {#if notebook}<NotebookMark {notebook} />{/if}
              <select
                aria-label={t("Carnet", "Notebook")}
                title={t("Ranger dans un autre carnet", "Move to another notebook")}
                disabled={!session}
                value={slug}
                onchange={(event) => chooseNotebook(event.currentTarget.value)}
              >
                <option value="">{t("Aucun carnet", "No notebook")}</option>
                {#each store.notebooks as { slug, title } (slug)}<option value={slug}>{title}</option>{/each}
                <option value="+">{t("Nouveau carnet…", "New notebook…")}</option>
              </select>
              <ChevronDown size={13} />
            </span>
          </label>
        {/if}
        {#if store.profiles.length > 1}
          <label>
            <span class="name">{t("Profil", "Profile")}</span>
            <span class="pick" data-profile={store.profile.color}>
              <i class="dot"></i>
              <select
                aria-label={t("Profil", "Profile")}
                title={t("Ranger dans un autre profil", "Move to another profile")}
                disabled={!session}
                value={store.profile.slug}
                onchange={(event) => session && store.moveTo(session.id, event.currentTarget.value)}
              >
                {#each store.profiles as { slug, title } (slug)}<option value={slug}>{title}</option>{/each}
              </select>
              <ChevronDown size={13} />
            </span>
          </label>
        {/if}
        {const todos = $derived(store.selectedId ? store.todosIn.get(store.selectedId) : undefined)}
        {#if todos}
          {#key store.selectedId}
            <NoteTodos {todos} reveal={(line) => ui.editor && revealLine(ui.editor, line)} />
          {/key}
        {/if}
        {#if session ? session.draft.meta.checklist : row?.checklist}
          <span class="aside" title={t("Ses cases n'apparaissent dans Todos qu'avec une échéance ou un rappel", "Its checkboxes only appear in Todos when they have a due date or a reminder")}>
            <ListX size={14} />{t("Hors de Todos", "Not in Todos")}<button
              class="off"
              aria-label={t("Montrer de nouveau dans Todos", "Show in Todos again")}
              title={t("Montrer de nouveau dans Todos", "Show in Todos again")}
              disabled={!session}
              onclick={() => session && store.setAside([session.id], false)}><X size={12} /></button
            >
          </span>
        {/if}
        <div class="tags" role="group" aria-label="Tags">
          <span class="name" aria-hidden="true">Tags</span>
          {#each (session ? session.draft.meta.tags : row?.tags) ?? [] as tag (tag)}
            <Tag name={tag}>
              <button
                class="open"
                title={t("Couleur et notes de ce tag", "Color and notes of this tag")}
                aria-haspopup="menu"
                onclick={(event) => menu.under(event.currentTarget, `#${tag}`, () => tagMenu(tag))}
                oncontextmenu={(event) => menu.show(event, `#${tag}`, () => tagMenu(tag))}>#{tag}</button
              ><button class="off" aria-label={t(`Retirer le tag ${tag}`, `Remove the tag ${tag}`)} title={t("Retirer", "Remove")} disabled={!session} onclick={() => removeTag(tag)}>
                <X size={12} />
              </button>
            </Tag>
          {/each}
          <label class="new-tag">
            <Plus size={13} />
            <input
              list="known-tags"
              placeholder={t("Ajouter un tag", "Add a tag")}
              aria-label={t("Ajouter un tag", "Add a tag")}
              disabled={!session}
              onchange={(event) => addTag(event.currentTarget)}
              onkeydown={(event) => {
                const input = event.currentTarget;
                if (event.key === "Enter" || event.key === ",") {
                  event.preventDefault();
                  addTag(input);
                } else if (event.key === "Backspace" && !input.value) {
                  const last = session?.draft.meta.tags?.at(-1);
                  if (last) removeTag(last);
                }
              }}
            />
          </label>
        </div>
        <datalist id="known-tags">{#each store.tags as [tag] (tag)}<option value={tag}></option>{/each}</datalist>
      </div>
      <Toolbar disabled={!session} pickImages={events.images} />
    </header>

    {#if conflict}
      <div class="conflict">
        <p>
          {session?.draft.meta.conflict_of
            ? t("Un même passage a changé sur deux PC : cette copie en garde la seconde version.", "The same passage changed on two computers: this copy keeps the second version.")
            : t("Un même passage a changé sur deux PC : une copie en garde la seconde version.", "The same passage changed on two computers: a copy keeps the second version.")}
        </p>
        <button class="button primary" onclick={() => store.compare(conflict)}>{t("Comparer", "Compare")}</button>
      </div>
    {/if}
    {#if session}<FindBar note={session.id} />{/if}
    <div class="scroll" bind:this={scroller}>
      {#if session}
        {#key `${session.serial} ${session.revision} ${ui.mode}`}
          <Prose {oncontextmenu} {@attach (host: HTMLElement) => untrack(() => mount(host, session, ui.mode))} />
        {/key}
        {#if ui.table && ui.editor}
          <TableTools table={ui.table} editor={ui.editor} scroller={scroller!} />
        {/if}
        <Backlinks id={session.id} />
      {:else}
        <div class="waiting" aria-busy="true" aria-label={t("Chargement de la note", "Loading the note")}>
          {#each [38, 94, 88, 61, 0, 97, 90, 72] as width, index (index)}
            <div class={{ skeleton: width > 0 }} style:width="{width}%"></div>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <div class="nothing">
      {#if store.visible?.length}
        <p>{t("Choisis une note dans la liste, ou commence-en une.", "Pick a note in the list, or start one.")}</p>
        <button class="button primary" onclick={() => store.create()}>{t("Écrire une note", "Write a note")}<Hint id="note.new" /></button>
      {:else}
        <!-- La liste, à côté, dit déjà qu'elle est vide et propose d'écrire. -->
        <p>{t("La note que tu choisiras s'ouvrira ici.", "The note you pick will open here.")}</p>
      {/if}
      {#if keymap.keys.get("palette")?.key}
        <p><Keys combo={keymap.keys.get("palette")!.key!} /> {t("pour aller partout au clavier", "to go anywhere from the keyboard")}</p>
      {/if}
    </div>
  {/if}
</main>
{#if mention}
  <Mentions {mention} bind:this={mentions} close={() => (mention = null)} />
{/if}

<style>
  main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: var(--page);
    container-type: inline-size;
    /* Ce qui reste de chaque côté d'une colonne de texte. */
    --gutter: max(0px, (100cqi - 46rem) / 2);
  }

  header {
    padding: 0.6rem calc(1rem + var(--gutter)) 0;
    border-bottom: 1px solid var(--line);

    & > :global(:not(.top)) {
      transition: opacity 0.15s;
    }
    &.quiet:not(:hover, :focus-within) {
      border-color: transparent;

      & > :global(:not(.top)) {
        opacity: 0;
      }
    }
  }

  .top,
  .meta {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .title {
    flex: 1;
    min-width: 0;
    height: 2.25rem;
    padding: 0 0.25rem;
    border: 0;
    border-radius: 6px;
    background: none;
    font-size: 1.25rem;
    font-weight: 650;
    text-overflow: ellipsis;
    user-select: text;
  }

  .live {
    color: var(--accent);
  }

  .status {
    flex: none;
    color: var(--muted);
    font-size: 0.75rem;

    &.error {
      color: var(--danger);
    }
  }

  .meta {
    flex-wrap: wrap;
    gap: 0.35rem 1rem;
    padding: 0.2rem 0.25rem 0.5rem;
    font-size: 0.8125rem;

    & > label,
    & .tags {
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }
    & .tags {
      flex-wrap: wrap;
      min-width: 0;
    }
  }

  .name {
    color: var(--muted);
  }

  /* Le menu du système, dans une pastille à la couleur de ce qu'on a choisi. */
  .pick {
    position: relative;
    display: inline-flex;
    align-items: center;
    height: 1.6rem;
    border-radius: 6px;
    background: var(--wash, var(--hover));
    color: var(--ink, var(--text));

    &:hover {
      background: color-mix(in oklab, var(--wash, var(--hover)) 85%, var(--profile, var(--muted)));
    }
    & > :global(*) {
      position: absolute;
      pointer-events: none;
    }
    & > :global(:first-child:not(select)) {
      left: 0.45rem;
    }
    & > :global(svg) {
      right: 0.4rem;
    }
    & select {
      position: static;
      pointer-events: auto;
      appearance: none;
      field-sizing: content;
      max-width: 14rem;
      height: 100%;
      padding: 0 1.4rem 0 0.5rem;
      border: 0;
      border-radius: inherit;
      background: none;
      font-weight: 500;
      text-overflow: ellipsis;

      &:not(:first-child) {
        padding-left: 1.85rem;
      }
    }
    & option {
      color: var(--text);
      background: var(--raised);
      font-weight: 400;
    }
  }

  .dot {
    width: 0.6rem;
    height: 0.6rem;
    margin-inline: 0.2rem;
    border-radius: 50%;
    background: var(--profile);
  }

  .field {
    height: 1.6rem;
  }

  .aside {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    height: 1.6rem;
    padding-left: 0.45rem;
    border-radius: 6px;
    background: var(--hover);
  }

  .open,
  .off {
    height: 1.6rem;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
  }

  .open {
    overflow: hidden;
    text-overflow: ellipsis;
    font-weight: 500;

    &:hover {
      text-decoration: underline;
    }
  }

  .off {
    display: grid;
    flex: none;
    place-items: center;
    width: 1.35rem;
    margin-right: -0.25rem;
    border-radius: 5px;
    opacity: 0.75;

    .aside & {
      margin: 0;
    }
    &:hover,
    &:focus-visible {
      opacity: 1;
      background: var(--hover);
    }
  }

  .new-tag {
    display: inline-flex;
    align-items: center;
    height: 1.6rem;
    padding-left: 0.4rem;
    border: 1px dashed var(--control);
    border-radius: 6px;
    color: var(--muted);

    &:hover,
    &:focus-within {
      border-color: var(--accent);
      color: var(--text);
    }
    & input {
      width: 7.5rem;
      height: 100%;
      padding: 0 0.35rem;
      border: 0;
      outline: none;
      background: none;
      user-select: text;
    }
  }

  .conflict {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.45rem calc(1rem + var(--gutter)) 0.45rem calc(1.25rem + var(--gutter));
    border-bottom: 1px solid var(--line);
    background: var(--panel);
  }

  .scroll {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }

  .waiting {
    display: grid;
    align-content: start;
    gap: 0.9rem;
    width: 100%;
    max-width: 46rem;
    margin-left: var(--gutter);
    padding: 1.75rem 1.25rem;

    & div {
      height: 0.85rem;
    }
    /* Une note déjà en mémoire s'affiche sans passer par là : pas de clignotement pour quelques millisecondes. */
    animation: appear 0s 80ms both;
  }

  @container (width < 34rem) {
    .focus:not(.on),
    .name {
      display: none;
    }
  }

  /* Peu de hauteur : elle va d'abord au texte. */
  @media (height < 600px) {
    header {
      padding-top: 0.25rem;
    }
    .title {
      height: 1.9rem;
      font-size: 1.1rem;
    }
    .meta {
      padding-block: 0 0.25rem;
    }
  }

  @keyframes appear {
    from {
      visibility: hidden;
    }
  }

  .nothing {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 0.9rem;
    height: 100%;
    padding: 2rem;
    text-align: center;
    color: var(--muted);
  }
</style>
