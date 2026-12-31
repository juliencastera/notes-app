<script lang="ts">
  import { onMount } from "svelte";

  import { autoColor } from "../lib/colors.svelte";
  import { ICONS, labelOf } from "../lib/icons";
  import { emojiIn } from "../lib/notebooks";
  import { fold, store } from "../lib/store.svelte";
  import type { Notebook } from "../lib/types";
  import Colors from "./Colors.svelte";
  import NotebookMark from "./NotebookMark.svelte";
  import { t } from "../lib/lang";

  let { notebook, row, onclose }: { notebook: Notebook; row: HTMLElement; onclose: () => void } = $props();

  const COLUMNS = 8;
  /** L'icône d'office n'a pas de nom : elle ne laisse rien dans la fiche. */
  const PLAIN = [null, t("Carnet, ordinaire, aucune", "Notebook, plain, none")] as const;
  const all = [PLAIN, ...ICONS.map(([name, , words]) => [name, words] as const)];
  const windows = navigator.userAgent.includes("Windows");

  let panel = $state<HTMLElement>();
  let query = $state("");
  let position = $state({ left: 0, top: 0 });
  const found = $derived(all.filter(([, words]) => fold(words).includes(fold(query.trim()))));
  const emoji = $derived((notebook.icon && emojiIn(notebook.icon)) ?? "");
  /** Une seule icône reçoit Tab ; les flèches font le reste. */
  const stop = $derived(Math.max(0, found.findIndex(([name]) => name === notebook.icon)));

  const setIcon = (icon: string | null) => store.editNotebooks([[notebook.slug, { icon }]]);

  onMount(() => {
    // À droite du carnet, pour le voir changer.
    const anchor = row.getBoundingClientRect();
    const { width, height } = panel!.getBoundingClientRect();
    position = {
      left: Math.max(8, Math.min(anchor.right + 6, innerWidth - width - 8)),
      top: Math.max(8, Math.min(anchor.top, innerHeight - height - 8)),
    };
  });

  function close() {
    // Avant de fermer : ensuite, `row` n'existe plus.
    row.querySelector("button")?.focus();
    onclose();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
  }

  function browse(event: KeyboardEvent & { currentTarget: HTMLElement }) {
    const icons = [...event.currentTarget.querySelectorAll("button")];
    const at = icons.indexOf(document.activeElement as HTMLButtonElement);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[event.key];
    if (!step) return;
    event.preventDefault();
    icons[at + step]?.focus();
  }
</script>

<svelte:window
  onpointerdown={({ target }) => !panel?.contains(target as Node) && onclose()}
  onresize={onclose}
/>

<!-- Échap vaut pour tout le panneau. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="popup"
  role="dialog"
  tabindex="-1"
  aria-label={t(`Icône et couleur de « ${notebook.title} »`, `Icon and color of “${notebook.title}”`)}
  bind:this={panel}
  style:left="{position.left}px"
  style:top="{position.top}px"
  {onkeydown}
>
  <input
    class="field"
    type="search"
    aria-label={t("Chercher une icône", "Search for an icon")}
    placeholder={t("Chercher une icône", "Search for an icon")}
    {@attach (input) => input.focus({ preventScroll: true })}
    bind:value={query}
    onkeydown={(event) => {
      if (event.key === "Enter" && query.trim() && found[0]) setIcon(found[0][0]);
    }}
  />
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="icons" style:--columns={COLUMNS} onkeydown={browse}>
    {#each found as [name, words], index (name)}
      <button
        type="button"
        tabindex={index === stop ? 0 : -1}
        title={labelOf(words)}
        aria-label={labelOf(words)}
        aria-pressed={notebook.icon === name}
        onclick={() => setIcon(name)}
      >
        <NotebookMark notebook={{ ...notebook, icon: name }} />
      </button>
    {:else}
      <p>{t(`Aucune icône pour « ${query.trim()} »`, `No icon for “${query.trim()}”`)}</p>
    {/each}
  </div>
  <label class="line">
    <span>{t("Ou un emoji", "Or an emoji")}{#if windows}<small>{t("Win + ; pour les choisir", "Win + . to pick one")}</small>{/if}</span>
    <input
      class="field emoji"
      value={emoji}
      autocomplete="off"
      oninput={({ currentTarget }) => {
        const typed = emojiIn(currentTarget.value);
        currentTarget.value = typed ?? "";
        if (typed || emoji) setIcon(typed);
      }}
    />
  </label>
  <div class="line">
    <span>{t("Couleur", "Color")}</span>
    {#if emoji}
      <small>{t("Un emoji garde les siennes", "An emoji keeps its own colors")}</small>
    {:else}
      <Colors
        name="notebook-color"
        auto={autoColor(notebook.slug)}
        value={notebook.color ?? ""}
        onchange={(color) => store.editNotebooks([[notebook.slug, { color: color || null }]])}
      />
    {/if}
  </div>
</div>

<style>
  .popup {
    z-index: 20;
    display: grid;
    gap: 0.6rem;
    padding: 0.7rem;
    outline: none;
  }

  .icons {
    display: grid;
    grid-template-columns: repeat(var(--columns), 2rem);
    align-content: start;
    /* Hauteur de toutes les rangées : le panneau ne bouge pas pendant la recherche. */
    height: 14rem;

    & button {
      display: grid;
      place-items: center;
      height: 2rem;
      border: 0;
      border-radius: 6px;
      outline-offset: -2px;
      background: none;

      &:hover {
        background: var(--hover);
      }
      &[aria-pressed="true"] {
        background: var(--selected);
      }
    }
  }

  p {
    grid-column: 1 / -1;
    padding: 0.4rem 0.2rem;
    color: var(--muted);
  }

  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 2.4rem;
    padding-top: 0.6rem;
    border-top: 1px solid var(--line);
  }

  small {
    display: block;
    color: var(--muted);
    font-size: 0.75rem;
  }

  .emoji {
    width: 3rem;
    padding: 0;
    text-align: center;
    font-family: "Segoe UI Emoji", "Noto Color Emoji", var(--sans);
  }
</style>
