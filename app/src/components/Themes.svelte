<script lang="ts">
  import { theme } from "../lib/theme.svelte";
  import { THEMES } from "../lib/themes";
  import { t } from "../lib/lang";

  const SIDES = [
    ["light", t("Clairs", "Light"), t("Quand l'ordinateur est en clair", "When the computer is in light mode")],
    ["dark", t("Sombres", "Dark"), t("Quand l'ordinateur est en sombre", "When the computer is in dark mode")],
  ] as const;

  const system = $derived(theme.choice === "system");
</script>

<label class="follow">
  <input type="checkbox" checked={system} onchange={(event) => theme.follow(event.currentTarget.checked)} />
  {t("Système : suivre le réglage clair ou sombre de l'ordinateur", "System: follow the computer's light or dark setting")}
</label>

<!-- Un seul choix parmi tous, ou un de chaque côté : les boutons radio se regroupent autrement. -->
{#key system}
  {#each SIDES as [scheme, title, when] (scheme)}
    <fieldset>
      <legend>
        {system ? when : title}{#if system && theme.scheme === scheme}<small>&nbsp;· {t("en ce moment", "right now")}</small>{/if}
      </legend>
      <div class="themes">
        {#each THEMES.filter((other) => other.scheme === scheme) as { id, label } (id)}
          <label class="theme">
            <input
              class="sr-only"
              type="radio"
              name={system ? `theme-${scheme}` : "theme"}
              value={id}
              checked={id === (system ? theme.favourites[scheme] : theme.current)}
              onchange={() => theme.pick(id)}
            />
            <span class="preview" data-theme={id} aria-hidden="true">
              <span class="side"><i></i><i class="on"></i><i></i></span>
              <span class="page">
                <b>Aa</b>
                <i class="text"></i>
                <i class="muted"></i>
                <span class="dots"><i></i><i></i><i></i><i></i></span>
              </span>
            </span>
            {label}
          </label>
        {/each}
      </div>
    </fieldset>
  {/each}
{/key}

<style>
  .follow {
    display: flex;
    align-items: center;
    gap: 0.5rem;

    & input {
      flex: none;
      margin: 0;
    }
  }

  fieldset {
    min-width: 0;
    margin: 0.25rem 0 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0 0 0.35rem;
    color: var(--muted);
    font-size: 0.8125rem;
  }

  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
    gap: 0.6rem;
  }

  .theme {
    /* Lues ici, dans le thème affiché : l'aperçu, lui, porte les couleurs du sien. */
    --edge: var(--control);
    --chosen: var(--accent);
    --focused: var(--text);
    position: relative;
    display: grid;
    gap: 0.3rem;
    font-size: 0.8125rem;

    &:has(:checked) {
      font-weight: 600;
    }
    &:hover .preview {
      border-color: var(--focused);
    }
    &:has(:checked) .preview {
      outline: 2px solid var(--chosen);
      outline-offset: 2px;
    }
    &:has(:focus-visible) .preview {
      outline: 3px solid var(--focused);
      outline-offset: 2px;
    }
  }

  .preview {
    display: grid;
    grid-template-columns: 1.9rem 1fr;
    height: 4.25rem;
    overflow: hidden;
    border: 1px solid var(--edge);
    border-radius: 7px;

    & i {
      display: block;
      height: 3px;
      border-radius: 2px;
    }
  }

  .side {
    display: grid;
    align-content: start;
    gap: 3px;
    padding: 0.45rem 0.3rem;
    background: var(--side);

    & i {
      height: 7px;
      background: linear-gradient(var(--muted), var(--muted)) 3px 50% / 55% 2px no-repeat;
    }
    & .on {
      background-color: var(--selected);
    }
  }

  .page {
    display: grid;
    align-content: start;
    gap: 5px;
    padding: 0.3rem 0.5rem;
    background: var(--page);

    & b {
      color: var(--heading);
      font-size: 0.875rem;
      line-height: 1.2;
    }
    & .text {
      width: 90%;
      background: var(--text);
    }
    & .muted {
      width: 60%;
      background: var(--muted);
    }
  }

  .dots {
    display: flex;
    gap: 4px;
    margin-top: 1px;

    & i {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
    }
    & i:nth-child(2) {
      background: var(--success);
    }
    & i:nth-child(3) {
      background: var(--warning);
    }
    & i:nth-child(4) {
      background: var(--danger);
    }
  }
</style>
