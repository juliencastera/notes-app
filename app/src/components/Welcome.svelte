<script lang="ts">
  import { FolderOpen } from "@lucide/svelte";
  import { open } from "@tauri-apps/plugin-dialog";

  import { api } from "../lib/api";
  import { readPairing, short } from "../lib/pairing";
  import { server } from "../lib/server.svelte";
  import { store } from "../lib/store.svelte";

  let folder = $state("");
  let remote = $state("");
  let code = $state("");
  const pairing = $derived(readPairing(code));
  const wrong = $derived(code.trim() !== "" && !pairing);
  let busy = $state<"create" | "open" | null>(null);
  let error = $state("");

  async function attempt(kind: "create" | "open", action: () => Promise<{ root: string }>) {
    busy = kind;
    error = "";
    try {
      const { root } = await action();
      const linked = pairing?.server;
      store.enter(root);
      // Les notes sont là : un serveur injoignable ne doit pas les retenir.
      if (linked) server.save(linked).catch((reason: unknown) => store.fail("Serveur non relié", reason));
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
      void attempt("create", () => api.createVault(folder, pairing?.remote ?? (remote.trim() || null)));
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

    <label for="code">Code d'un autre PC <span>(facultatif)</span></label>
    <input
      id="code"
      class="field"
      type="password"
      autocomplete="off"
      spellcheck="false"
      aria-describedby="code-hint"
      aria-invalid={wrong}
      bind:value={code}
      disabled={busy !== null}
    />
    <p id="code-hint" class={["hint", { wrong }]} role="status">
      {#if pairing}
        Tes notes viendront de {short(pairing.remote)}{pairing.server ? `, avec le serveur ${short(pairing.server.url)}` : ""}.
        Ce PC doit être connecté à GitHub : sous Windows, une fenêtre s'ouvre au besoin.
      {:else if wrong}
        Ce code est incomplet ou n'en est pas un. Copie-le de nouveau sur l'autre PC.
      {:else}
        Notes est déjà sur un autre PC ? Copie-y le code dans Réglages, « Relier un autre PC ».
      {/if}
    </p>

    {#if !pairing}
      <label for="remote">Dépôt GitHub privé <span>(facultatif)</span></label>
      <input
        id="remote"
        class="field"
        placeholder="https://github.com/compte/notes.git"
        bind:value={remote}
        disabled={busy !== null}
      />
      <p class="hint">Pour retrouver tes notes sur tes autres PC. S'il en contient déjà, elles seront récupérées.</p>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="line end">
      <button type="button" class="button" disabled={busy !== null} onclick={openExisting}>
        {busy === "open" ? "Ouverture…" : "Ouvrir un coffre existant"}
      </button>
      <button class="button primary" disabled={busy !== null || wrong}>
        {busy !== "create" ? "Commencer" : pairing ? "Récupération…" : "Création…"}
      </button>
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

  .wrong {
    color: var(--danger);
  }

  .error {
    margin-top: 0.5rem;
    color: var(--danger);
    overflow-wrap: anywhere;
    user-select: text;
  }
</style>
