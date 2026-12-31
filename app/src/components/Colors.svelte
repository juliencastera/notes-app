<script lang="ts">
  import { COLORS } from "../lib/colors.svelte";
  import { t } from "../lib/lang";

  interface Props {
    value: string;
    name: string;
    /** La couleur d'office. La choisir rend une chaîne vide. */
    auto?: string;
    onchange: (color: string) => void;
  }
  let { value, name, auto, onchange }: Props = $props();
</script>

<div class="colors" role="radiogroup" aria-label={t("Couleur", "Color")}>
  {#if auto}
    <label title={t("Automatique", "Automatic")} class="auto" data-profile={auto}>
      <input type="radio" {name} value="" checked={!value} onchange={() => onchange("")} />
      <span class="sr-only">{t("Automatique", "Automatic")}</span>
    </label>
  {/if}
  {#each COLORS as [color, label] (color)}
    <label title={label} data-profile={color}>
      <input type="radio" {name} value={color} checked={value === color} onchange={() => onchange(color)} />
      <span class="sr-only">{label}</span>
    </label>
  {/each}
</div>

<style>
  .colors {
    display: flex;
    flex-wrap: wrap;
    gap: 0.15rem;
    /* Cinq par rangée. */
    max-width: 9.5rem;
  }

  label {
    display: grid;
    place-items: center;
    width: 1.75rem;
    height: 1.75rem;
  }

  input {
    appearance: none;
    width: 1.15rem;
    height: 1.15rem;
    margin: 0;
    border-radius: 50%;
    background: var(--profile);
    outline-offset: 2px;

    .auto & {
      border: 3px solid var(--profile);
      background: none;
    }
    &:checked {
      outline: 2px solid var(--profile);
    }
    &:focus-visible {
      outline: 2px solid var(--text);
    }
  }
</style>
