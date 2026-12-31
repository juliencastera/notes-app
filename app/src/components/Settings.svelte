<script lang="ts">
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
        return "Tu as la dernière version.";
      case "ready":
        return `La version ${stage.version} est disponible. Tes notes et tes réglages restent en place.`;
      case "downloading":
        return `Téléchargement de la version ${stage.version}…`;
      case "installing":
        return `Installation de la version ${stage.version}. Notes va redémarrer.`;
      case "failed":
        return `${stage.version ? `Version ${stage.version} non installée` : "Vérification impossible"} : ${stage.reason}.`;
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
      copyRefusal = `Copie impossible : ${String(error)}`;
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
    if (!live && binned) return `${tally(0, binned)} à la corbeille`;
    return tally(0, live) || (slug === DEFAULT_PROFILE ? "Aucune note" : "");
  };

  const keys = $derived.by(() => {
    const changed = [...keymap.keys.values()].filter(({ origin }) => origin !== "default").length;
    const count = changed ? `${changed} ${changed > 1 ? "raccourcis changés" : "raccourci changé"}. ` : "";
    return count + (keymap.mode === "local" ? "Ce PC garde les siens, sans les synchroniser." : "Synchronisés avec tes autres PC.");
  });

  const link = $derived(
    server.link.state === "connected"
      ? "Relié. Les changements faits sur un autre PC arrivent tout de suite."
      : server.link.state === "connecting"
        ? "Connexion…"
        : server.link.state === "failed"
          ? `Pas de liaison (${server.link.reason}). Nouvel essai automatique, la synchro continue sans lui.`
          : "Facultatif. Avec lui, les changements faits sur un autre PC arrivent tout de suite.",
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
    url = server.saved?.url ?? "";
    token = server.saved?.token ?? "";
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

  const DAYS = [
    [1, "L", "Lundi"],
    [2, "M", "Mardi"],
    [3, "M", "Mercredi"],
    [4, "J", "Jeudi"],
    [5, "V", "Vendredi"],
    [6, "S", "Samedi"],
    [0, "D", "Dimanche"],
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
      <h1 id="settings-title" tabindex="-1">Réglages</h1>

      <section aria-labelledby="settings-look">
        <h2 id="settings-look">Apparence</h2>
        <p>Réglage propre à ce PC.</p>
        <Themes />
      </section>

      <section aria-labelledby="settings-keys">
        <h2 id="settings-keys">Raccourcis</h2>
        <p>{keys}</p>
        <div class="line keys">
          <button class="button strong" onclick={() => (ui.shortcuts = true)}>Personnaliser les raccourcis</button>
          <button class="button" onclick={() => (ui.guide = true)}>Voir le guide</button>
        </div>
      </section>

      <section aria-labelledby="settings-profiles">
        <h2 id="settings-profiles">Profils</h2>
        <p>Chaque profil montre ses notes, ses todos et ses carnets à part. Ils partagent le même dépôt GitHub.</p>
        <ul>
          {#each store.profiles as { slug, title, color } (slug)}
            {const held = $derived(holds(slug))}
            <li>
              <input
                class="field"
                aria-label="Nom du profil"
                value={title}
                onchange={(event) => rename(slug, event.currentTarget)}
              />
              <Colors name="color-{slug}" value={color} onchange={(chosen) => store.editProfile(slug, { color: chosen })} />
              {#if held}
                <small>{held}</small>
              {:else}
                <button class="button" aria-label="Supprimer le profil {title}" onclick={() => store.removeProfile(slug)}>
                  Supprimer
                </button>
              {/if}
            </li>
          {/each}
        </ul>
        <form class="line" onsubmit={add}>
          <input id="new-profile" class="field" aria-label="Nom du nouveau profil" placeholder="Nouveau profil, ex. Pro" bind:value={name} />
          <button class="button strong" disabled={!name.trim()}>Ajouter</button>
        </form>
      </section>

      {#if store.profiles.length > 1}
        <section aria-labelledby="settings-opening">
          <h2 id="settings-opening">Profil à l'ouverture</h2>
          <p>Réglage propre à ce PC. Tu peux toujours changer de profil à la main.</p>
          <select
            class="field"
            aria-labelledby="settings-opening"
            value={opening.kind}
            onchange={(event) => setOpening({ kind: event.currentTarget.value as Opening["kind"] })}
          >
            <option value="last">Le dernier utilisé</option>
            <option value="always">Toujours le même</option>
            <option value="hours">Selon l'heure</option>
          </select>
          {#if opening.kind !== "last"}
            <div class="opening">
              {@render choice("Profil", opening.profile, (profile) => setOpening({ profile }))}
              {#if opening.kind === "hours"}
                <span>de</span>
                <input
                  class="field"
                  type="time"
                  aria-label="Début"
                  value={opening.from}
                  onchange={(event) => event.currentTarget.value && setOpening({ from: event.currentTarget.value })}
                />
                <span>à</span>
                <input
                  class="field"
                  type="time"
                  aria-label="Fin"
                  value={opening.to}
                  onchange={(event) => event.currentTarget.value && setOpening({ to: event.currentTarget.value })}
                />
                <div class="days" role="group" aria-label="Jours">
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
                <span>Sinon</span>
                {@render choice("Profil le reste du temps", opening.other, (other) => setOpening({ other }))}
              {/if}
            </div>
          {/if}
        </section>
      {/if}

      <section aria-labelledby="settings-trash">
        <h2 id="settings-trash">Corbeille</h2>
        <p>Chaque note ou carnet supprimé y reste le temps choisi. Le réglage vaut pour tous tes PC.</p>
        <TrashDays />
      </section>

      <section aria-labelledby="settings-server">
        <h2 id="settings-server">Serveur</h2>
        <p class={{ failed: server.link.state === "failed", linked: server.link.state === "connected" }} role="status">{link}</p>
        <form
          class="server"
          onsubmit={(event) => {
            event.preventDefault();
            void connect({ url: url.trim(), token: token.trim() });
          }}
        >
          <label for="server-url">Adresse</label>
          <input id="server-url" class="field" placeholder="https://notes.exemple.fr" autocomplete="off" spellcheck="false" bind:value={url} />
          <label for="server-token">Jeton</label>
          <input id="server-token" class="field" type="password" autocomplete="off" bind:value={token} />
          {#if refusal}<p class="failed" role="alert">{refusal}</p>{/if}
          <div class="line">
            <button class="button strong" disabled={busy || !url.trim() || !token.trim()}>Relier</button>
            {#if server.saved}
              <button type="button" class="button" disabled={busy} onclick={() => connect(null)}>Oublier ce serveur</button>
            {/if}
          </div>
        </form>
      </section>

      <section aria-labelledby="settings-pairing">
        <h2 id="settings-pairing">Relier un autre PC</h2>
        {#if remote === null}
          <p>Ce coffre n'a pas de dépôt GitHub : un autre PC n'aurait rien à récupérer.</p>
        {:else}
          <p>
            Copie ce code, puis colle-le au premier lancement de Notes sur l'autre PC. Il contient l'adresse de ton dépôt{server.saved
              ? " et le jeton du serveur : garde-le pour toi"
              : ""}. L'autre PC devra aussi être connecté à GitHub.
          </p>
          <div class="line keys">
            <button class="button strong" disabled={!remote} onclick={copyPairing}>Copier le code</button>
            <span class="linked copied" role="status">{copied ? "Copié" : ""}</span>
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
              {stage.at === "downloading" ? `${stage.percent} %` : stage.at === "failed" ? "Réessayer" : "Installer et redémarrer"}
            </button>
            {#if stage.at === "failed"}
              <button class="button" onclick={() => updates.fetchByHand()}>Télécharger l'installeur</button>
            {/if}
          {:else}
            <button class="button strong" disabled={updates.busy} onclick={() => updates.check(false)}>
              {stage.at === "checking" ? "Recherche…" : "Chercher une mise à jour"}
            </button>
          {/if}
        </div>
      </section>

      <div class="actions">
        <button class="button primary" onclick={() => dialog?.close()}>Terminé</button>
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
