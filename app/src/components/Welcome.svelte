<script lang="ts">
  import { FolderOpen } from "@lucide/svelte";
  import { open } from "@tauri-apps/plugin-dialog";

  import { api } from "../lib/api";
  import { store } from "../lib/store.svelte";

  let folder = $state("");
  let remote = $state("");
  let busy = $state<"create" | "open" | null>(null);
  let error = $state("");

  async function attempt(kind: "create" | "open", action: () => Promise<{ root: string }>) {
    busy = kind;
    error = "";
    try {
      store.enter((await action()).root);
    } catch (reason) {
      error = String(reason);
    } finally {
      busy = null;
    }
  }

  async function pick(): Promise<string | null> {
    return open({ directory: true, title: "Dossier des notes" });
  }

  async function openExisting() {
    const path = await pick();
    if (path) await attempt("open", () => api.openVault(path));
  }
</script>

<main>
  <form
    onsubmit={(event) => {
      event.preventDefault();
      void attempt("create", () => api.createVault(folder, remote.trim() || null));
    }}
  >
    <h1>Où ranger tes notes ?</h1>
    <p>Elles restent des fichiers Markdown dans un dossier de ce PC.</p>

    <label for="folder">Dossier vide</label>
    <div class="line">
      <input id="folder" class="field" required placeholder="C:\Notes" bind:value={folder} disabled={busy !== null} />
      <button type="button" class="button" disabled={busy !== null} onclick={async () => (folder = (await pick()) ?? folder)}>
        <FolderOpen size={16} />Choisir
      </button>
    </div>

    <label for="remote">Dépôt GitHub privé <span>(facultatif)</span></label>
    <input
      id="remote"
      class="field"
      placeholder="https://github.com/compte/notes.git"
      bind:value={remote}
      disabled={busy !== null}
    />
    <p class="hint">Pour retrouver tes notes sur tes autres PC. S'il en contient déjà, elles seront récupérées.</p>

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="line end">
      <button type="button" class="button" disabled={busy !== null} onclick={openExisting}>
        {busy === "open" ? "Ouverture…" : "Ouvrir un coffre existant"}
      </button>
      <button class="button primary" disabled={busy !== null}>{busy === "create" ? "Création…" : "Commencer"}</button>
    </div>
  </form>
</main>

<style>
  main {
    display: grid;
    place-items: center;
    height: 100dvh;
    padding: 1.5rem;
    background: var(--panel);
  }

  form {
    display: grid;
    gap: 0.4rem;
    width: min(28rem, 100%);
  }

  h1 {
    font-size: 1.375rem;
    font-weight: 650;
  }

  p,
  label span {
    color: var(--muted);
  }

  label {
    margin-top: 1rem;
    font-weight: 600;

    & span {
      font-weight: 400;
    }
  }

  .field {
    width: 100%;
    height: 2.1rem;
  }

  .line {
    display: flex;
    gap: 0.4rem;

    & .button {
      height: 2.1rem;
    }
  }

  .end {
    justify-content: flex-end;
    margin-top: 1rem;
  }

  .hint {
    font-size: 0.8125rem;
  }

  .error {
    margin-top: 0.5rem;
    color: var(--danger);
    overflow-wrap: anywhere;
    user-select: text;
  }
</style>
