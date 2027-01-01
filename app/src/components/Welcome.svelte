<script lang="ts">
  import { FolderOpen } from "@lucide/svelte";
  import { open } from "@tauri-apps/plugin-dialog";

  import { api } from "../lib/api";
  import { readPairing, short } from "../lib/pairing";
  import { server } from "../lib/server.svelte";
  import { store } from "../lib/store.svelte";
  import { t } from "../lib/lang";
  import { os } from "../lib/shortcuts";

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
      if (linked) server.save(linked).catch((reason: unknown) => store.fail(t("Serveur non relié", "Server not connected"), reason));
    } catch (reason) {
      error = String(reason);
    } finally {
      busy = null;
    }
  }

  async function pick(): Promise<string | null> {
    return open({ directory: true, title: t("Dossier des notes", "Notes folder") });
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
    <h1>{t("Tes todos restent dans tes notes.", "Your todos stay in your notes.")}</h1>
    <p>{t("Et Notes les réunit dans une seule liste, par date : rien à recopier. Pour commencer, choisis où garder tes notes.", "And Notes gathers them in one list, by date: nothing to copy. To begin, choose where to keep your notes.")}</p>

    <label for="folder">{t("Dossier de tes notes", "Folder for your notes")}</label>
    <div class="line">
      <input id="folder" class="field" required aria-describedby="folder-hint" placeholder={os === "windows" ? "C:\\Notes" : "~/Notes"} bind:value={folder} disabled={busy !== null} />
      <button type="button" class="button" disabled={busy !== null} onclick={async () => (folder = (await pick()) ?? folder)}>
        <FolderOpen size={16} />{t("Choisir", "Choose")}
      </button>
    </div>
    <p id="folder-hint" class="hint">{t("Un dossier vide de ce PC. Chaque note y sera un fichier, lisible sans Notes.", "An empty folder. Each note will be a file in it, readable without Notes.")}</p>

    <label for="code">{t("Code d'un autre PC", "Code from another computer")} <span>{t("(facultatif)", "(optional)")}</span></label>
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
        {t(`Tes notes viendront de ${short(pairing.remote)}${pairing.server ? `, avec le serveur ${short(pairing.server.url)}` : ""}. Ce PC doit être connecté à GitHub : sous Windows, une fenêtre s'ouvre au besoin.`, `Your notes will come from ${short(pairing.remote)}${pairing.server ? `, with the server ${short(pairing.server.url)}` : ""}. This computer must be connected to GitHub: on Windows, a window opens if needed.`)}
      {:else if wrong}
        {t("Ce code est incomplet ou n'en est pas un. Copie-le de nouveau sur l'autre PC.", "This code is incomplete or isn't one. Copy it again from the other computer.")}
      {:else}
        {t("Il se copie là-bas, dans Réglages, « Relier un autre PC ».", "Copy it there, in Settings, “Set up another computer”.")}
      {/if}
    </p>

    {#if !pairing}
      <label for="remote">{t("Dépôt GitHub privé", "Private GitHub repository")} <span>{t("(facultatif)", "(optional)")}</span></label>
      <input
        id="remote"
        class="field"
        placeholder={t("https://github.com/compte/notes.git", "https://github.com/account/notes.git")}
        bind:value={remote}
        disabled={busy !== null}
      />
      <p class="hint">{t("Pour retrouver les mêmes notes sur tes autres PC. Si le dépôt en contient déjà, elles arrivent ici.", "To find the same notes on your other computers. If the repository already has some, they come here.")}</p>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <div class="line end">
      <button type="button" class="button" disabled={busy !== null} onclick={openExisting}>
        {busy === "open" ? t("Ouverture…", "Opening…") : t("J'ai déjà un dossier", "I already have a folder")}
      </button>
      <button class="button primary" disabled={busy !== null || wrong}>
        {busy !== "create" ? (pairing ? t("Récupérer mes notes", "Fetch my notes") : t("Créer mon dossier de notes", "Create my notes folder")) : pairing ? t("Récupération…", "Fetching…") : t("Création…", "Creating…")}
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
