<script lang="ts">
  import { COLORS } from "../lib/store.svelte";

  interface Props {
    value: string;
    name: string;
    /** Nom du choix « sans couleur », rendu par une chaîne vide. */
    none?: string;
    onchange: (color: string) => void;
  }
  let { value, name, none, onchange }: Props = $props();
</script>

<div class="colors" role="radiogroup" aria-label="Couleur">
  {#if none}
    <label title={none} class="none">
      <input type="radio" {name} value="" checked={!value} onchange={() => onchange("")} />
      <span class="sr-only">{none}</span>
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
    gap: 0.15rem;
  }

  .none {
    --profile: var(--muted);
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

    &:checked {
      outline: 2px solid var(--profile);
    }
    &:focus-visible {
      outline: 2px solid var(--text);
    }
  }
</style>
