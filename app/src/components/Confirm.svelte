<script lang="ts">
  import { type Question, ui } from "../lib/ui.svelte";

  let { question }: { question: Question } = $props();
</script>

<!-- « Annuler » en premier et par défaut : Entrée ne supprime rien par mégarde. -->
<dialog
  {@attach (dialog) => dialog.showModal()}
  aria-labelledby="confirm-title"
  aria-describedby="confirm-text"
  closedby="any"
  onclose={(event) => {
    // La lire avant de l'effacer : `question` suit `ui.question`.
    const { run } = question;
    ui.question = null;
    if (event.currentTarget.returnValue === "yes") run();
  }}
>
  <h1 id="confirm-title">{question.title}</h1>
  <p id="confirm-text">{question.text}</p>
  <form method="dialog">
    <!-- svelte-ignore a11y_autofocus -->
    <button class="button" value="no" autofocus>Annuler</button>
    <button class="button danger" value="yes">{question.action}</button>
  </form>
</dialog>

<style>
  dialog {
    width: min(26rem, 90vw);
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
    overflow-wrap: anywhere;
  }

  p {
    margin: 0.5rem 0 1.1rem;
    color: color-mix(in oklch, var(--muted) 85%, var(--text));
  }

  form {
    display: flex;
    justify-content: flex-end;
    gap: 0.4rem;
  }

  .danger,
  .danger:hover {
    background: var(--danger);
    color: var(--page);
    font-weight: 600;
  }
</style>
