<script lang="ts">
  import { ChevronDown, ChevronUp, X } from "@lucide/svelte";
  import { untrack } from "svelte";

  import { keymap } from "../lib/keymap.svelte";
  import type { Search } from "../lib/passages";
  import { ui } from "../lib/ui.svelte";
  import { t } from "../lib/lang";

  let { note }: { note: string } = $props();

  const find = $derived(ui.find?.note === note ? ui.find : null);
  /** Recherche déjà montrée : si la note se recharge, on ne la fait pas défiler une seconde fois. */
  let shown: Search | null = null;

  $effect(() => {
    const { editor } = ui;
    const search = find;
    untrack(() => {
      if (!editor) return;
      const again = search === shown;
      editor.find(search, again ? ui.found.current : undefined);
      shown = search;
      if (search && !again) editor.showFound(0);
    });
  });

  function close() {
    ui.editor?.focusFound();
    ui.find = null;
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Enter") ui.editor?.showFound(event.shiftKey ? -1 : 1);
    else if (event.key === "Escape") close();
    else return;
    event.preventDefault();
  }
</script>

<!-- Venue de la liste sans que le texte réponde (titre, tag) : rien à montrer. -->
{#if find && (!find.words || ui.found.total)}
  {const { total, current } = $derived(ui.found)}
  <div class="find" role="search" aria-label={t("Dans la note", "In the note")}>
    <input
      id="find"
      class="field"
      type="text"
      placeholder={t("Chercher dans la note", "Find in the note")}
      aria-label={t("Chercher dans la note", "Find in the note")}
      value={find.query}
      oninput={(event) => (ui.find = { note, query: event.currentTarget.value, words: false })}
      {onkeydown}
    />
    <span role="status">{!find.query.trim() ? "" : total ? t(`${current + 1} sur ${total}`, `${current + 1} of ${total}`) : t("Aucun passage", "No match")}</span>
    <button class="button icon" title={keymap.tip(t("Précédent", "Previous"), "find.previous")} aria-label={t("Passage précédent", "Previous match")} disabled={!total} onclick={() => ui.editor?.showFound(-1)}>
      <ChevronUp size={16} />
    </button>
    <button class="button icon" title={t("Suivant (Entrée)", "Next (Enter)")} aria-label={t("Passage suivant", "Next match")} disabled={!total} onclick={() => ui.editor?.showFound(1)}>
      <ChevronDown size={16} />
    </button>
    <button class="button icon" title={keymap.tip(t("Fermer", "Close"), "close")} aria-label={t("Fermer la recherche", "Close the search")} onclick={close}><X size={16} /></button>
  </div>
{/if}

<style>
  .find {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.35rem calc(1rem + var(--gutter, 0px));
    border-bottom: 1px solid var(--line);
    background: var(--panel);
  }

  .field {
    flex: 0 1 18rem;
    min-width: 0;
  }

  span {
    flex: 1;
    padding-left: 0.5rem;
    white-space: nowrap;
    color: var(--muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }
</style>
