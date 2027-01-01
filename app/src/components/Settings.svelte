<script lang="ts">
  import { tick, untrack } from "svelte";
  import { getVersion } from "@tauri-apps/api/app";

  import { api } from "../lib/api";
  import { keymap } from "../lib/keymap.svelte";
  import { server } from "../lib/server.svelte";
  import { DEFAULT_PROFILE, store } from "../lib/store.svelte";
  import type { Opening } from "../lib/opening";
  import { writePairing } from "../lib/pairing";
  import { tally } from "../lib/trash";
  import { ui } from "../lib/ui.svelte";
  import { updates } from "../lib/update.svelte";
  import Colors from "./Colors.svelte";
  import Themes from "./Themes.svelte";
  import TrashDays from "./TrashDays.svelte";
  import { COLON, language, LANGUAGES, t } from "../lib/lang";

  let dialog = $state<HTMLDialogElement>();
  let name = $state("");
  let url = $state("");
  let token = $state("");
  let refusal = $state("");
  let busy = $state(false);

  const { stage } = $derived(updates);

  /** Où en est la mise à jour ; rien tant qu'on n'a rien demandé. */
  const news = $derived.by(() => {
    switch (stage.at) {
      case "current":
        return t("Tu as la dernière version.", "You have the latest version.");
      case "ready":
        return t(`La version ${stage.version} est disponible. Tes notes et tes réglages restent en place.`, `Version ${stage.version} is available. Your notes and settings stay as they are.`);
      case "downloading":
        return t(`Téléchargement de la version ${stage.version}…`, `Downloading version ${stage.version}…`);
      case "installing":
        return t(`Installation de la version ${stage.version}. Notes va redémarrer.`, `Installing version ${stage.version}. Notes will restart.`);
      case "failed":
        return `${stage.version ? t(`Version ${stage.version} non installée`, `Version ${stage.version} wasn't installed`) : t("Vérification impossible", "Couldn't check")}${COLON}${stage.reason}.`;
      default:
        return "";
    }
  });

  /** Le dépôt à donner à un autre PC ; `undefined` tant qu'on ne sait pas. */
  let remote = $state<string | null>();
  let copied = $state(false);
  let copyRefusal = $state("");

  async function copyPairing() {
    try {
      await navigator.clipboard.writeText(writePairing({ remote: remote!, server: server.saved }));
      copied = true;
      copyRefusal = "";
    } catch (error) {
      copyRefusal = t(`Copie impossible : ${String(error)}`, `Couldn't copy: ${String(error)}`);
    }
  }

  const counts = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const { profile } of store.rows ?? []) counts.set(profile, (counts.get(profile) ?? 0) + 1);
    return counts;
  });

  /** Ce qui empêche de supprimer un profil, et le reste. */
  const holds = (slug: string) => {
    const live = counts.get(slug) ?? 0;
    const binned = store.trash.notes.filter(({ profile }) => profile === slug).length;
    if (!live && binned) return t(`${tally(0, binned)} à la corbeille`, `${tally(0, binned)} in the trash`);
    return tally(0, live) || (slug === DEFAULT_PROFILE ? t("Aucune note", "No notes") : "");
  };

  const keys = $derived.by(() => {
    const changed = [...keymap.keys.values()].filter(({ origin }) => origin !== "default").length;
    const count = changed ? `${changed} ${changed > 1 ? t("raccourcis changés", "shortcuts changed") : t("raccourci changé", "shortcut changed")}. ` : "";
    return count + (keymap.mode === "local" ? t("Ce PC garde les siens, sans les synchroniser.", "This computer keeps its own, without syncing them.") : t("Synchronisés avec tes autres PC.", "Synced with your other computers."));
  });

  const link = $derived(
    server.link.state === "connected"
      ? t("Relié. Les changements faits sur un autre PC arrivent tout de suite.", "Connected. Changes made on another computer arrive right away.")
      : server.link.state === "connecting"
        ? t("Connexion…", "Connecting…")
        : server.link.state === "failed"
          ? t(`Pas de liaison (${server.link.reason}). Nouvel essai automatique, la synchro continue sans lui.`, `Not connected (${server.link.reason}). It will try again by itself, and syncing goes on without it.`)
          : t("Facultatif. Il t'envoie tes rappels sur Telegram, partage une note par un lien et fait arriver tout de suite ce que tu écris sur un autre PC.", "Optional. It sends your reminders on Telegram, shares a note with a link and brings in right away what you write on another computer."),
  );

  $effect(() => {
    if (ui.settings === "closed") return;
    name = refusal = copyRefusal = "";
    copied = false;
    remote = undefined;
    void api.remote().then(
      (address) => (remote = address),
      (error: unknown) => (copyRefusal = String(error)),
    );
    // À l'ouverture seulement : relier un serveur ne doit pas ramener en haut des réglages.
    const saved = untrack(() => server.saved);
    url = saved?.url ?? "";
    token = saved?.token ?? "";
    dialog?.showModal();
    // Pas dans le premier champ : une frappe distraite y renommerait un profil.
    document.querySelector<HTMLElement>(ui.settings === "new-profile" ? "#new-profile" : "#settings-title")?.focus();
  });

  function rename(slug: string, input: HTMLInputElement) {
    const current = () => store.profiles.find((profile) => profile.slug === slug)?.title ?? "";
    const title = input.value.trim();
    if (!title || title === current()) input.value = current();
    else void store.editProfile(slug, { title }).then(() => (input.value = current()));
  }

  let unspoken = $state("");

  /** La page se recharge dans la nouvelle langue, une fois tout enregistré. */
  async function speak(select: HTMLSelectElement) {
    const chosen = select.value;
    if (await store.flushAll()) {
      localStorage.setItem("language", chosen);
      sessionStorage.setItem("settings", "open");
      location.reload();
    } else {
      select.value = language;
      unspoken = t("Une note n'est pas enregistrée : la langue n'a pas changé.", "A note isn't saved: the language wasn't changed.");
    }
  }

  const DAYS = [
    [1, t("L", "M"), t("Lundi", "Monday")],
    [2, t("M", "T"), t("Mardi", "Tuesday")],
    [3, t("M", "W"), t("Mercredi", "Wednesday")],
    [4, t("J", "T"), t("Jeudi", "Thursday")],
    [5, t("V", "F"), t("Vendredi", "Friday")],
    [6, "S", t("Samedi", "Saturday")],
    [0, t("D", "S"), t("Dimanche", "Sunday")],
  ] as const;

  /** La règle affichée : ses profils existent encore, ou à défaut le premier qui n'est pas celui de base. */
  const opening = $derived.by((): Opening => {
    const { opening, profiles } = store;
    const known = (slug: string) => profiles.some((profile) => profile.slug === slug);
    const work = profiles.find(({ slug }) => slug !== DEFAULT_PROFILE)?.slug ?? DEFAULT_PROFILE;
    return {
      ...opening,
      profile: known(opening.profile) ? opening.profile : work,
      other: known(opening.other) ? opening.other : DEFAULT_PROFILE,
    };
  });

  const setOpening = (change: Partial<Opening>) => store.setOpening({ ...opening, ...change });

  async function add(event: Event) {
    event.preventDefault();
    if (name.trim() && (await store.addProfile(name.trim()))) dialog?.close();
  }

  async function connect(next: { url: string; token: string } | null) {
    busy = true;
    refusal = "";
    try {
      await server.save(next);
      if (!next) url = token = "";
    } catch (error) {
      refusal = String(error);
    } finally {
      busy = false;
      await tick();
      // Le bouton pressé s'est grisé ou a disparu, et le focus avec lui.
      if (document.activeElement === document.body) document.querySelector<HTMLElement>("#server-url")?.focus();
    }
  }
</script>

{#snippet choice(label: string, value: string, choose: (slug: string) => void)}
  <select class="field" aria-label={label} {value} onchange={(event) => choose(event.currentTarget.value)}>
    {#each store.profiles as { slug, title } (slug)}<option value={slug}>{title}</option>{/each}
  </select>
{/snippet}

<dialog
  bind:this={dialog}
  aria-labelledby="settings-title"
  onclose={() => (ui.settings = "closed")}
  onclick={(event) => event.target === dialog && dialog?.close()}
>
  {#if ui.settings !== "closed"}
    <div class="box">
      <h1 id="settings-title" tabindex="-1">{t("Réglages", "Settings")}</h1>

      <section aria-labelledby="settings-look">
        <h2 id="settings-look">{t("Apparence", "Appearance")}</h2>
        <p>{t("Réglage propre à ce PC.", "For this computer only.")}</p>
        <div class="line language">
          <label for="language">{t("Langue", "Language")}</label>
          <select id="language" class="field" value={language} disabled={updates.busy} onchange={(event) => speak(event.currentTarget)}>
            {#each LANGUAGES as [id, name] (id)}<option value={id} lang={id}>{name}</option>{/each}
          </select>
        </div>
        {#if unspoken}<p class="error" role="alert">{unspoken}</p>{/if}
        <Themes />
      </section>

      <section aria-labelledby="settings-keys">
        <h2 id="settings-keys">{t("Raccourcis", "Shortcuts")}</h2>
        <p>{keys}</p>
        <div class="line keys">
          <button class="button strong" onclick={() => (ui.shortcuts = true)}>{t("Personnaliser les raccourcis", "Customize shortcuts")}</button>
          <button class="button" onclick={() => (ui.guide = true)}>{t("Voir le guide", "See the guide")}</button>
        </div>
      </section>

      <section aria-labelledby="settings-profiles">
        <h2 id="settings-profiles">{t("Profils", "Profiles")}</h2>
        <p>{t("Chaque profil montre ses notes, ses todos et ses carnets à part. Ils partagent le même dépôt GitHub.", "Each profile has its own notes, todos and notebooks on screen. They all share the same GitHub repository.")}</p>
        <ul>
          {#each store.profiles as { slug, title, color } (slug)}
            {const held = $derived(holds(slug))}
            <li>
              <input
                class="field"
                aria-label={t("Nom du profil", "Profile name")}
                value={title}
                onchange={(event) => rename(slug, event.currentTarget)}
              />
              <Colors name="color-{slug}" value={color} onchange={(chosen) => store.editProfile(slug, { color: chosen })} />
              {#if held}
                <small>{held}</small>
              {:else}
                <button class="button" aria-label={t(`Supprimer le profil ${title}`, `Delete the profile ${title}`)} onclick={() => store.removeProfile(slug)}>
                  {t("Supprimer", "Delete")}
                </button>
              {/if}
            </li>
          {/each}
        </ul>
        <form class="line" onsubmit={add}>
          <input id="new-profile" class="field" aria-label={t("Nom du nouveau profil", "Name of the new profile")} placeholder={t("Nouveau profil, ex. Pro", "New profile, e.g. Work")} bind:value={name} />
          <button class="button strong" disabled={!name.trim()}>{t("Ajouter", "Add")}</button>
        </form>
      </section>

      {#if store.profiles.length > 1}
        <section aria-labelledby="settings-opening">
          <h2 id="settings-opening">{t("Profil à l'ouverture", "Profile at startup")}</h2>
          <p>{t("Réglage propre à ce PC. Tu peux toujours changer de profil à la main.", "For this computer only. You can still switch profiles by hand.")}</p>
          <select
            class="field"
            aria-labelledby="settings-opening"
            value={opening.kind}
            onchange={(event) => setOpening({ kind: event.currentTarget.value as Opening["kind"] })}
          >
            <option value="last">{t("Le dernier utilisé", "The last one used")}</option>
            <option value="always">{t("Toujours le même", "Always the same")}</option>
            <option value="hours">{t("Selon l'heure", "Based on the time")}</option>
          </select>
          {#if opening.kind !== "last"}
            <div class="opening">
              {@render choice(t("Profil", "Profile"), opening.profile, (profile) => setOpening({ profile }))}
              {#if opening.kind === "hours"}
                <span>{t("de", "from")}</span>
                <input
                  class="field"
                  type="time"
                  aria-label={t("Début", "Start")}
                  value={opening.from}
                  onchange={(event) => event.currentTarget.value && setOpening({ from: event.currentTarget.value })}
                />
                <span>{t("à", "to")}</span>
                <input
                  class="field"
                  type="time"
                  aria-label={t("Fin", "End")}
                  value={opening.to}
                  onchange={(event) => event.currentTarget.value && setOpening({ to: event.currentTarget.value })}
                />
                <div class="days" role="group" aria-label={t("Jours", "Days")}>
                  {#each DAYS as [day, letter, name] (day)}
                    <label title={name}>
                      <input
                        class="sr-only"
                        type="checkbox"
                        aria-label={name}
                        checked={opening.days.includes(day)}
                        onchange={() =>
                          setOpening({
                            days: opening.days.includes(day)
                              ? opening.days.filter((other) => other !== day)
                              : [...opening.days, day],
                          })}
                      />{letter}
                    </label>
                  {/each}
                </div>
                <span>{t("Sinon", "Otherwise")}</span>
                {@render choice(t("Profil le reste du temps", "Profile the rest of the time"), opening.other, (other) => setOpening({ other }))}
              {/if}
            </div>
          {/if}
        </section>
      {/if}

      <section aria-labelledby="settings-trash">
        <h2 id="settings-trash">{t("Corbeille", "Trash")}</h2>
        <p>{t("Chaque note ou carnet supprimé y reste le temps choisi. Le réglage vaut pour tous tes PC.", "Each deleted note or notebook stays there for the time you choose. This applies to all your computers.")}</p>
        <TrashDays />
      </section>

      <section aria-labelledby="settings-server">
        <h2 id="settings-server">{t("Serveur", "Server")}</h2>
        <p class={{ failed: server.link.state === "failed", linked: server.link.state === "connected" }} role="status">{link}</p>
        <form
          class="server"
          onsubmit={(event) => {
            event.preventDefault();
            void connect({ url: url.trim(), token: token.trim() });
          }}
        >
          <label for="server-url">{t("Adresse", "Address")}</label>
          <input id="server-url" class="field" placeholder={t("https://notes.exemple.fr", "https://notes.example.com")} autocomplete="off" spellcheck="false" bind:value={url} />
          <label for="server-token">{t("Jeton", "Token")}</label>
          <input id="server-token" class="field" type="password" autocomplete="off" bind:value={token} />
          {#if refusal}<p class="failed" role="alert">{refusal}</p>{/if}
          <div class="line">
            <button class="button strong" disabled={busy || !url.trim() || !token.trim()}>{t("Relier", "Connect")}</button>
            {#if server.saved}
              <button type="button" class="button" disabled={busy} onclick={() => connect(null)}>{t("Oublier ce serveur", "Forget this server")}</button>
            {/if}
          </div>
        </form>
      </section>

      <section aria-labelledby="settings-pairing">
        <h2 id="settings-pairing">{t("Relier un autre PC", "Set up another computer")}</h2>
        {#if remote === null}
          <p>{t("Tes notes ne sont que sur ce PC, sans dépôt GitHub : un autre PC n'aurait rien à récupérer.", "Your notes are only on this computer, with no GitHub repository: another computer would have nothing to fetch.")}</p>
        {:else}
          <p>
            {t(`Copie ce code, puis colle-le au premier lancement de Notes sur l'autre PC. Il contient l'adresse de ton dépôt${server.saved ? " et le jeton du serveur : garde-le pour toi" : ""}. L'autre PC devra aussi être connecté à GitHub.`, `Copy this code, then paste it the first time you open Notes on the other computer. It contains the address of your repository${server.saved ? " and the server token: keep it to yourself" : ""}. The other computer must also be connected to GitHub.`)}
          </p>
          <div class="line keys">
            <button class="button strong" disabled={!remote} onclick={copyPairing}>{t("Copier le code", "Copy the code")}</button>
            <span class="linked copied" role="status">{copied ? t("Copié", "Copied") : ""}</span>
          </div>
        {/if}
        {#if copyRefusal}<p class="failed" role="alert">{copyRefusal}</p>{/if}
      </section>

      <section aria-labelledby="settings-version">
        <h2 id="settings-version">Version{#await getVersion() then version}&nbsp;{version}{/await}</h2>
        <p class={{ failed: stage.at === "failed" }} role="status">{news}</p>
        <div class="line keys">
          {#if "version" in stage && stage.version}
            <button class="button strong" disabled={updates.busy} onclick={() => updates.install()}>
              {stage.at === "downloading" ? t(`${stage.percent} %`, `${stage.percent}%`) : stage.at === "failed" ? t("Réessayer", "Try again") : t("Installer et redémarrer", "Install and restart")}
            </button>
            {#if stage.at === "failed"}
              <button class="button" onclick={() => updates.fetchByHand()}>{t("Télécharger l'installeur", "Download the installer")}</button>
            {/if}
          {:else}
            <button class="button strong" disabled={updates.busy} onclick={() => updates.check(false)}>
              {stage.at === "checking" ? t("Recherche…", "Checking…") : t("Chercher une mise à jour", "Check for updates")}
            </button>
          {/if}
        </div>
      </section>

      <div class="actions">
        <button class="button primary" onclick={() => dialog?.close()}>{t("Terminé", "Done")}</button>
      </div>
    </div>
  {/if}
</dialog>

<style>
  .opening {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.5rem;
  }

  .language {
    align-items: center;
  }

  .days {
    display: flex;
    gap: 0.2rem;
    width: 100%;

    & label {
      position: relative;
      display: grid;
      place-items: center;
      width: 1.9rem;
      height: 1.75rem;
      border-radius: 6px;
      background: var(--hover);
    }
    & label:has(:checked) {
      color: var(--on-accent);
      background: var(--accent);
    }
    & label:has(:focus-visible) {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
  }

  dialog {
    width: min(35rem, 92vw);
    max-height: 88dvh;
    padding: 0;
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

  .box {
    display: grid;
    gap: 1.5rem;
    padding: 1.1rem 1.25rem;
  }

  h1 {
    outline: none;
    font-size: 1.0625rem;
    font-weight: 650;
  }

  h2 {
    font-size: 0.875rem;
    font-weight: 650;
  }

  section {
    display: grid;
    gap: 0.5rem;
  }

  p,
  small,
  label {
    color: color-mix(in oklab, var(--muted) 85%, var(--text));
  }

  ul {
    display: grid;
    gap: 0.5rem;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 5.5rem;
    align-items: center;
    gap: 0.6rem;

    & > :last-child {
      justify-self: end;
    }
    & small {
      font-size: 0.8125rem;
      font-variant-numeric: tabular-nums;
    }
  }

  .line {
    display: flex;
    gap: 0.4rem;

    & .field {
      flex: 1;
    }
  }

  .keys {
    margin-left: -0.6rem;
  }

  .copied {
    align-self: center;
  }

  .server {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 0.5rem 0.75rem;

    & > :is(.line, p) {
      grid-column: 2;
    }
    & .line {
      margin-left: -0.6rem;
    }
  }

  .strong {
    color: var(--accent);
    font-weight: 600;
  }

  .linked {
    color: var(--success);
  }

  .failed {
    color: var(--danger);
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;

    & .primary {
      margin-left: auto;
    }
  }
</style>
