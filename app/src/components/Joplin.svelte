<script lang="ts">
  import { api } from "../lib/api";
  import { store } from "../lib/store.svelte";
  import type { JoplinReport } from "../lib/types";
  import { ui } from "../lib/ui.svelte";

  let dialog = $state<HTMLDialogElement>();
  /** `undefined` : on regarde encore. `null` : Joplin n'est pas sur ce PC. */
  let survey = $state.raw<JoplinReport | null | undefined>(undefined);
  let error = $state("");
  let importing = $state(false);
  /** Carnets laissés de côté. */
  let skipped = $state.raw<ReadonlySet<string>>(new Set());

  const folders = $derived(survey?.folders.filter((folder) => folder.notes) ?? []);
  const chosen = $derived(folders.filter((folder) => !skipped.has(folder.id)));
  const count = $derived(chosen.reduce((sum, folder) => sum + folder.notes, 0));

  function toggle(id: string) {
    const next = new Set(skipped);
    if (!next.delete(id)) next.add(id);
    skipped = next;
  }

  const many = (count: number, one: string, more = `${one}s`) => `${count} ${count > 1 ? more : one}`;

  $effect(() => {
    if (!ui.joplin) return;
    survey = undefined;
    skipped = new Set();
    error = "";
    dialog?.showModal();
    api.joplinSurvey().then(
      (found) => (survey = found),
      (reason: unknown) => (error = String(reason)),
    );
  });

  async function run(event: Event) {
    event.preventDefault();
    importing = true;
    error = "";
    try {
      await store.importJoplin(chosen.map((folder) => folder.id));
      dialog?.close();
    } catch (reason) {
      error = String(reason);
    } finally {
      importing = false;
    }
  }
</script>

<dialog bind:this={dialog} aria-labelledby="joplin-title" onclose={() => (ui.joplin = false)}>
  <form onsubmit={run}>
    <h1 id="joplin-title">Importer depuis Joplin</h1>
    <div class="found" aria-live="polite">
      {#if error}
        <p class="error">{error}</p>
      {:else if survey === undefined}
        <div class="skeleton" style:width="75%"></div>
        <div class="skeleton" style:width="55%"></div>
      {:else if survey === null}
        <p>Joplin n'est pas installé sur ce PC.</p>
      {:else if survey.notes === 0}
        <p>{survey.known ? "Toutes les notes de Joplin sont déjà ici." : "Joplin ne contient aucune note."}</p>
      {:else}
        <p>
          Carnets à copier dans <strong>{store.profile.title}</strong>{survey.known
            ? `. ${many(survey.known, "note déjà importée", "notes déjà importées")}, laissées telles quelles`
            : ""} :
        </p>
        <ul>
          {#each folders as { id, title, notes } (id)}
            <li>
              <label>
                <input type="checkbox" checked={!skipped.has(id)} onchange={() => toggle(id)} />
                <span>{title}</span><small>{notes}</small>
              </label>
            </li>
          {/each}
        </ul>
        <p>
          Joplin n'est pas modifié.{store.sync.local ? "" : " Les notes partiront ensuite vers ton dépôt GitHub."}
        </p>
      {/if}
      {#each survey?.problems ?? [] as problem (problem)}<p class="error">Non repris : {problem}</p>{/each}
    </div>
    <div class="actions">
      <button type="button" class="button" onclick={() => dialog?.close()}>{survey?.notes ? "Annuler" : "Fermer"}</button>
      {#if survey?.notes}
        <button class="button primary" disabled={importing || !count}>
          {importing ? "Import…" : count ? `Importer ${many(count, "note")}` : "Importer"}
        </button>
      {/if}
    </div>
  </form>
</dialog>

<style>
  dialog {
    width: min(27rem, 90vw);
    padding: 1.1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 12px;
    color: var(--text);
    background: var(--raised);
    box-shadow: var(--shadow);
    overscroll-behavior: contain;

    &::backdrop {
      background: oklch(0.2 0.02 225 / 0.28);
    }
  }

  h1 {
    font-size: 1.0625rem;
    font-weight: 650;
  }

  .found {
    display: grid;
    align-content: start;
    gap: 0.5rem;
    min-height: 5.5rem;
    margin: 0.75rem 0 1rem;

    & .skeleton {
      height: 0.85rem;
    }
    & ul {
      max-height: 14rem;
      margin: 0 -0.4rem;
      overflow-y: auto;
      list-style: none;
    }
    & label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 1.75rem;
      padding: 0 0.4rem;
      border-radius: 6px;

      &:hover {
        background: var(--hover);
      }
    }
    & span {
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    & small {
      font-variant-numeric: tabular-nums;
    }
    & small,
    & ul + p,
    & p + p:not(.error) {
      color: var(--muted);
    }
  }

  .error {
    color: var(--danger);
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.4rem;
  }
</style>
