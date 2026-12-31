<script lang="ts">
  import { Search, X } from "@lucide/svelte";

  import { keymap } from "../lib/keymap.svelte";
  import { allKeys, CATEGORIES, PLACES, SHORTCUTS, type Shortcut, written } from "../lib/shortcuts";
  import { fold } from "../lib/store.svelte";
  import { ui } from "../lib/ui.svelte";
  import Keys from "./Keys.svelte";
  import { t } from "../lib/lang";

  let dialog = $state<HTMLDialogElement>();
  let query = $state("");

  const every: readonly Shortcut[] = SHORTCUTS;
  const daily = every.filter(({ why }) => why);

  const groups = $derived.by(() => {
    const words = fold(query.trim()).split(/\s+/);
    const found = every.filter((shortcut) => {
      const text = fold([shortcut.label, CATEGORIES[shortcut.category], ...allKeys(shortcut, keymap.keys).map(written)].join(" "));
      return words.every((word) => text.includes(word));
    });
    return Object.entries(CATEGORIES).map(([id, name]) => ({ name, shortcuts: found.filter(({ category }) => category === id) })).filter(
      ({ shortcuts }) => shortcuts.length,
    );
  });

  $effect(() => {
    if (ui.guide) dialog?.showModal();
    else dialog?.close();
  });
</script>

{#snippet keys(shortcut: Shortcut)}
  {const combos = $derived(allKeys(shortcut, keymap.keys))}
  <span class="combos">
    {#each combos as combo (combo)}<Keys {combo} />{:else}<small>{t("Sans raccourci", "No shortcut")}</small>{/each}
  </span>
{/snippet}

<dialog
  bind:this={dialog}
  aria-labelledby="guide-title"
  onclose={() => {
    ui.guide = false;
    query = "";
  }}
  onclick={(event) => event.target === dialog && dialog?.close()}
>
  {#if ui.guide}
    <div class="box">
      <header>
        <h1 id="guide-title">{t("Guide des raccourcis", "Keyboard shortcuts")}</h1>
        <button class="button icon" title={keymap.tip(t("Fermer", "Close"), "close")} aria-label={t("Fermer le guide", "Close the guide")} onclick={() => dialog?.close()}>
          <X size={16} />
        </button>
      </header>
      <div class="find">
        <Search size={15} />
        <!-- svelte-ignore a11y_autofocus -->
        <input autofocus class="field" aria-label={t("Rechercher un raccourci", "Search for a shortcut")} placeholder={t("Rechercher dans tous les raccourcis", "Search all shortcuts")} bind:value={query} />
      </div>
      <div class="scroll">
        {#if !query.trim()}
          <section aria-labelledby="guide-daily">
            <h2 id="guide-daily">{t("Au quotidien", "Every day")}</h2>
            <ul class="daily">
              {#each daily as shortcut (shortcut.id)}
                <li>
                  <div class="what"><strong>{shortcut.label}</strong>{@render keys(shortcut)}</div>
                  <p>{shortcut.why}</p>
                </li>
              {/each}
            </ul>
          </section>
        {/if}
        {#each groups as { name, shortcuts } (name)}
          <section aria-label={name}>
            <h2>{name}</h2>
            <ul class="all">
              {#each shortcuts as shortcut (shortcut.id)}
                <li>
                  <span>
                    {shortcut.label}{#if shortcut.context !== "global"}<small>{PLACES[shortcut.context]}</small>{/if}
                  </span>
                  {@render keys(shortcut)}
                </li>
              {/each}
            </ul>
          </section>
        {:else}
          <p class="none">{t(`Aucun raccourci ne correspond à « ${query} ».`, `No shortcut matches “${query}”.`)}</p>
        {/each}
      </div>
      <footer>
        <button
          class="button strong"
          onclick={() => {
            dialog?.close();
            ui.shortcuts = true;
          }}>{t("Personnaliser les raccourcis", "Customize shortcuts")}</button
        >
      </footer>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(29rem, 94vw);
    height: calc(100dvh - 1.5rem);
    max-height: none;
    margin: 0.75rem 0.75rem 0.75rem auto;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    color: var(--text);
    background: var(--raised);
    box-shadow: var(--shadow);
    transition: translate 200ms var(--ease);

    &::backdrop {
      background: var(--scrim);
    }
  }

  @starting-style {
    dialog[open] {
      translate: 1.5rem 0;
    }
  }

  .box {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    height: 100%;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.9rem 0.9rem 0.6rem 1.25rem;
  }

  h1 {
    font-size: 1.0625rem;
    font-weight: 650;
  }

  h2 {
    margin-bottom: 0.35rem;
    font-size: 0.875rem;
    font-weight: 650;
  }

  .scroll {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    overflow-y: auto;
    padding: 0.9rem 1.25rem 1.25rem;
    overscroll-behavior: contain;
  }

  ul {
    list-style: none;
  }

  .daily li {
    padding: 0.65rem 0;

    & + li {
      border-top: 1px solid var(--line);
    }
  }

  .what {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  strong {
    font-weight: 600;
  }

  p {
    max-width: 23rem;
    margin-top: 0.2rem;
    color: color-mix(in oklab, var(--muted) 85%, var(--text));
    text-wrap: pretty;
  }

  .find {
    display: grid;
    align-items: center;
    padding: 0 1.25rem 0.75rem;
    border-bottom: 1px solid var(--line);

    & > :global(*) {
      grid-area: 1 / 1;
    }
    & > :global(svg) {
      margin-left: 0.6rem;
      color: var(--muted);
      pointer-events: none;
      z-index: 1;
    }
    & input {
      width: 100%;
      height: 2.1rem;
      padding-left: 2rem;
    }
  }

  .all li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    min-height: 2.1rem;
    padding: 0.2rem 0;
  }

  small {
    color: var(--muted);
    font-size: 0.8125rem;

    span > & {
      display: block;
    }
  }

  .combos {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.3rem 0.6rem;
  }

  footer {
    display: flex;
    padding: 0.6rem 0.65rem;
    border-top: 1px solid var(--line);
  }

  .strong {
    color: var(--accent);
    font-weight: 600;
  }
</style>
