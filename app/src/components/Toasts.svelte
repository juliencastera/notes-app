<script lang="ts">
  import { X } from "@lucide/svelte";
  import { fly } from "svelte/transition";

  import { store } from "../lib/store.svelte";
  import { updates } from "../lib/update.svelte";
  import { t } from "../lib/lang";

  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { stage } = $derived(updates);
</script>

<div class="toasts" aria-live="polite">
  {#each store.toasts as toast (toast.id)}
    <div class={["toast", { error: toast.tone === "error" }]} transition:fly={{ y: still ? 0 : 12, duration: 180 }}>
      <p>{toast.text}</p>
      {#if toast.action}
        <button
          class="button"
          onclick={() => {
            toast.action?.run();
            store.dismiss(toast.id);
          }}>{toast.action.label}</button
        >
      {/if}
      <button class="button icon" title={t("Fermer", "Close")} aria-label={t("Fermer", "Close")} onclick={() => store.dismiss(toast.id)}><X size={14} /></button>
    </div>
  {/each}
  {#if stage.at === "downloading" || stage.at === "installing"}
    <div class="toast wait" transition:fly={{ y: still ? 0 : 12, duration: 180 }}>
      <p>{stage.at === "installing" ? t(`Installation de la version ${stage.version}. Notes va redémarrer.`, `Installing version ${stage.version}. Notes will restart.`) : t(`Téléchargement de la version ${stage.version}…`, `Downloading version ${stage.version}…`)}</p>
      {#if stage.at === "downloading"}<span aria-hidden="true">{t(`${stage.percent} %`, `${stage.percent}%`)}</span>{/if}
    </div>
  {/if}
</div>

<style>
  .toasts {
    position: fixed;
    right: 1rem;
    bottom: 1rem;
    z-index: 30;
    display: grid;
    justify-items: end;
    gap: 0.5rem;
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    max-width: 27rem;
    padding: 0.35rem 0.35rem 0.35rem 0.9rem;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--raised);
    box-shadow: var(--shadow);
    pointer-events: auto;

    & p {
      flex: 1;
      overflow-wrap: anywhere;
      user-select: text;
    }
    &.error p {
      color: var(--danger);
    }
    & .button:not(.icon) {
      color: var(--accent);
      font-weight: 600;
    }
    &.wait {
      padding: 0.6rem 0.9rem;

      & span {
        color: var(--muted);
        font-variant-numeric: tabular-nums;
      }
    }
  }
</style>
