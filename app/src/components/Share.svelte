<script lang="ts">
  import { Check, Copy, ExternalLink, TriangleAlert } from "@lucide/svelte";
  import { openUrl } from "@tauri-apps/plugin-opener";
  import { onDestroy, untrack } from "svelte";

  import { copyLater } from "../lib/clipboard";
  import { momentName } from "../lib/dates";
  import { COLON, t } from "../lib/lang";
  import { nameOf, UNTITLED } from "../lib/names";
  import { looksSecret } from "../lib/secrets";
  import { server } from "../lib/server.svelte";
  import { linkTo, shares } from "../lib/shares.svelte";
  import { store } from "../lib/store.svelte";
  import type { Note, Wish } from "../lib/types";
  import { ui } from "../lib/ui.svelte";

  let { id }: { id: string } = $props();

  /** Ce que le serveur demande à un mot de passe. */
  const SHORTEST = 8;
  const DURATIONS: [value: string, label: string][] = [
    ["1", t("1 jour", "1 day")],
    ["7", t("7 jours", "7 days")],
    ["30", t("30 jours", "30 days")],
    ["never", t("Jamais", "Never")],
  ];
  const daysOf = (value: string): number | null => (value === "never" ? null : Number(value));
  const COPIED = t("Lien copié : il n'y a plus qu'à l'envoyer.", "Link copied: all that's left is to send it.");

  let dialog = $state<HTMLDialogElement>();
  let note = $state.raw<Note>();
  let duration = $state("7");
  let password = $state("");
  /** Celui qu'on vient de choisir : le serveur n'en garde qu'une empreinte, il ne se reverra plus. */
  let given = $state("");
  let busy = $state<"" | "creating" | "changing" | "stopping">("");
  let problem = $state("");
  let said = $state("");

  const row = $derived(store.rows?.find((other) => other.id === id));
  const name = $derived(row ? nameOf(row) : "");
  const share = $derived(shares.of(id));
  const link = $derived(share && server.saved ? linkTo(server.saved, share) : "");
  const empty = $derived(note !== undefined && !note.body.trim() && (note.meta.title === UNTITLED || !note.meta.title.trim()));
  const secret = $derived(note !== undefined && looksSecret(`${note.meta.title}\n${note.body}`));
  const until = $derived(share?.expires ? momentName(new Date(share.expires * 1000)) : "");

  /** Fermée avant la fin : ce qui reste à dire passe par les messages de l'application. */
  let here = true;
  onDestroy(() => (here = false));

  void store.textOf(untrack(() => id)).then((found) => (note = found));
  // Un autre PC l'a peut-être déjà partagée.
  shares.refresh().catch(fail);

  const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

  function fail(error: unknown) {
    const reason = reasonOf(error);
    if (here) problem = `${reason[0]?.toUpperCase() ?? ""}${reason.slice(1)}.`;
    else store.fail(t("Partage", "Sharing"), error);
  }

  /** Un geste à la fois : un double clic n'en fait pas deux. */
  async function run(what: typeof busy, work: () => Promise<void>) {
    if (busy) return;
    busy = what;
    problem = said = "";
    try {
      await work();
    } catch (error) {
      fail(error);
      // Arrêté ailleurs entre-temps : la fenêtre doit le montrer.
      if (what !== "creating") shares.refresh().catch(() => {});
    } finally {
      busy = "";
    }
  }

  /** Le mot de passe saisi, ou `null` s'il ne va pas. */
  function chosen(): string | null {
    const value = password.trim();
    if (!value || [...value].length >= SHORTEST) return value;
    problem = t(`Le mot de passe doit avoir au moins ${SHORTEST} caractères.`, `The password must be at least ${SHORTEST} characters long.`);
    dialog?.querySelector<HTMLElement>("#share-password")?.focus();
    return null;
  }

  function create() {
    const word = chosen();
    if (word === null) return;
    void run("creating", async () => {
      const made = (async () => {
        await store.send(id);
        const wish: Wish = { days: daysOf(duration), ...(word && { password: word }) };
        return linkTo(server.saved!, await shares.create(id, wish));
      })();
      const copying = copyLater(made);
      await made;
      given = word;
      password = "";
      const copied = await copying;
      said = copied ? COPIED : t("Le lien est prêt, mais n'a pas pu être copié.", "The link is ready, but couldn't be copied.");
      if (!here) store.say(said);
    });
  }

  async function copy(text: string, done: string) {
    problem = said = "";
    try {
      await navigator.clipboard.writeText(text);
      said = done;
    } catch {
      problem = t("Le presse-papiers n'a pas répondu : sélectionne le lien et copie-le à la main.", "The clipboard didn't respond: select the link and copy it by hand.");
    }
  }

  function protect() {
    const word = chosen();
    if (!word) return;
    void run("changing", async () => {
      await shares.change(id, { password: word });
      given = word;
      password = "";
      said = t("Mot de passe enregistré.", "Password saved.");
    });
  }

  const unprotect = () =>
    run("changing", async () => {
      await shares.change(id, { password: null });
      given = "";
      said = t("Le lien s'ouvre maintenant sans mot de passe.", "The link now opens without a password.");
    });

  const extend = (days: number | null) =>
    run("changing", async () => {
      await shares.change(id, { days });
      said = t("Échéance changée.", "Expiry changed.");
    });

  function askStop() {
    ui.question = {
      title: t("Arrêter le partage ?", "Stop sharing?"),
      text: t("Le lien cesse de fonctionner tout de suite, pour tout le monde. Si tu partages de nouveau cette note, elle aura un autre lien.", "The link stops working right away, for everyone. If you share this note again, it will have a different link."),
      action: t("Arrêter le partage", "Stop sharing"),
      run: () =>
        void run("stopping", async () => {
          await shares.stop(id);
          store.say(t(`« ${name} » n'est plus partagée`, `“${name}” is no longer shared`));
          dialog?.close();
        }),
    };
  }
</script>

<dialog
  bind:this={dialog}
  {@attach (dialog) => dialog.showModal()}
  aria-labelledby="share-title"
  aria-busy={busy !== ""}
  closedby="any"
  onclose={() => (ui.sharing = null)}
>
  <!-- Toujours là, quand le reste change : sans cela, un lecteur d'écran n'en dirait rien. -->
  <p class="sr-only" role="status">{problem || said}</p>
  <h1 id="share-title">{t("Partager", "Share")}{name && t(` « ${name} »`, ` “${name}”`)}</h1>

  {#if share}
    <p class={{ warning: !shares.live(id) }}>
      {shares.live(id)
        ? t("Qui a ce lien peut lire la note dans son navigateur, avec tes prochaines modifications.", "Anyone with this link can read the note in their browser, including your next changes.")
        : t("Ce lien a expiré : il ne montre plus rien. Choisis une nouvelle échéance pour le rouvrir.", "This link has expired: it no longer shows anything. Choose a new expiry to reopen it.")}
    </p>
    <div class="line">
      <input class="field link" aria-label={t("Lien", "Link")} readonly value={link} onfocus={(event) => event.currentTarget.select()} />
      <!-- `autofocus` à l'ouverture de la fenêtre, `focus` quand le lien vient d'être créé. -->
      <!-- svelte-ignore a11y_autofocus -->
      <button class="button primary" autofocus {@attach (button) => button.focus()} onclick={() => copy(link, COPIED)}>
        {#if said === COPIED}<Check size={15} />{t("Copié", "Copied")}{:else}<Copy size={15} />{t("Copier", "Copy")}{/if}
      </button>
      <button
        class="button icon"
        title={t("Ouvrir dans le navigateur", "Open in the browser")}
        aria-label={t("Ouvrir dans le navigateur", "Open in the browser")}
        onclick={() => openUrl(link).catch(fail)}
      >
        <ExternalLink size={16} />
      </button>
    </div>
    {#if given}
      <p class="given">
        {t("Envoie aussi le mot de passe, de préférence à part", "Send the password too, preferably separately")}{COLON}<strong>{given}</strong>
        <button class="button strong" onclick={() => copy(given, t("Mot de passe copié.", "Password copied."))}>{t("Copier le mot de passe", "Copy the password")}</button>
      </p>
    {/if}
    {@render messages()}
    <div class="settings">
      <label for="share-duration">{t("Expire", "Expires")}</label>
      <!-- Le premier choix dit l'échéance en cours ; les autres repartent d'aujourd'hui. -->
      <select
        id="share-duration"
        class="field"
        value=""
        onchange={(event) => {
          const { value } = event.currentTarget;
          event.currentTarget.value = "";
          void extend(daysOf(value));
        }}
      >
        <option value="">{until ? t(`Le ${until}`, `On ${until}`) : t("Jamais", "Never")}</option>
        {#each DURATIONS as [value, label] (value)}
          {#if value !== "never"}<option {value}>{t(`Dans ${label}`, `In ${label}`)}</option>
          {:else if until}<option {value}>{label}</option>{/if}
        {/each}
      </select>
      <label for="share-password">{t("Mot de passe", "Password")}</label>
      <form
        class="line"
        onsubmit={(event) => {
          event.preventDefault();
          protect();
        }}
      >
        {@render passwordField(share.protected ? t("Le lien en a un", "The link has one") : t("Aucun", "None"))}
        <button class="button" disabled={!password.trim()}>{share.protected ? t("Changer", "Change") : t("Ajouter", "Add")}</button>
        {#if share.protected}<button type="button" class="button" onclick={unprotect}>{t("Retirer", "Remove")}</button>{/if}
      </form>
    </div>
    <div class="end">
      <button class="button danger" onclick={askStop}>{t("Arrêter le partage", "Stop sharing")}</button>
      <button class="button" onclick={() => dialog?.close()}>{t("Fermer", "Close")}</button>
    </div>
  {:else}
    <form
      onsubmit={(event) => {
        event.preventDefault();
        create();
      }}
    >
      {#if empty}
        <p>{t("Cette note est vide : écris quelque chose, puis partage-la.", "This note is empty: write something, then share it.")}</p>
      {:else}
        <p>{t("Qui reçoit le lien lit la note dans son navigateur, sans compte. Tes prochaines modifications y seront visibles aussi.", "Whoever gets the link reads the note in their browser, no account needed. Your next changes will be visible there too.")}</p>
        {#if secret}
          <p class="warning"><TriangleAlert size={16} /><span>{t("Cette note semble contenir un mot de passe ou une clé : relis-la avant de la partager.", "This note seems to contain a password or a key: read it again before sharing it.")}</span></p>
        {/if}
        <div class="settings">
          <label for="share-duration">{t("Le lien expire", "The link expires")}</label>
          <select id="share-duration" class="field" bind:value={duration}>
            {#each DURATIONS as [value, label] (value)}<option {value}>{value === "never" ? label : t(`Dans ${label}`, `In ${label}`)}</option>{/each}
          </select>
          <label for="share-password">{t("Mot de passe", "Password")}</label>
          {@render passwordField(t("Facultatif", "Optional"))}
        </div>
      {/if}
      {@render messages()}
      <div class="end">
        <button type="button" class="button" onclick={() => dialog?.close()}>{empty ? t("Fermer", "Close") : t("Annuler", "Cancel")}</button>
        {#if !empty}
          <!-- Jamais désactivé : il garderait le clavier pour rien. `run` ignore les clics de trop. -->
          <!-- svelte-ignore a11y_autofocus -->
          <button class="button primary" autofocus aria-disabled={busy !== ""}>{busy ? t("Création du lien…", "Creating the link…") : t("Créer le lien et le copier", "Create the link and copy it")}</button>
        {/if}
      </div>
    </form>
  {/if}
</dialog>

<!-- En clair : il faudra l'envoyer, donc le voir. -->
{#snippet passwordField(placeholder: string)}
  <input id="share-password" class="field" {placeholder} maxlength="200" autocomplete="off" autocapitalize="off" spellcheck="false" bind:value={password} />
{/snippet}

{#snippet messages()}
  <p class="said">{said}</p>
  <!-- L'adresse de la maison suffit à synchroniser, pas à partager. -->
  {#if !empty && server.saved?.url.trim().startsWith("http:")}
    <p class="warning">
      <TriangleAlert size={16} /><span>{t("Ce lien ne s'ouvrira que sur ton réseau : l'adresse du serveur dans les réglages n'est pas en https://.", "This link will only open on your network: the server address in the settings isn't https://.")}</span>
    </p>
  {/if}
  <p class="problem">{problem}</p>
{/snippet}

<style>
  dialog {
    width: min(33rem, 92vw);
    max-height: 88dvh;
    padding: 1.1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 12px;
    color: var(--text);
    background: var(--raised);
    box-shadow: var(--shadow);
    overscroll-behavior: contain;

    &::backdrop {
      background: var(--scrim);
    }
  }

  h1 {
    margin-bottom: 0.5rem;
    font-size: 1.0625rem;
    font-weight: 650;
    overflow-wrap: anywhere;
  }

  p,
  label {
    color: color-mix(in oklab, var(--muted) 85%, var(--text));
  }

  .line {
    display: flex;
    gap: 0.4rem;
    min-width: 0;

    & .field {
      flex: 1;
      min-width: 0;
    }
  }

  dialog > .line {
    margin-top: 1rem;
  }

  .link {
    font-family: var(--mono);
    font-size: 0.8125rem;
    text-overflow: ellipsis;
  }

  .settings {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin-top: 1rem;
  }

  .given {
    margin-top: 0.75rem;

    & strong {
      color: var(--text);
      font-family: var(--mono);
      font-weight: 600;
      overflow-wrap: anywhere;
      -webkit-user-select: text;
      user-select: text;
    }
  }

  .strong {
    color: var(--accent);
    font-weight: 600;
  }

  .said,
  .problem {
    &:not(:empty) {
      margin-top: 0.75rem;
    }
  }

  .said {
    color: var(--success);
  }

  .problem {
    color: var(--danger);
  }

  .warning {
    display: flex;
    gap: 0.5rem;
    margin-top: 0.75rem;
    color: var(--warning);

    & > :global(svg) {
      flex: none;
      margin-top: 0.125rem;
    }
  }

  .end {
    display: flex;
    justify-content: flex-end;
    gap: 0.4rem;
    margin-top: 1.1rem;
  }

  .danger {
    margin-right: auto;
    margin-left: -0.6rem;
    color: var(--danger);
  }

  [aria-disabled="true"] {
    opacity: 0.6;
  }
</style>
