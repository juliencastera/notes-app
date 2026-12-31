<script lang="ts">
  import { ArrowLeft } from "@lucide/svelte";

  import { api } from "../lib/api";
  import { shortDate } from "../lib/dates";
  import { assemble, type Choice, compare, compareWords, type Piece } from "../lib/diff";
  import { keymap } from "../lib/keymap.svelte";
  import { originOf, store, titleOf } from "../lib/store.svelte";
  import { inWords } from "../lib/tokens";
  import type { Note } from "../lib/types";
  import Hint from "./Hint.svelte";
  import Words from "./Words.svelte";
  import { t } from "../lib/lang";

  let { id }: { id: string } = $props();

  /** `binned` : l'original est dans la corbeille, il n'y a plus deux versions à réunir. */
  let pair = $state.raw<{ copy: Note; original: Note | null; binned: boolean } | null>(null);
  let choices = $state<Choice[]>([]);

  type Row =
    | { kind: "same"; lines: string[] }
    | { kind: "choice"; index: number; label: string; theirs: string; ours: string; both: boolean };

  $effect(() => {
    void load(id);
  });

  async function load(copyId: string) {
    try {
      // Les deux versions telles qu'écrites, dernières frappes comprises.
      await store.flushAll();
      const copy = await api.readNote(copyId);
      const original = await api.readNote(copy.meta.conflict_of ?? "").catch(() => null);
      const binned = Boolean(original?.meta.deleted);
      if (id === copyId) pair = { copy, original: binned ? null : original, binned };
    } catch (error) {
      store.comparing = null;
      store.fail(t("Comparaison impossible", "Couldn't compare"), error);
    }
  }

  const body = $derived(pair?.original ? compare(pair.original.body, pair.copy.body) : []);

  /** Le titre et le carnet se choisissent comme les passages, avant eux. */
  const fields = $derived.by(() => {
    if (!pair?.original) return [];
    const { copy, original } = pair;
    const name = (slug?: string | null) =>
      store.notebooks.find((notebook) => notebook.slug === slug)?.title ?? slug ?? t("Aucun carnet", "No notebook");
    return [
      { label: t("Titre", "Title"), theirs: original.meta.title, ours: titleOf(copy) },
      { label: t("Carnet", "Notebook"), theirs: name(original.meta.notebook), ours: name(copy.meta.notebook) },
    ].filter(({ theirs, ours }) => theirs !== ours);
  });

  const rows = $derived.by((): Row[] => {
    const rows: Row[] = fields.map((field, index) => ({ kind: "choice", index, both: false, ...field }));
    let index = fields.length;
    for (const piece of body) {
      if ("same" in piece) rows.push({ kind: "same", lines: piece.same.replace(/^\n+|\n+$/g, "").split("\n") });
      else rows.push({ kind: "choice", index: index++, label: "Passage", both: !!piece.theirs && !!piece.ours, ...piece });
    }
    return rows;
  });

  const total = $derived(rows.filter((row) => row.kind === "choice").length);
  const left = $derived(total - Array.from({ length: total }, (_, i) => choices[i]).filter(Boolean).length);
  const passages = $derived(total - fields.length);

  function finish() {
    if (!pair?.original || left) return;
    const { copy, original } = pair;
    const chosen = (label: string) => choices[fields.findIndex((field) => field.label === label)];
    const tags = [...new Set([...(original.meta.tags ?? []), ...(copy.meta.tags ?? [])])];
    void store.settle(original, copy, {
      meta: {
        ...original.meta,
        title: chosen(t("Titre", "Title")) === "ours" ? titleOf(copy) : original.meta.title,
        notebook: chosen(t("Carnet", "Notebook")) === "ours" ? copy.meta.notebook : original.meta.notebook,
        tags,
      },
      body: assemble(body, choices.slice(fields.length)),
    });
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Escape") store.comparing = null;
    else if (keymap.is(event, "compare.finish")) finish();
    else return;
    event.preventDefault();
  }

  const words = (row: { theirs: string; ours: string }): Piece[] =>
    row.theirs && row.ours ? compareWords(inWords(row.theirs), inWords(row.ours)) : [];
</script>

<svelte:window {onkeydown} />

{#snippet version(row: Extract<Row, { kind: "choice" }>, side: "theirs" | "ours", name: string)}
  <label class={["version", { dropped: choices[row.index] && ![side, "both"].includes(choices[row.index]!) }]}>
    <span class="pick">
      <input type="radio" name="choice-{row.index}" value={side} bind:group={choices[row.index]} />{name}
    </span>
    {#if row[side]}
      <span class="text">
        {#each words(row) as piece, i (i)}{#if "same" in piece}<Words text={piece.same} />{:else if piece[side]}<mark><Words text={piece[side]} /></mark
            >{/if}{:else}<Words text={inWords(row[side])} />{/each}
      </span>
    {:else}
      <span class="text absent">{t("Rien à cet endroit", "Nothing here")}</span>
    {/if}
  </label>
{/snippet}

<main>
  <header>
    <button class="button icon" title={keymap.tip(t("Revenir à la note", "Back to the note"), "close")} aria-label={t("Revenir à la note", "Back to the note")} onclick={() => (store.comparing = null)}>
      <ArrowLeft size={16} />
    </button>
    <h1>{pair ? titleOf(pair.copy) : (store.notes?.find((note) => note.id === id)?.title ?? "")}</h1>
    {#if pair}
      <button class="button" onclick={() => pair && store.keepBoth(pair.copy)}>
        {pair.original ? t("Garder deux notes", "Keep two notes") : t("En faire une note normale", "Make it a regular note")}
      </button>
      {#if pair.original}
        <button class="button primary" disabled={left > 0} onclick={finish}>{t("Réunir", "Merge")}<Hint id="compare.finish" /></button>
      {/if}
    {/if}
  </header>

  <div class="scroll">
    {#if !pair}
      <div class="waiting" aria-busy="true" aria-label={t("Chargement des deux versions", "Loading both versions")}>
        {#each [90, 70, 82, 60] as width (width)}<div class="skeleton" style:width="{width}%"></div>{/each}
      </div>
    {:else if !pair.original}
      <p class="lead">
        {pair.binned
          ? t("La note d'origine est dans la corbeille. Tu peux garder cette version, ou restaurer l'autre pour les comparer.", "The original note is in the trash. You can keep this version, or restore the other one to compare them.")
          : t("La note d'origine n'existe plus : il ne reste que cette version.", "The original note no longer exists: this version is the only one left.")}
      </p>
    {:else}
      <div class="lead">
        <p role="status">
          {#if total === 0}{t("Les deux versions disent la même chose : tu peux les réunir.", "Both versions say the same thing: you can merge them.")}
          {:else if left === 0}{t("Tout est choisi : tu peux réunir les deux versions.", "Everything is chosen: you can merge both versions.")}
          {:else if left === 1}{t("Il reste un choix à faire.", "One choice left to make.")}
          {:else}{t(`Il reste ${left} choix à faire.`, `${left} choices left to make.`)}{/if}
        </p>
        {#if total > 1}
          <span>
            <button class="button" onclick={() => (choices = Array(total).fill("theirs"))}>{t("Tout d'origine", "All from the original")}</button>
            <button class="button" onclick={() => (choices = Array(total).fill("ours"))}>{t("Tout de la copie", "All from the copy")}</button>
          </span>
        {/if}
      </div>
      {const theirs = $derived(t(`Version d'origine, ${shortDate(pair.original.meta.updated)}`, `Original version, ${shortDate(pair.original.meta.updated)}`))}
      {const from = $derived(originOf(pair.copy))}
      {const ours = $derived(`${from ? t(`Copie de ${from}`, `Copy from ${from}`) : t("Copie", "Copy")}, ${shortDate(pair.copy.meta.updated)}`)}
      {#each rows as row, position (position)}
        {#if row.kind === "same"}
          {#if row.lines.length > 5}
            <details>
              <summary>{t(`${row.lines.length} lignes identiques`, `${row.lines.length} identical lines`)}</summary>
              <p class="same"><Words text={inWords(row.lines.join("\n"))} /></p>
            </details>
          {:else if row.lines.some(Boolean)}
            <p class="same"><Words text={inWords(row.lines.join("\n"))} /></p>
          {/if}
        {:else}
          <fieldset>
            <legend>
              {row.label === "Passage" && passages > 1 ? t(`Passage ${row.index - fields.length + 1} sur ${passages}`, `Passage ${row.index - fields.length + 1} of ${passages}`) : row.label}
            </legend>
            <div class="versions">
              {@render version(row, "theirs", theirs)}
              {@render version(row, "ours", ours)}
            </div>
            {#if row.both}
              <label class="both">
                <input type="radio" name="choice-{row.index}" value="both" bind:group={choices[row.index]} />{t("Garder les deux, l'une après l'autre", "Keep both, one after the other")}
              </label>
            {/if}
          </fieldset>
        {/if}
      {/each}
    {/if}
  </div>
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
    align-items: center;
    gap: 0.5rem;
    padding: 0.6rem 1rem;
    border-bottom: 1px solid var(--line);
  }

  h1 {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.25rem;
    font-weight: 650;
  }

  .scroll {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.25rem 2rem;
  }

  .lead {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    min-height: 1.875rem;
    margin-bottom: 0.75rem;
    color: var(--muted);
  }

  .same,
  .text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.55;
  }

  .same {
    padding: 0.35rem 0.75rem;
    color: var(--muted);
    user-select: text;
  }

  summary {
    padding: 0.35rem 0.75rem;
    border-radius: 6px;
    color: var(--muted);
    font-size: 0.8125rem;

    &:hover {
      background: var(--hover);
    }
  }

  fieldset {
    min-width: 0;
    margin: 0.75rem 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0 0 0.35rem;
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .versions {
    display: grid;
    gap: 0.6rem;
  }

  @container (width > 34rem) {
    .versions {
      grid-template-columns: 1fr 1fr;
    }
  }

  .version {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    min-width: 0;
    padding: 0.6rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 8px;

    &:hover {
      background: var(--hover);
    }
    &:has(:checked) {
      border-color: var(--accent);
      background: color-mix(in oklab, var(--selected) 45%, transparent);
    }
    &:has(:focus-visible) {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }
    &.dropped .text {
      color: var(--muted);
      text-decoration: line-through;
      text-decoration-color: color-mix(in oklab, var(--muted) 60%, transparent);
    }
  }

  .pick,
  .both {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8125rem;
  }

  .pick {
    color: var(--muted);

    & input {
      outline: none;
    }
  }

  .both {
    width: fit-content;
    margin-top: 0.5rem;
    padding: 0.2rem 0.75rem;
  }

  input {
    flex: none;
    margin: 0;
  }

  .absent {
    color: var(--muted);
    font-style: italic;
  }

  mark {
    border-radius: 3px;
    color: var(--text);
    background: var(--mark);
  }

  .dropped mark {
    color: inherit;
    background: none;
  }

  .waiting {
    display: grid;
    gap: 0.9rem;

    & div {
      height: 0.85rem;
    }
  }
</style>
