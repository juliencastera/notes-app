<script lang="ts">
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { ArrowLeft, Copy, Undo2 } from "@lucide/svelte";

  import { api } from "../lib/api";
  import { resolveImage } from "../lib/assets";
  import { dayName, timeOf } from "../lib/dates";
  import { compare, compareWords, type Piece } from "../lib/diff";
  import { showNote } from "../lib/editor/preview";
  import { keymap } from "../lib/keymap.svelte";
  import { noteIdOf } from "../lib/links";
  import { nameOf } from "../lib/names";
  import { store } from "../lib/store.svelte";
  import { inWords } from "../lib/tokens";
  import type { Note, Version } from "../lib/types";
  import Hint from "./Hint.svelte";
  import Prose from "./Prose.svelte";
  import Words from "./Words.svelte";
  import { t } from "../lib/lang";

  let { id }: { id: string } = $props();

  let versions = $state.raw<Version[] | null>(null);
  let at = $state(0);
  let shown = $state.raw<{ commit: string; note: Note } | null>(null);
  let reading = $state(false);
  let busy = $state(false);
  let list = $state<HTMLElement>();

  const row = $derived(store.rows?.find((note) => note.id === id));
  const now = $derived(store.session?.id === id ? store.session.draft : undefined);
  const chosen = $derived(versions?.[at]);
  const past = $derived(shown && shown.commit === chosen?.commit ? shown.note : null);
  const when = $derived(chosen ? t(`${dayName(chosen.at).toLowerCase()} à ${timeOf(chosen.at)}`, `${dayName(chosen.at).replace(/^(Today|Yesterday)$/, (day) => day.toLowerCase())} at ${timeOf(chosen.at)}`) : "");

  const days = $derived.by(() => {
    const days: { name: string; items: { version: Version; index: number }[] }[] = [];
    versions?.forEach((version, index) => {
      const name = dayName(version.at);
      if (days.at(-1)?.name !== name) days.push({ name, items: [] });
      days.at(-1)!.items.push({ version, index });
    });
    return days;
  });

  type Row = { label?: string; then: string; now: string } | { same: string[] };
  const rows = $derived.by((): Row[] => {
    if (!past || !now) return [];
    const rows: Row[] = [];
    if (past.meta.title !== now.meta.title) rows.push({ label: t("Titre", "Title"), then: past.meta.title, now: now.meta.title });
    for (const piece of compare(past.body.trim(), now.body.trim())) {
      if ("same" in piece) rows.push({ same: piece.same.replace(/^\n+|\n+$/g, "").split("\n") });
      // Des lignes vides en plus ou en moins ne se voient pas.
      else if (piece.theirs.trim() || piece.ours.trim()) rows.push({ then: piece.theirs.trimEnd(), now: piece.ours.trimEnd() });
    }
    return rows;
  });
  const changed = $derived(rows.filter((row) => !("same" in row)).length);

  $effect(() => {
    void load();
  });

  async function load() {
    try {
      await store.session?.flush();
      versions = await api.versions(id);
      list?.focus();
    } catch (error) {
      close();
      store.fail(t("Versions illisibles", "Couldn't read the versions"), error);
    }
  }

  const known = new Map<string, Note>();
  $effect(() => {
    if (chosen) void read(chosen.commit);
  });

  async function read(commit: string) {
    try {
      const note = known.get(commit) ?? (await api.readVersion(id, commit));
      known.set(commit, note);
      if (chosen?.commit === commit) shown = { commit, note };
    } catch (error) {
      store.fail(t("Version illisible", "Couldn't read this version"), error);
    }
  }

  const close = () => (store.rewinding = null);

  async function rewind() {
    if (!past || busy) return;
    busy = true;
    await store.rewindTo(id, past, when);
    busy = false;
  }

  function choose(index: number) {
    if (!versions?.length) return;
    at = Math.min(Math.max(index, 0), versions.length - 1);
    document.querySelector(`#version-${at}`)?.scrollIntoView({ block: "nearest" });
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") close();
    else if (keymap.is(event, "past.restore")) void rewind();
    else return;
    event.preventDefault();
  }

  function openLink(href: string) {
    const target = noteIdOf(href);
    if (target) store.select(target);
    else if (/^(https?:|mailto:)/i.test(href)) void openUrl(href).catch((error: unknown) => store.fail(t("Lien", "Link"), error));
  }

  const words = (row: { then: string; now: string }): Piece[] => (row.then && row.now ? compareWords(inWords(row.then), inWords(row.now)) : []);
</script>

<svelte:window {onkeydown} />

{#snippet text(row: { then: string; now: string }, side: "theirs" | "ours")}
  <p class="text">
    {#each words(row) as piece, i (i)}{#if "same" in piece}<Words text={piece.same} />{:else if piece[side]}<mark><Words text={piece[side]} /></mark
        >{/if}{:else}<Words text={inWords(side === "theirs" ? row.then : row.now)} />{/each}
  </p>
{/snippet}

<main>
  <header>
    <button class="button icon" title={keymap.tip(t("Revenir à la note", "Back to the note"), "close")} aria-label={t("Revenir à la note", "Back to the note")} onclick={close}>
      <ArrowLeft size={16} />
    </button>
    <h1>{row ? nameOf(row) : ""}<small>{t("Versions précédentes", "Previous versions")}</small></h1>
    {#if versions?.length}
      <div class="modes" role="group" aria-label={t("Ce qu'on montre", "What to show")}>
        <button class="button" aria-pressed={!reading} onclick={() => (reading = false)}>{t("Différences", "Changes")}</button>
        <button class="button" aria-pressed={reading} onclick={() => (reading = true)}>{t("Texte", "Text")}</button>
      </div>
      <button class="button primary" disabled={!past || busy} onclick={rewind}>
        <Undo2 size={15} />{t("Revenir à cette version", "Go back to this version")}<Hint id="past.restore" />
      </button>
    {/if}
  </header>

  {#if versions?.length === 0}
    <div class="nothing">
      <p>{t("Cette note n'a pas encore d'autre version.", "This note has no other version yet.")}</p>
      <p>{t("Il s'en ajoute une à chaque synchronisation, quand le texte a changé.", "One is added at each sync, when the text has changed.")}</p>
      <button class="button" onclick={close}>{t("Revenir à la note", "Back to the note")}</button>
    </div>
  {:else}
    <div class="body">
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="scroll" role="region" aria-label={t(`Version de ${when}`, `Version from ${when}`)} tabindex="0">
        {#if !past || !now}
          <div class="waiting" aria-busy="true" aria-label={t("Chargement de la version", "Loading the version")}>
            {#each [38, 94, 88, 61] as width (width)}<div class="skeleton" style:width="{width}%"></div>{/each}
          </div>
        {:else if reading}
          {const { title } = $derived(past.meta)}
          {const { body } = $derived(past)}
          <h2>{nameOf({ title, excerpt: "" })}</h2>
          {#key body}<Prose {@attach (host: HTMLElement) => showNote(host, body, resolveImage, openLink)} />{/key}
        {:else}
          <div class="differences">
            <p class="lead" role="status">
              {changed === 0 ? t("Le texte est le même qu'aujourd'hui.", "The text is the same as today.") : changed === 1 ? t("Un passage a changé depuis.", "One passage has changed since.") : t(`${changed} passages ont changé depuis.`, `${changed} passages have changed since.`)}
            </p>
            {#each rows as row, position (position)}
              {#if "same" in row}
                {#if row.same.length > 5}
                  <details><summary>{t(`${row.same.length} lignes identiques`, `${row.same.length} identical lines`)}</summary><p class="same"><Words text={inWords(row.same.join("\n"))} /></p></details>
                {:else if row.same.some(Boolean)}
                  <p class="same"><Words text={inWords(row.same.join("\n"))} /></p>
                {/if}
              {:else}
                <div class="change">
                  {#if row.then}
                    <section class="then">
                      <h3>
                        {row.label ? t(`${row.label}, alors`, `${row.label}, then`) : row.now ? t("Alors", "Then") : t("Retiré depuis", "Removed since")}
                        <button class="button" onclick={() => store.copy(row.then, t("Passage copié", "Passage copied"))}><Copy size={13} />{t("Copier ce passage", "Copy this passage")}</button>
                      </h3>
                      {@render text(row, "theirs")}
                    </section>
                  {/if}
                  {#if row.now}
                    <section>
                      <h3>{row.label ? t(`${row.label}, maintenant`, `${row.label}, now`) : row.then ? t("Maintenant", "Now") : t("Ajouté depuis", "Added since")}</h3>
                      {@render text(row, "ours")}
                    </section>
                  {/if}
                </div>
              {/if}
            {/each}
          </div>
        {/if}
      </div>
      <div
        class="timeline"
        role="listbox"
        aria-label="Versions"
        tabindex="0"
        aria-activedescendant={versions ? `version-${at}` : undefined}
        bind:this={list}
        onkeydown={(event) => {
          const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: Infinity }[event.key];
          if (to === undefined) return;
          event.preventDefault();
          choose(to);
        }}
      >
        {#if !versions}
          {#each [70, 55, 62, 48] as width (width)}<div class="skeleton" style:width="{width}%"></div>{/each}
        {/if}
        {#each days as day (day.items[0]!.index)}
          <div role="group" aria-label={day.name}>
            <p class="day" aria-hidden="true">{day.name}</p>
            {#each day.items as { version, index } (version.commit)}
              <!-- Le clavier passe par la liste, qui garde le focus. -->
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <div id="version-{index}" class="version" role="option" tabindex="-1" aria-selected={index === at} onclick={() => choose(index)}>
                <time datetime={version.at}>{timeOf(version.at)}</time>
                <span>{version.here ? t("ce PC", "this computer") : version.origin}</span>
              </div>
            {/each}
          </div>
        {/each}
      </div>
    </div>
  {/if}
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: var(--page);
    container-type: inline-size;
  }

  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    padding: 0.6rem 1rem;
    border-bottom: 1px solid var(--line);
  }

  h1 {
    flex: 1 1 9rem;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.1rem;
    font-weight: 650;
    line-height: 1.3;

    & small {
      display: block;
      color: var(--muted);
      font-size: 0.8125rem;
      font-weight: 400;
    }
  }

  .body {
    flex: 1;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr) 13rem;
    min-height: 0;
  }

  .scroll {
    display: flex;
    flex-direction: column;
    overflow-y: auto;

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  h2 {
    margin: 0;
    padding: 1.1rem 1.25rem 0;
    font-size: 1.25rem;
    font-weight: 650;
  }

  .differences {
    max-width: 46rem;
    padding: 1rem 1.25rem 2rem;
  }

  .lead {
    margin-bottom: 0.75rem;
    color: var(--muted);
  }

  .same,
  .text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.55;
    user-select: text;
  }

  .same,
  summary {
    padding: 0.35rem 0.75rem;
    color: var(--muted);
  }

  summary {
    border-radius: 6px;
    font-size: 0.8125rem;

    &:hover {
      background: var(--hover);
    }
  }

  .change {
    display: grid;
    gap: 0.4rem;
    margin: 0.6rem 0;
  }

  section {
    min-width: 0;
    padding: 0.5rem 0.75rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 8px;

    &.then {
      background: color-mix(in oklab, var(--selected) 45%, transparent);
    }
  }

  h3 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 1.6rem;
    margin: 0;
    color: color-mix(in oklab, var(--muted) 75%, var(--text));
    font-size: 0.8125rem;
    font-weight: 600;

    & .button {
      height: 1.6rem;
      font-size: 0.8125rem;
      font-weight: 400;
    }
  }

  mark {
    border-radius: 3px;
    color: var(--text);
    background: var(--mark);
  }

  .timeline {
    overflow-y: auto;
    padding: 0.6rem 0.5rem 1rem;
    border-left: 1px solid var(--line);

    &:focus-visible {
      outline-offset: -2px;
    }
    & .day {
      padding: 0.6rem 0.5rem 0.25rem;
      color: color-mix(in oklab, var(--muted) 75%, var(--text));
      font-size: 0.8125rem;
      font-weight: 600;
    }
    & .skeleton {
      height: 0.85rem;
      margin: 0.9rem 0.5rem;
    }
  }

  .version {
    display: flex;
    gap: 0.6rem;
    padding: 0.35rem 0.5rem;
    border-radius: 7px;

    &:hover {
      background: var(--hover);
    }
    &[aria-selected="true"] {
      background: var(--selected);
    }
    & time {
      font-variant-numeric: tabular-nums;
    }
    & span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: color-mix(in oklab, var(--muted) 60%, var(--text));
      font-size: 0.8125rem;
      line-height: 1.6;
    }
  }

  .waiting {
    display: grid;
    gap: 0.9rem;
    padding: 1.75rem 1.25rem;

    & div {
      height: 0.85rem;
    }
  }

  .nothing {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 0.75rem;
    height: 100%;
    padding: 2rem;
    text-align: center;
    color: var(--muted);
  }

  /* Page étroite : la liste passe au-dessus du texte. */
  @container (width < 38rem) {
    .body {
      grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
    }
    .timeline {
      order: -1;
      max-height: 7.5rem;
      border-left: 0;
      border-bottom: 1px solid var(--line);
    }
  }
</style>
