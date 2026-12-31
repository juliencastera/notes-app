<script lang="ts">
  import { ArrowLeft, ChevronDown, ChevronUp, Trash2, Undo2, X } from "@lucide/svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";

  import { resolveImage } from "../lib/assets";
  import { shortDate } from "../lib/dates";
  import { showNote } from "../lib/editor/preview";
  import { keymap } from "../lib/keymap.svelte";
  import { noteIdOf } from "../lib/links";
  import { askErase, restore } from "../lib/menus";
  import { nameOf } from "../lib/names";
  import { store } from "../lib/store.svelte";
  import { alone, daysLeft } from "../lib/trash";
  import type { Note, NoteRow } from "../lib/types";
  import Hint from "./Hint.svelte";
  import NotebookMark from "./NotebookMark.svelte";
  import Prose from "./Prose.svelte";
  import Tag from "./Tag.svelte";
  import { t } from "../lib/lang";

  let { row, move, close }: { row: NoteRow; move: (step: 1 | -1) => void; close: () => void } = $props();

  let scroller = $state<HTMLElement>();
  let note = $state.raw<Note | null>(null);
  let problem = $state("");

  const order = $derived(store.bins.flatMap(({ notes }) => notes));
  const at = $derived(order.findIndex(({ id }) => id === row.id));
  const gone = $derived(store.trash.notebooks.find(({ slug }) => slug === row.notebook));
  const notebook = $derived(gone ?? store.notebooks.find(({ slug }) => slug === row.notebook));
  const since = $derived.by(() => {
    const date = shortDate(row.deleted!);
    // Aujourd'hui, c'est une heure.
    return date.includes(":") ? date : t(`le ${date}`, date);
  });
  const until = $derived.by(() => {
    const days = daysLeft(row.deleted!, store.trash.days);
    if (days === null) return "";
    if (!days) return t(", effacée à la prochaine synchro", ", deleted at the next sync");
    return t(`, effacée dans ${days} jour${days > 1 ? "s" : ""}`, `, deleted in ${days} day${days > 1 ? "s" : ""}`);
  });

  const { id, updated } = $derived(row);
  $effect(() => {
    void updated;
    void read(id);
  });

  /** Dernière note demandée : on peut avoir changé de note, ou fermé, avant la réponse. */
  let asked = "";
  $effect(() => () => void (asked = ""));

  async function read(wanted: string) {
    asked = wanted;
    problem = "";
    if (note?.meta.id !== wanted) note = null;
    try {
      const found = await store.readBinned(wanted);
      if (asked !== wanted) return;
      if (note?.meta.id !== wanted) scroller?.scrollTo(0, 0);
      note = found;
    } catch (error) {
      if (asked === wanted) problem = error instanceof Error ? error.message : String(error);
    }
  }

  function openLink(href: string) {
    const target = noteIdOf(href);
    if (target && store.trash.notes.some((other) => other.id === target)) void store.peek(target);
    else if (target) store.select(target);
    else if (/^(https?:|mailto:)/i.test(href)) void openUrl(href).catch((error: unknown) => store.fail(t("Lien", "Link"), error));
    else store.say(t("Ce lien ne mène ni à une note ni au web", "This link leads neither to a note nor to the web"), "error");
  }

  export function focus(): void {
    scroller?.focus();
  }
</script>

<section aria-label={t(`Aperçu de ${nameOf(row)}`, `Preview of ${nameOf(row)}`)}>
  <header>
    <button class="button icon back" title={keymap.tip(t("Revenir à la corbeille", "Back to the trash"), "close")} aria-label={t("Revenir à la corbeille", "Back to the trash")} onclick={close}>
      <ArrowLeft size={16} />
    </button>
    <h2>{nameOf(row)}</h2>
    <button class="button icon" title={keymap.tip(t("Note précédente", "Previous note"), "trash.previous")} aria-label={t("Note précédente", "Previous note")} disabled={at <= 0} onclick={() => move(-1)}>
      <ChevronUp size={16} />
    </button>
    <button
      class="button icon"
      title={keymap.tip(t("Note suivante", "Next note"), "trash.next")}
      aria-label={t("Note suivante", "Next note")}
      disabled={at < 0 || at === order.length - 1}
      onclick={() => move(1)}
    >
      <ChevronDown size={16} />
    </button>
    <button class="button icon shut" title={keymap.tip(t("Fermer l'aperçu", "Close the preview"), "close")} aria-label={t("Fermer l'aperçu", "Close the preview")} onclick={close}>
      <X size={16} />
    </button>
  </header>
  {#if notebook || row.tags.length}
    <div class="meta">
      {#if notebook}<span class="notebook"><NotebookMark {notebook} />{notebook.title}</span>{/if}
      {#each row.tags as tag (tag)}<Tag name={tag} />{/each}
    </div>
  {/if}
  <div class="band">
    <p>
      {t(`Dans la corbeille depuis ${since}${until}. Lecture seule.`, `In the trash since ${since}${until}. Read-only.`)}
      {#if gone}{t(`Son carnet « ${gone.title} » reviendra avec elle.`, `Its notebook “${gone.title}” will come back with it.`)}{/if}
    </p>
    <div>
      <button class="button" onclick={() => askErase([alone(row)])}>
        <Trash2 size={15} />{t("Supprimer définitivement", "Delete permanently")}<Hint id="trash.erase" />
      </button>
      <button class="button primary" onclick={() => restore(alone(row))}><Undo2 size={15} />{t("Restaurer", "Restore")}<Hint id="trash.restore" /></button>
    </div>
  </div>
  <!-- Le texte défile au clavier : c'est lui qui prend le focus. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div class="scroll" role="region" aria-label={t("Texte de la note", "Note text")} tabindex="0" bind:this={scroller}>
    {#if problem}
      <p class="problem">{t(`Cette note ne s'affiche pas : ${problem}. Tu peux quand même la restaurer.`, `This note can't be shown: ${problem}. You can still restore it.`)}</p>
    {:else if note?.meta.id === row.id}
      {#if note.body.trim()}
        {const body = $derived(note.body)}
        <Prose {@attach (host: HTMLElement) => showNote(host, body, resolveImage, openLink)} />
      {:else}
        <p class="problem">{t("Cette note est vide.", "This note is empty.")}</p>
      {/if}
    {:else}
      <div class="waiting" aria-busy="true" aria-label={t("Chargement de la note", "Loading the note")}>
        {#each [38, 94, 88, 61] as width (width)}<div class="skeleton" style:width="{width}%"></div>{/each}
      </div>
    {/if}
  </div>
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  header {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.6rem 1rem 0.2rem 1.25rem;
  }

  h2 {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 1.25rem;
    font-weight: 650;
    line-height: 2.25rem;
    user-select: text;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    padding: 0 1.25rem 0.5rem;
    color: var(--muted);
    font-size: 0.8125rem;
  }

  .notebook {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .band {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem 1rem;
    padding: 0.45rem 1rem 0.45rem 1.25rem;
    border-block: 1px solid var(--line);
    background: var(--panel);

    & p {
      flex: 1 1 16rem;
      text-wrap: pretty;
    }
    & div {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
  }

  .scroll {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  .problem {
    max-width: 34rem;
    padding: 1.25rem;
    color: var(--muted);
  }

  .waiting {
    display: grid;
    align-content: start;
    gap: 0.9rem;
    max-width: 46rem;
    padding: 1.75rem 1.25rem;
    animation: appear 0s 80ms both;

    & div {
      height: 0.85rem;
    }
  }

  @keyframes appear {
    from {
      visibility: hidden;
    }
  }

  .back {
    display: none;
  }

  /* L'aperçu a pris la place de la liste. */
  @container trash (width < 46rem) {
    header {
      padding-left: 0.6rem;
    }
    .back {
      display: inline-flex;
    }
    .shut {
      display: none;
    }
  }
</style>
