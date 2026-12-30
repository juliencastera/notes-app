<script lang="ts">
  import { onMount } from "svelte";

  import type { NoteEditor } from "../lib/editor/types";
  import { server } from "../lib/server.svelte";
  import { formatDue, localMinute, tokenLabel } from "../lib/tokens";
  import { ui } from "../lib/ui.svelte";

  let { editor }: { editor: NoteEditor } = $props();

  // svelte-ignore state_referenced_locally
  const initial = editor.tokens();
  let day = $state(initial.due?.slice(0, 10) ?? "");
  let time = $state(initial.due?.slice(11) ?? "");
  const delay = initial.remind ?? "-0m";
  let remind = $state(delay);
  let priority = $state(initial.priority ?? "");
  let panel = $state<HTMLElement>();
  let position = $state({ left: 0, top: 0 });

  const choices = [
    ["-0m", "À l'heure"],
    ["-15m", "15 min"],
    ["-30m", "30 min"],
    ["-1h", "1 h"],
    ["-1d", "1 jour"],
  ];
  // Un délai écrit à la main, ou par une ancienne version, reste proposé.
  if (!choices.some(([value]) => value === delay)) {
    choices.push([delay, tokenLabel({ kind: "remind", value: delay }).replace(/^rappel | avant$/g, "")]);
  }

  // À la minute suivante : « dans 15 min » ne doit pas sonner au bout de 14.
  const soon = [15, 30, 60, 120].map((minutes) => {
    const date = new Date(Math.ceil(Date.now() / 60_000 + minutes) * 60_000);
    return [minutes < 60 ? `${minutes} min` : `${minutes / 60} h`, localMinute(date)] as const;
  });

  const presets = (() => {
    const now = new Date();
    const at = (days: number, hour: number) =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
    const monday = ((8 - now.getDay()) % 7 || 7) as number;
    return [
      now.getHours() < 18 ? ["Ce soir", at(0, 18)] : null,
      ["Demain matin", at(1, 9)],
      ["Lundi matin", at(monday, 9)],
    ].filter((preset): preset is [string, Date] => preset !== null);
  })();

  function apply(due: string | null, alert = remind) {
    ui.reminder = false;
    editor.setTokens({ due, remind: due ? alert : null, priority: priority || null });
  }

  /** Un choix rapide donne l'heure de l'alerte elle-même, quel que soit le délai réglé plus bas. */
  const quick = (due: string) => apply(due, "-0m");

  function submit(event: Event) {
    event.preventDefault();
    apply(day ? (time ? `${day}T${time}` : day) : null);
  }

  function close(returnFocus: boolean) {
    ui.reminder = false;
    if (returnFocus) editor.focus();
  }

  onMount(() => {
    const anchor = document.querySelector("#reminder-button")!.getBoundingClientRect();
    const box = panel!.getBoundingClientRect();
    position = {
      left: Math.max(8, Math.min(anchor.left, innerWidth - box.width - 8)),
      top: Math.max(8, Math.min(anchor.bottom + 6, innerHeight - box.height - 8)),
    };
    panel!.querySelector<HTMLElement>("button")!.focus();
  });
</script>

<svelte:window
  onpointerdown={(event) => {
    const target = event.target as HTMLElement;
    if (!panel?.contains(target) && !target.closest("#reminder-button, .chip")) close(false);
  }}
/>

<!-- Échap se traite ici : le formulaire entier est la fenêtre. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form
  class="popup"
  aria-label="Échéance et rappel"
  bind:this={panel}
  style:left="{position.left}px"
  style:top="{position.top}px"
  onsubmit={submit}
  onkeydown={(event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    close(true);
  }}
>
  <div class="soon" role="group" aria-labelledby="soon-title">
    <span id="soon-title">Me rappeler dans</span>
    {#each soon as [label, due] (label)}
      <button type="button" class="button" onclick={() => quick(due)}>
        {label}<small>{due.slice(11)}</small>
      </button>
    {/each}
  </div>
  <div class="presets">
    {#each presets as [label, date] (label)}
      <button type="button" class="button" onclick={() => quick(localMinute(date))}>
        {label}<small>{formatDue(localMinute(date))}</small>
      </button>
    {/each}
  </div>
  <div class="grid">
    <label for="due-day">Échéance</label>
    <span>
      <input id="due-day" class="field" type="date" bind:value={day} />
      <input class="field" type="time" aria-label="Heure" bind:value={time} disabled={!day} />
    </span>
    <fieldset disabled={!day}>
      <legend>Prévenir avant l'échéance</legend>
      {#each choices as [value, label] (value)}
        <label><input class="sr-only" type="radio" name="remind" {value} bind:group={remind} />{label}</label>
      {/each}
    </fieldset>
    <label for="due-priority">Priorité</label>
    <select id="due-priority" class="field" bind:value={priority}>
      <option value="">aucune</option>
      <option value="1">1, haute</option>
      <option value="2">2, moyenne</option>
      <option value="3">3, basse</option>
    </select>
  </div>
  <p>
    {server.saved
      ? "L'alerte arrivera sur Telegram, même PC éteint."
      : "L'alerte part du serveur, sur Telegram : elle n'arrivera que s'il est installé."}
  </p>
  <div class="actions">
    {#if initial.due || initial.priority || initial.remind}
      <button
        type="button"
        class="button"
        onclick={() => {
          priority = "";
          apply(null);
        }}>Retirer</button
      >
    {/if}
    <button class="button primary">Appliquer</button>
  </div>
</form>

<style>
  form {
    z-index: 20;
    width: 21.5rem;
    padding: 0.6rem;
  }

  .soon {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.3rem;
    padding: 0 0.4rem;

    & span {
      grid-column: 1 / -1;
      color: var(--muted);
      font-size: 0.8125rem;
    }
    & .button {
      flex-direction: column;
      gap: 0;
      height: 2.75rem;
      background: var(--hover);

      &:hover {
        background: var(--selected);
      }
    }
    & small {
      color: var(--muted);
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }
  }

  fieldset {
    display: flex;
    flex-wrap: wrap;
    grid-column: 1 / -1;
    gap: 0.3rem;
    min-width: 0;
    margin: 0.2rem 0;
    padding: 0;
    border: 0;

    &:disabled {
      opacity: 0.5;
    }
    & legend {
      margin-bottom: 0.3rem;
      padding: 0;
    }
    & label {
      position: relative;
      flex: 1 0 auto;
      padding: 0.25rem 0.4rem;
      border-radius: 6px;
      background: var(--hover);
      text-align: center;

      &:has(:checked) {
        color: var(--on-accent);
        background: var(--accent);
      }
      &:has(:focus-visible) {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
    }
  }

  .presets {
    display: grid;
    gap: 1px;
    margin-top: 0.4rem;

    & .button {
      justify-content: space-between;
    }
    & small {
      color: var(--muted);
      font-size: 0.8125rem;
    }
  }

  .grid {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 0.4rem 0.75rem;
    margin-top: 0.6rem;
    padding: 0.7rem 0.4rem 0;
    border-top: 1px solid var(--line);

    & span {
      display: flex;
      gap: 0.35rem;
    }
    & .field {
      min-width: 0;
      width: 100%;
      background: var(--raised);
    }
    & input[type="time"] {
      width: 6rem;
      flex: none;
    }
  }

  p {
    padding: 0.6rem 0.4rem 0;
    color: var(--muted);
    font-size: 0.75rem;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.35rem;
    padding: 0.6rem 0.4rem 0.2rem;
  }
</style>
