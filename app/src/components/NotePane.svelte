<script lang="ts">
  import { Trash2, X } from "@lucide/svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { untrack } from "svelte";

  import { attachImage, resolveImage } from "../lib/assets";
  import { carry } from "../lib/diff";
  import { createRichEditor } from "../lib/editor/rich";
  import { createSourceEditor } from "../lib/editor/source";
  import type { EditorEvents, Mention, NoteEditor } from "../lib/editor/types";
  import { noteIdOf } from "../lib/links";
  import { menu } from "../lib/menu.svelte";
  import { editorMenu } from "../lib/menus";
  import type { NoteSession } from "../lib/session.svelte";
  import { store } from "../lib/store.svelte";
  import { type Mode, ui } from "../lib/ui.svelte";
  import Backlinks from "./Backlinks.svelte";
  import Mentions from "./Mentions.svelte";
import TableTools from "./TableTools.svelte";
  import Toolbar from "./Toolbar.svelte";

  let mention = $state.raw<Mention | null>(null);
  let mentions = $state<ReturnType<typeof Mentions>>();
  let title = $state<HTMLInputElement>();
  let newNotebook = $state(false);
  /** Position à retrouver en passant d'un mode à l'autre. */
  let place: ReturnType<typeof remember> | null = null;
  let mounted: { serial: number; mode: Mode; editor: NoteEditor } | null = null;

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
  const status = $derived(
    session && { saved: "Enregistré", dirty: "Modifié", saving: "Enregistrement…", error: "Non enregistré" }[session.status],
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
      else if (/^(https?:|mailto:)/i.test(href)) void openUrl(href).catch((error: unknown) => store.fail("Lien", error));
      else store.say("Ce lien ne mène ni à une note ni au web", "error");
    },
    editTokens: () => (ui.reminder = true),
    async images(files) {
      for (const file of files) {
        const path = await attachImage(file);
        ui.editor?.insertImage(path, file.name.replace(/\.\w+$/, ""));
      }
    },
  };

  function remember({ serial, mode, editor }: NonNullable<typeof mounted>) {
    return {
      serial,
      mode,
      body: editor.body(),
      offset: editor.offset(),
      inner: editor.inner(),
      focused: editor.focused(),
      scroll: scroller?.scrollTop ?? 0,
    };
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
      if (!editor) store.say("Cette note ne peut s'afficher qu'en Markdown");
    }
    editor ??= createSourceEditor(host, body, events);
    const current = editor;
    const pull = () => current.body();
    ui.editor = current;
    const self = { serial, mode, editor: current };
    mounted = self;
    session.pull = pull;
    const leaving = () => (place = remember(self));
    session.leaving = leaving;

    if (store.reveal !== null) {
      const start = body.split("\n", store.reveal - 1).join("\n").length + 1;
      current.reveal(start);
      store.reveal = null;
    } else if (place?.serial === serial && place.mode === mode) {
      // Le texte a changé ailleurs pendant qu'on le lisait : ni le curseur ni la page ne doivent bouger.
      current.place(carry(place.offset, place.body, body), place.inner, place.focused);
      scroller?.scrollTo(0, place.scroll);
    } else if (place?.serial === serial) {
      current.reveal(place.offset);
    } else if (session.fresh) {
      session.fresh = false;
      title?.select();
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

  function oncontextmenu(event: MouseEvent) {
    const { editor } = ui;
    const target = event.target as Element;
    // Un bloc protégé est un champ de saisie : le menu du système y suffit.
    if (!editor || target.closest("textarea")) return;
    const pointed = event.button === 2;
    const link = pointed ? (target.closest("a")?.getAttribute("href") ?? null) : null;
    if (pointed && !event.shiftKey) editor.aim(event.clientX, event.clientY);
    menu.show(event, "Texte", () => editorMenu(editor, link, events.openLink), pointed ? undefined : editor.caret());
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

<main>
  {#if store.selectedId || store.notes === null}
    <header>
      <div class="top">
        <input
          id="note-title"
          class="title"
          aria-label="Titre de la note"
          placeholder={session ? "Sans titre" : ""}
          bind:this={title}
          value={session?.draft.meta.title ?? row?.title ?? ""}
          readonly={!session}
          oninput={(event) => session?.editMeta({ title: event.currentTarget.value || "Sans titre" })}
          onkeydown={(event) => {
            if (event.key !== "Enter" && event.key !== "ArrowDown") return;
            event.preventDefault();
            ui.editor?.focus();
          }}
        />
        <span class={["status", { error: session?.status === "error" }]} role="status">{status ?? ""}</span>
        <div class="modes" role="group" aria-label="Mode d'écriture" title="Changer de mode (Ctrl+E)">
          <button class="button" aria-pressed={ui.mode === "rich"} onclick={() => ui.setMode("rich")}>Texte</button>
          <button class="button" aria-pressed={ui.mode === "source"} onclick={() => ui.setMode("source")}>Markdown</button>
        </div>
        <button
          class="button icon"
          title="Supprimer la note"
          aria-label="Supprimer la note"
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
            placeholder="Nom du carnet"
            aria-label="Nom du carnet"
            {@attach (input) => input.focus()}
            onblur={(event) => addNotebook(event.currentTarget.value)}
            onkeydown={(event) => {
              if (event.key === "Escape") event.currentTarget.value = "";
              if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
            }}
          />
        {:else}
          <select
            aria-label="Carnet"
            disabled={!session}
            value={(session ? session.draft.meta.notebook : row?.notebook) ?? ""}
            onchange={(event) => chooseNotebook(event.currentTarget.value)}
          >
            <option value="">Aucun carnet</option>
            {#each store.notebooks as { slug, title } (slug)}<option value={slug}>{title}</option>{/each}
            <option value="+">Nouveau carnet…</option>
          </select>
        {/if}
        {#if store.profiles.length > 1}
          <select
            aria-label="Profil"
            title="Ranger dans un autre profil"
            disabled={!session}
            value={store.profile.slug}
            onchange={(event) => session && store.moveTo(session.id, event.currentTarget.value)}
          >
            {#each store.profiles as { slug, title } (slug)}<option value={slug}>{title}</option>{/each}
          </select>
        {/if}
        {#each (session ? session.draft.meta.tags : row?.tags) ?? [] as tag (tag)}
          <span class="tag">
            #{tag}<button aria-label="Retirer le tag {tag}" onclick={() => removeTag(tag)}><X size={12} /></button>
          </span>
        {/each}
        <input
          class="new-tag"
          list="known-tags"
          placeholder="Ajouter un tag"
          aria-label="Ajouter un tag"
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
        <datalist id="known-tags">{#each store.tags as [tag] (tag)}<option value={tag}></option>{/each}</datalist>
      </div>
      <Toolbar disabled={!session} pickImages={events.images} />
    </header>

    {#if conflict}
      <div class="conflict">
        <p>
          {session?.draft.meta.conflict_of
            ? "Un même passage a changé sur deux PC : cette copie en garde la seconde version."
            : "Un même passage a changé sur deux PC : une copie en garde la seconde version."}
        </p>
        <button class="button primary" onclick={() => store.compare(conflict)}>Comparer</button>
      </div>
    {/if}
    <div class="scroll" bind:this={scroller}>
      {#if session}
        {#key `${session.serial} ${session.revision} ${ui.mode}`}
          <!-- Les mêmes actions sont dans la barre et dans Ctrl+K. -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div class="editor" {oncontextmenu} {@attach (host) => untrack(() => mount(host, session, ui.mode))}></div>
        {/key}
        {#if ui.table && ui.editor}
          <TableTools table={ui.table} editor={ui.editor} scroller={scroller!} />
        {/if}
        <Backlinks id={session.id} />
      {:else}
        <div class="waiting" aria-busy="true" aria-label="Chargement de la note">
          {#each [38, 94, 88, 61, 0, 97, 90, 72] as width, index (index)}
            <div class={{ skeleton: width > 0 }} style:width="{width}%"></div>
          {/each}
        </div>
      {/if}
    </div>
  {:else}
    <div class="nothing">
      <p>Choisis une note dans la liste, ou commence-en une.</p>
      <button class="button primary" onclick={() => store.create()}>Écrire une note</button>
      <p><kbd>Ctrl+K</kbd> pour aller partout au clavier</p>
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
  }

  header {
    padding: 0.6rem 1rem 0;
    border-bottom: 1px solid var(--line);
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

  .status {
    flex: none;
    color: var(--muted);
    font-size: 0.75rem;

    &.error {
      color: var(--danger);
    }
  }

  .modes {
    display: flex;
    padding: 2px;
    border-radius: 8px;
    background: var(--hover);

    & .button {
      height: 1.6rem;
      font-size: 0.8125rem;
    }
    & .button[aria-pressed="true"] {
      background: var(--raised);
      box-shadow: 0 1px 2px oklch(0.2 0.02 225 / 0.18);
    }
  }

  .meta {
    flex-wrap: wrap;
    padding: 0.15rem 0.25rem 0.4rem;
    font-size: 0.8125rem;
    color: var(--muted);
  }

  select {
    max-width: 14rem;
    height: 1.6rem;
    padding: 0 0.25rem;
    border: 0;
    border-radius: 6px;
    background: none;

    &:hover {
      background: var(--hover);
    }
    & option {
      color: var(--text);
      background: var(--raised);
    }
  }

  .field {
    height: 1.6rem;
  }

  .tag {
    display: inline-flex;
    align-items: center;
    gap: 0.15rem;
    height: 1.4rem;
    padding: 0 0.2rem 0 0.5rem;
    border-radius: 5px;
    background: var(--hover);
    color: var(--text);

    & button {
      display: grid;
      place-items: center;
      width: 1.1rem;
      height: 1.1rem;
      padding: 0;
      border: 0;
      border-radius: 4px;
      background: none;
      color: var(--muted);
    }
    & button:hover {
      color: var(--text);
      background: var(--hover);
    }
  }

  .new-tag {
    width: 8rem;
    height: 1.6rem;
    padding: 0 0.25rem;
    border: 0;
    border-radius: 6px;
    background: none;
    user-select: text;
  }

  .conflict {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.45rem 1rem 0.45rem 1.25rem;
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

  .editor {
    flex: 1 0 auto;
    display: flex;
    user-select: text;
  }

  .waiting {
    display: grid;
    align-content: start;
    gap: 0.9rem;
    max-width: 46rem;
    padding: 1.75rem 1.25rem;

    & div {
      height: 0.85rem;
    }
    /* Une note déjà en mémoire s'affiche sans passer par là : pas de clignotement pour quelques millisecondes. */
    animation: appear 0s 80ms both;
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

  kbd {
    padding: 0.1rem 0.35rem;
    border: 1px solid var(--line);
    border-radius: 4px;
    font: inherit;
    font-size: 0.8125rem;
  }

  /* Le texte lui-même, produit par les éditeurs. */
  .editor :global {
    & > .tiptap,
    & > .cm-editor {
      flex: 1;
      min-width: 0;
      max-width: 46rem;
      padding: 1.25rem 1.25rem 4rem;
      font-size: 0.9688rem;
      line-height: 1.65;
      outline: none;
    }

    & .tiptap {
      overflow-wrap: anywhere;

      & > * + * {
        margin-top: 0.75em;
      }
      & h1,
      & h2,
      & h3,
      & h4,
      & h5,
      & h6 {
        margin-top: 1.4em;
        line-height: 1.3;
        font-weight: 650;
        text-wrap: balance;
      }
      & > :first-child {
        margin-top: 0;
      }
      & h1 {
        font-size: 1.45rem;
      }
      & h2 {
        font-size: 1.225rem;
      }
      & h3 {
        font-size: 1.05rem;
      }
      & :is(h4, h5, h6) {
        font-size: 1em;
      }
      & ul,
      & ol {
        padding-left: 1.5rem;
      }
      & li::marker {
        color: var(--muted);
        font-variant-numeric: tabular-nums;
      }
      & a {
        color: var(--accent);
        text-decoration-thickness: 1px;
        text-underline-offset: 0.2em;
        cursor: pointer;
      }
      & a[href^="../"] {
        padding: 0.05em 0.3em;
        border-radius: 4px;
        background: color-mix(in oklch, var(--accent) 11%, transparent);
        text-decoration: none;
      }
      & a[href^="../"]:hover {
        background: color-mix(in oklch, var(--accent) 20%, transparent);
      }
      & code {
        padding: 0.1em 0.3em;
        border-radius: 4px;
        background: var(--hover);
        font: 0.875em var(--mono);
      }
      & pre {
        overflow-x: auto;
        padding: 0.75rem 0.9rem;
        border-radius: 8px;
        background: var(--panel);
        border: 1px solid var(--line);
        font: 350 0.8438rem/1.55 var(--mono);
      }
      & pre code {
        padding: 0;
        background: none;
        font: inherit;
      }
      & blockquote {
        margin-inline: 0;
        padding-left: 1rem;
        border-left: 1px solid var(--muted);
        color: color-mix(in oklch, var(--text) 80%, var(--muted));
      }
      & hr {
        border: 0;
        border-top: 1px solid var(--line);
        margin-block: 1.5em;
      }
      & img {
        max-width: 100%;
        border-radius: 6px;
      }
      /* La marge laisse la place aux poignées : rien ne bouge quand elles apparaissent. */
      & .tableWrapper {
        overflow-x: auto;
        margin-block: 1.25em 1.6em;
      }
      & table {
        border-collapse: collapse;
        /* Un tableau trop large défile : on n'y coupe pas les mots pour qu'il tienne. */
        overflow-wrap: break-word;
        font-variant-numeric: tabular-nums;
      }
      & :is(td, th) {
        padding: 0.35rem 0.7rem;
        border: 1px solid var(--line);
        min-width: 6rem;
        text-align: left;
        vertical-align: top;
      }
      & [align="center"] {
        text-align: center;
      }
      & [align="right"] {
        text-align: right;
      }
      & .selectedCell {
        background: color-mix(in oklch, var(--accent) 16%, transparent);
      }
      & th {
        background: var(--panel);
        font-weight: 600;
      }
      & p.is-editor-empty:first-child::before {
        content: attr(data-placeholder);
        float: left;
        height: 0;
        color: var(--muted);
        pointer-events: none;
      }
      &:focus .ProseMirror-selectednode {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
    }

    & ul[data-type="taskList"] {
      list-style: none;
      padding-left: 0;

      & ul[data-type="taskList"] {
        padding-left: 0.25rem;
      }
      & li {
        display: flex;
        gap: 0.6rem;
      }
      & li > label {
        flex: none;
        padding-top: 0.27em;
        line-height: 1;
      }
      & li > div {
        flex: 1;
        min-width: 0;
      }
      & li[data-checked="true"] > div > p {
        color: var(--muted);
        text-decoration: line-through;
      }
    }

    & input[type="checkbox"] {
      width: 1rem;
      height: 1rem;
      margin: 0;
    }

    & .token-source {
      display: none;
    }
    & .token-tag {
      color: var(--accent);
    }
    & .chip {
      display: inline-block;
      margin-left: 0.35rem;
      padding: 0 0.45rem;
      border: 0;
      border-radius: 5px;
      font: 500 0.8125rem/1.5 var(--sans);
      color: var(--text);
      background: var(--hover);
      user-select: none;

      &:hover {
        background: var(--selected);
      }
      /* Le navigateur ne colore pas un bouton pris dans une sélection. */
      &.chosen {
        background: light-dark(oklch(0.86 0.06 var(--hue)), oklch(0.42 0.06 var(--hue)));
      }
    }
    & .chip-priority {
      color: var(--warm);
    }
    & .chip-done {
      color: var(--muted);
      background: none;
      font-weight: 400;
    }

    & .raw-block {
      padding: 0.6rem 0.8rem;
      border: 1px dashed color-mix(in oklch, var(--muted) 50%, transparent);
      border-radius: 8px;

      & textarea {
        display: block;
        width: 100%;
        padding: 0;
        border: 0;
        outline: none;
        resize: none;
        field-sizing: content;
        background: none;
        font: 350 0.8438rem/1.55 var(--mono);
      }
      &:focus-within {
        border-color: var(--accent);
      }
    }

    & .cm-editor .cm-scroller {
      font: 350 0.875rem/1.65 var(--mono);
      overflow: visible;
    }
    & .cm-content {
      padding: 0;
      caret-color: var(--accent);
    }
    & .cm-line {
      padding: 0;
    }
    & .cm-cursor {
      border-left-color: var(--accent);
      border-left-width: 2px;
    }
    & .cm-placeholder {
      color: var(--muted);
    }
    & .cm-editor .cm-selectionLayer .cm-selectionBackground {
      background: light-dark(oklch(0.86 0.06 205), oklch(0.42 0.06 215)) !important;
    }
  }
</style>
