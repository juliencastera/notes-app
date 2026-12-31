<script lang="ts">
  import { store } from "../lib/store.svelte";
  import { daysLeft, DURATIONS, GONE, tally } from "../lib/trash";
  import { ui } from "../lib/ui.svelte";
  import { t } from "../lib/lang";

  const id = $props.id();
  // Une durée écrite à la main dans le dépôt reste montrée.
  const choices = $derived(
    DURATIONS.some(([days]) => days === store.trash.days)
      ? DURATIONS
      : [...DURATIONS, [store.trash.days, t(`après ${store.trash.days} jours`, `after ${store.trash.days} days`)] as const],
  );

  function choose(select: HTMLSelectElement) {
    const days = Number(select.value);
    const { notes, notebooks, days: before } = store.trash;
    const due = ({ deleted }: { deleted?: string | null }) => daysLeft(deleted!, days) === 0;
    const away = tally(notebooks.filter(due).length, notes.filter(due).length);
    if (!away) return store.setTrashDays(days);
    select.value = String(before);
    ui.question = {
      title: t("Raccourcir la durée ?", "Shorten the time?"),
      text: t(`Au-delà de cette durée : ${away}. Suppression définitive à la prochaine synchro. ${GONE}`, `Already past this limit: ${away}. Deleted permanently at the next sync. ${GONE}`),
      action: t("Raccourcir et supprimer", "Shorten and delete"),
      run: () => store.setTrashDays(days),
    };
  }
</script>

<div>
  <label for={id}>{t("Effacer automatiquement", "Delete automatically")}</label>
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
    color: color-mix(in oklab, var(--muted) 85%, var(--text));
  }
</style>
