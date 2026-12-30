<script lang="ts">
  import { store } from "../lib/store.svelte";
  import { daysLeft, DURATIONS, GONE, tally } from "../lib/trash";
  import { ui } from "../lib/ui.svelte";

  const id = $props.id();
  // Une durée écrite à la main dans le dépôt reste montrée.
  const choices = $derived(
    DURATIONS.some(([days]) => days === store.trash.days)
      ? DURATIONS
      : [...DURATIONS, [store.trash.days, `après ${store.trash.days} jours`] as const],
  );

  function choose(select: HTMLSelectElement) {
    const days = Number(select.value);
    const { notes, notebooks, days: before } = store.trash;
    const due = ({ deleted }: { deleted?: string | null }) => daysLeft(deleted!, days) === 0;
    const away = tally(notebooks.filter(due).length, notes.filter(due).length);
    if (!away) return store.setTrashDays(days);
    select.value = String(before);
    ui.question = {
      title: "Raccourcir la durée ?",
      text: `Au-delà de cette durée : ${away}. Suppression définitive à la prochaine synchro. ${GONE}`,
      action: "Raccourcir et supprimer",
      run: () => store.setTrashDays(days),
    };
  }
</script>

<div>
  <label for={id}>Effacer automatiquement</label>
  <select {id} class="field" value={String(store.trash.days)} onchange={(event) => choose(event.currentTarget)}>
    {#each choices as [days, label] (days)}<option value={String(days)}>{label}</option>{/each}
  </select>
</div>

<style>
  div {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  label {
    color: color-mix(in oklch, var(--muted) 85%, var(--text));
  }
</style>
