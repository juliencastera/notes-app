<script lang="ts">
  import { CircleOff, Cloud, Keyboard, Lock, Monitor, RotateCcw, Search, TriangleAlert } from "@lucide/svelte";
  import { tick } from "svelte";
  import { slide } from "svelte/transition";

  import { keymap } from "../lib/keymap.svelte";
  import { assign, forgetLocal, inherited, reset, resetAll } from "../lib/rebind";
  import {
    allKeys,
    CATEGORIES,
    comboOf,
    examine,
    heldKeys,
    type Origin,
    PLACES,
    SHORTCUTS,
    type Shortcut,
    shortcutOf,
    type Verdict,
    warningOf,
    written,
  } from "../lib/shortcuts";
  import { fold } from "../lib/store.svelte";
  import { ui } from "../lib/ui.svelte";
  import Keys from "./Keys.svelte";
  import { COLON, t } from "../lib/lang";

  const every: readonly Shortcut[] = SHORTCUTS;
  const duration = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 140;

  let dialog = $state<HTMLDialogElement>();
  let list = $state<HTMLElement>();
  let search = $state<HTMLInputElement>();
  /** Ce qui vient de changer, dit aussi aux lecteurs d'écran. */
  let news = $state("");

  /* ——— Recherche ——— */

  let query = $state("");
  /** Recherche en appuyant sur les touches. */
  let byKeys = $state(false);
  let sought = $state<string | null>(null);

  const groups = $derived.by(() => {
    const words = fold(query.trim()).split(/\s+/);
    const found = every.filter((shortcut) => {
      const { wanted } = keymap.keys.get(shortcut.id)!;
      if (byKeys) return !sought || wanted === sought || shortcut.more?.includes(sought);
      const text = fold([shortcut.label, CATEGORIES[shortcut.category], wanted ? written(wanted) : t("sans raccourci", "no shortcut")].join(" "));
      return words.every((word) => text.includes(word));
    });
    return Object.entries(CATEGORIES).map(([id, name]) => ({ name, shortcuts: found.filter(({ category }) => category === id) })).filter(
      ({ shortcuts }) => shortcuts.length,
    );
  });

  async function searchBy(keys: boolean) {
    byKeys = keys;
    query = "";
    sought = null;
    held = [];
    stop();
    await tick();
    (keys ? document.querySelector<HTMLElement>("#sought") : search)?.focus();
  }

  /* ——— Saisie d'une combinaison ——— */

  let editing = $state<string | null>(null);
  let held = $state.raw<string[]>([]);
  /** La combinaison frappée, quand elle demande une décision. `back` : elle vient d'une réinitialisation. */
  let attempt = $state.raw<{ combo: string | null; verdict: Verdict; back?: boolean } | null>(null);
  /** Pour ce PC seulement. */
  let here = $state(false);

  function edit(id: string, first: typeof attempt = null) {
    editing = id;
    attempt = first;
    held = [];
    here = keymap.keys.get(id)!.origin === "local";
    news = "";
    void tick().then(() => {
      document.querySelector<HTMLElement>("#stage")?.focus({ preventScroll: true });
    });
  }

  /** La saisie en entier, boutons compris. */
  function reveal() {
    list?.querySelector(".editing")?.scrollIntoView({ block: "nearest", behavior: duration ? "smooth" : "instant" });
  }

  function stop() {
    editing = attempt = null;
    held = [];
  }

  /** Ferme la saisie et rend le focus à la ligne. */
  function leave() {
    const id = editing;
    stop();
    document.querySelector<HTMLElement>(`[data-shortcut="${id}"]`)?.focus();
  }

  function tell(id: string, conflicts: readonly Shortcut[] = []) {
    const { key } = keymap.keys.get(id)!;
    const lost = conflicts.map(({ label }) => t(` « ${label} » n'a plus de raccourci.`, ` “${label}” no longer has a shortcut.`)).join("");
    news = `${shortcutOf(id).label}${COLON}${key ? written(key) : t("sans raccourci", "no shortcut")}.${lost}`;
  }

  function commit() {
    const id = editing!;
    const { combo, verdict, back } = attempt!;
    if (back) reset(id, verdict.conflicts);
    else assign(id, combo, here, verdict.conflicts);
    tell(id, verdict.conflicts);
    leave();
  }

  function propose(combo: string) {
    const verdict = examine(editing!, combo, keymap.keys);
    attempt = { combo, verdict };
    if (!verdict.refusal && !verdict.conflicts.length && !verdict.warning) commit();
    else void tick().then(reveal);
  }

  function disable(id: string, only = keymap.keys.get(id)!.origin === "local") {
    assign(id, null, only);
    tell(id);
    if (editing) leave();
  }

  function restore(id: string) {
    const combo = inherited(id);
    const conflicts = combo ? examine(id, combo, keymap.keys).conflicts : [];
    if (conflicts.length) return edit(id, { combo, verdict: { conflicts }, back: true });
    reset(id);
    tell(id);
  }

  /** Rend la combinaison frappée, sinon garde à l'écran les touches tenues. Tab continue à passer d'un bouton à l'autre. */
  function listen(event: KeyboardEvent): string | null {
    if (event.key === "Tab" && !heldKeys(event).some((key) => key !== "Shift")) return null;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return null;
    held = heldKeys(event);
    return comboOf(event);
  }

  function onstage(event: KeyboardEvent) {
    const combo = listen(event);
    const pending = attempt && !attempt.verdict.refusal;
    if (combo === "Escape") return leave();
    if (combo === "Enter" && pending) return commit();
    if (event.metaKey && !/Mac/.test(navigator.userAgent))
      attempt = { combo: null, verdict: { refusal: t("La touche Windows appartient au système : choisis Ctrl ou Alt.", "The Windows key belongs to the system: use Ctrl or Alt."), conflicts: [] } };
    else if (event.getModifierState("AltGraph"))
      attempt = { combo: null, verdict: { refusal: t("AltGr sert à taper des caractères : choisis Ctrl ou Alt.", "AltGr is for typing characters: use Ctrl or Alt."), conflicts: [] } };
    else if (combo) propose(combo);
    else if (held.length) attempt = null;
  }

  function onsought(event: KeyboardEvent) {
    const combo = listen(event);
    if (combo === "Escape") return void searchBy(false);
    if (combo) sought = combo;
  }

  const hearing = {
    onfocus: () => (keymap.listening = true),
    onblur: () => {
      keymap.listening = false;
      held = [];
    },
    onkeyup: (event: KeyboardEvent) => (held = heldKeys(event)),
  };

  /** Dans la liste : flèches pour passer d'une ligne à l'autre, Suppr pour désactiver, Retour arrière pour réinitialiser. */
  function onlist(event: KeyboardEvent) {
    const from = event.target as HTMLElement;
    const id = from.dataset.shortcut;
    if (!id || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const rows = [...list!.querySelectorAll<HTMLElement>("[data-shortcut]")];
    const at = rows.indexOf(from);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
    const { wanted, origin } = keymap.keys.get(id)!;
    if (to !== undefined) rows[Math.min(Math.max(to, 0), rows.length - 1)]?.focus();
    else if (event.key === "Delete") wanted && disable(id);
    else if (event.key === "Backspace") origin !== "default" && restore(id);
    else return;
    event.preventDefault();
  }

  /* ——— Ensemble ——— */

  const mine = $derived(every.filter(({ id }) => id in keymap.local).length);
  const shared = $derived(every.filter(({ id }) => id in keymap.synced).length);
  const changed = $derived(mine > 0 || (keymap.mode === "synced" && shared > 0));
  const plural = (count: number, one: string, many: string) => (count > 1 ? `${count} ${many}` : `${count} ${one}`);

  const explained = $derived(
    keymap.mode === "synced"
      ? t("Un raccourci changé ici change sur tous tes PC. Ceux marqués Local valent seulement ici et passent devant.", "A shortcut changed here changes on all your computers. Those marked Local only apply here and take priority.")
      : t(`Ce PC n'envoie et ne reçoit aucun raccourci.${shared ? ` ${plural(shared, "raccourci synchronisé est ignoré", "raccourcis synchronisés sont ignorés")}, sans être effacé${shared > 1 ? "s" : ""}.` : ""}`, `This computer neither sends nor receives shortcuts.${shared ? ` ${plural(shared, "synced shortcut is ignored", "synced shortcuts are ignored")}, but not erased.` : ""}`),
  );

  function askForget() {
    ui.question = {
      title: t("Oublier les raccourcis de ce PC ?", "Forget this computer's shortcuts?"),
      text: t(`${plural(mine, "raccourci local s'efface", "raccourcis locaux s'effacent")}. Ce PC reprend ceux de tes autres PC.`, `${plural(mine, "local shortcut will be erased", "local shortcuts will be erased")}. This computer goes back to those of your other computers.`),
      action: t("Oublier", "Forget"),
      run: () => {
        forgetLocal();
        news = t("Ce PC suit de nouveau tes autres PC.", "This computer follows your other computers again.");
      },
    };
  }

  function askReset() {
    ui.question = {
      title: t("Remettre toutes les touches d'origine ?", "Restore all the original keys?"),
      text:
        keymap.mode === "synced"
          ? t("Tes changements s'effacent sur tous tes PC, ainsi que ceux propres à celui-ci.", "Your changes are erased on all your computers, along with those specific to this one.")
          : t("Les raccourcis propres à ce PC s'effacent. Ceux de tes autres PC ne bougent pas.", "The shortcuts specific to this computer are erased. Those of your other computers don't change."),
      action: t("Réinitialiser", "Reset"),
      run: () => {
        resetAll();
        news = t("Toutes les touches d'origine sont revenues.", "All the original keys are back.");
      },
    };
  }

  const ORIGINS: Record<Origin, string> = { default: t("Défaut", "Default"), synced: t("Synchronisé", "Synced"), local: "Local" };

  $effect(() => {
    if (!ui.shortcuts) return;
    dialog?.showModal();
    search?.focus();
  });
</script>

<dialog
  bind:this={dialog}
  aria-labelledby="shortcuts-title"
  oncancel={(event) => keymap.listening && event.preventDefault()}
  onclose={() => {
    ui.shortcuts = keymap.listening = byKeys = false;
    query = news = "";
    sought = null;
    stop();
  }}
  onclick={(event) => event.target === dialog && dialog?.close()}
>
  {#if ui.shortcuts}
    <div class="box">
      <header>
        <div class="title">
          <h1 id="shortcuts-title">{t("Raccourcis", "Shortcuts")}</h1>
          <div class="modes" role="group" aria-label={t("Portée des raccourcis", "Scope of the shortcuts")}>
            <button class="button" aria-pressed={keymap.mode === "synced"} onclick={() => keymap.setMode("synced")}>
              <Cloud size={14} />{t("Synchronisés", "Synced")}
            </button>
            <button class="button" aria-pressed={keymap.mode === "local"} onclick={() => keymap.setMode("local")}>
              <Monitor size={14} />{t("Locaux", "Local")}
            </button>
          </div>
        </div>
        <p>{explained}</p>
        <div class="find">
          {#if byKeys}
            <button
              id="sought"
              class="field"
              aria-label={t("Appuie sur les touches à chercher. Échap pour revenir à la recherche par nom.", "Press the keys to look for. Esc to go back to searching by name.")}
              onkeydown={onsought}
              {...hearing}
            >
              <Keyboard size={15} />
              {#if held.length}<Keys combo={held.join("+")} held />
              {:else if sought}<Keys combo={sought} />
              {:else}<span>{t("Appuie sur les touches à chercher", "Press the keys to look for")}</span>{/if}
            </button>
          {:else}
            <Search size={15} />
            <input
              bind:this={search}
              class="field"
              aria-label={t("Rechercher un raccourci", "Search for a shortcut")}
              placeholder={t("Rechercher par nom ou par catégorie", "Search by name or category")}
              bind:value={query}
              onkeydown={(event) => {
                if (event.key !== "Escape" || !query) return;
                event.preventDefault();
                query = "";
              }}
            />
          {/if}
          <button class="button" aria-pressed={byKeys} onclick={() => searchBy(!byKeys)}><Keyboard size={15} />{t("Par touches", "By keys")}</button>
        </div>
      </header>

      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="scroll" bind:this={list} onkeydown={onlist}>
        {#each groups as { name, shortcuts } (name)}
          <section aria-label={name}>
            <h2>{name}</h2>
            <ul>
              {#each shortcuts as shortcut (shortcut.id)}
                {const { id, label, context, fixed } = $derived(shortcut)}
                {const { wanted, origin, maskedBy } = $derived(keymap.keys.get(id)!)}
                {const caution = $derived(wanted && !fixed && !maskedBy ? warningOf(wanted) : undefined)}
                <li class={{ editing: editing === id }}>
                  <div class="row">
                    <div class="what">
                      <span>{label}</span>
                      {#if maskedBy}
                        <small class="warned caution">
                          <TriangleAlert size={13} />{t(`Inactif : « ${shortcutOf(maskedBy).label} » occupe ${written(wanted!)}`, `Inactive: “${shortcutOf(maskedBy).label}” uses ${written(wanted!)}`)}
                        </small>
                      {:else if caution}
                        <small class={["warned", { caution: origin !== "default" }]}><TriangleAlert size={13} />{caution}</small>
                      {:else if context !== "global"}<small>{PLACES[context]}</small>{/if}
                    </div>
                    {#if fixed}
                      <span class="fixed" title={t("Touche d'usage, qui ne se change pas", "Standard key, can't be changed")}><Lock size={13} /><span class="sr-only">{t("Fixe", "Fixed")}</span></span>
                      <span class="combos">{#each allKeys(shortcut, keymap.keys) as combo (combo)}<Keys {combo} />{/each}</span>
                    {:else}
                      <span class="origin" data-profile={origin === "local" ? "orange" : origin === "synced" ? "blue" : undefined}>
                        {#if origin === "synced"}<Cloud size={12} />{:else if origin === "local"}<Monitor size={12} />{/if}{ORIGINS[origin]}
                      </span>
                      <button
                        class={["keys", { masked: maskedBy }]}
                        data-shortcut={id}
                        aria-expanded={editing === id}
                        aria-label={t(`${label} : ${wanted ? written(wanted) : 'sans raccourci'}. Changer`, `${label}: ${wanted ? written(wanted) : 'no shortcut'}. Change`)}
                        title={t("Changer", "Change")}
                        onclick={() => (editing === id ? stop() : edit(id))}
                      >
                        {#if wanted}{#key wanted}<Keys combo={wanted} />{/key}{:else}<span>{t("Ajouter", "Add")}</span>{/if}
                      </button>
                      <span class="tools">
                        {#if origin !== "default"}
                          {const target = $derived(inherited(id))}
                          <button
                            class="button icon"
                            title={t(`Revenir à ${target ? written(target) : 'aucun raccourci'}`, `Go back to ${target ? written(target) : 'no shortcut'}`)}
                            aria-label={t(`Réinitialiser « ${label} »`, `Reset “${label}”`)}
                            onclick={() => restore(id)}><RotateCcw size={14} /></button
                          >
                        {/if}
                        {#if wanted}
                          <button class="button icon off" title={t("Désactiver", "Turn off")} aria-label={t(`Désactiver « ${label} »`, `Turn off “${label}”`)} onclick={() => disable(id)}>
                            <CircleOff size={14} />
                          </button>
                        {/if}
                      </span>
                    {/if}
                  </div>

                  {#if editing === id}
                    <div class="recorder" transition:slide={{ duration }} onintroend={reveal}>
                      <button
                        id="stage"
                        class={["stage", { refused: attempt?.verdict.refusal }]}
                        aria-label={t(`Nouvelle combinaison pour « ${label} ». Appuie sur les touches, Échap pour annuler.`, `New keys for “${label}”. Press them, or Esc to cancel.`)}
                        aria-describedby="verdict"
                        onkeydown={onstage}
                        {...hearing}
                      >
                        {#if held.length && !attempt}<Keys combo={held.join("+")} large held />
                        {:else if attempt?.combo}<Keys combo={attempt.combo} large />
                        {:else}<span>{t("Appuie sur la nouvelle combinaison", "Press the new keys")}</span>{/if}
                      </button>
                      <p id="verdict" role="status" class={{ caution: attempt }}>
                        {#if attempt?.verdict.refusal}{attempt.verdict.refusal}
                        {:else if attempt?.verdict.conflicts.length}
                          {t(`${written(attempt.combo!)} sert déjà à ${attempt.verdict.conflicts.map(({ label }) => `« ${label} »`).join(" et à ")}. Si tu remplaces, ${attempt.verdict.conflicts.length > 1 ? "ils n'auront" : "il n'aura"} plus de raccourci. ${attempt.verdict.warning ?? ""}`, `${written(attempt.combo!)} is already used for ${attempt.verdict.conflicts.map(({ label }) => `“${label}”`).join(" and ")}. If you replace it, ${attempt.verdict.conflicts.length > 1 ? "they" : "it"} will have no shortcut left. ${attempt.verdict.warning ?? ""}`)}
                        {:else if attempt?.verdict.warning}{attempt.verdict.warning}
                        {:else}{t("Échap annule.", "Esc to cancel.")}{/if}
                      </p>
                      <div class="choices">
                        {#if keymap.mode === "synced" && !attempt?.back}
                          <label><input type="checkbox" bind:checked={here} />{t("Pour ce PC seulement", "On this computer only")}</label>
                        {/if}
                        <button class="button" onclick={leave}>{t("Annuler", "Cancel")}</button>
                        {#if attempt && !attempt.verdict.refusal}
                          <button class="button primary" onclick={commit}>
                            {attempt.verdict.conflicts.length ? t("Remplacer", "Replace") : t("Utiliser quand même", "Use anyway")}
                          </button>
                        {:else if wanted}
                          <button class="button" onclick={() => disable(id, here)}>{t("Sans raccourci", "No shortcut")}</button>
                        {/if}
                      </div>
                    </div>
                  {/if}
                </li>
              {/each}
            </ul>
          </section>
        {:else}
          <p class="none">
            {#if byKeys && sought}<Keys combo={sought} /> {t("est libre : aucun raccourci ne s'en sert.", "is free: no shortcut uses it.")}
            {:else}{t(`Aucun raccourci ne correspond à « ${query} ».`, `No shortcut matches “${query}”.`)}{/if}
          </p>
        {/each}
      </div>

      <footer>
        <p role="status">{news}</p>
        {#if keymap.mode === "synced" && mine}<button class="button" onclick={askForget}>{t("Oublier ceux de ce PC", "Forget this computer's")}</button>{/if}
        <button class="button" disabled={!changed} onclick={askReset}>{t("Tout réinitialiser", "Reset all")}</button>
        <button class="button" onclick={() => (ui.guide = true)}>Guide</button>
        <button class="button primary" onclick={() => dialog?.close()}>{t("Terminé", "Done")}</button>
      </footer>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(48rem, 94vw);
    height: min(46rem, 90dvh);
    max-height: none;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 14px;
    color: var(--text);
    background: var(--raised);
    box-shadow: var(--shadow);

    &::backdrop {
      background: var(--scrim);
    }
  }

  .box {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    height: 100%;
  }

  header {
    display: grid;
    gap: 0.6rem;
    padding: 1rem 1.25rem 0.85rem;
    border-bottom: 1px solid var(--line);
  }

  .title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
  }

  h1 {
    font-size: 1.0625rem;
    font-weight: 650;
  }

  h2 {
    margin-bottom: 0.25rem;
    font-size: 0.875rem;
    font-weight: 650;
  }

  p,
  small,
  label {
    color: color-mix(in oklab, var(--muted) 85%, var(--text));
  }

  .find {
    position: relative;
    display: flex;
    align-items: center;
    gap: 0.4rem;

    & > :global(svg) {
      position: absolute;
      left: 0.65rem;
      color: var(--muted);
      pointer-events: none;
    }
    & .field {
      flex: 1;
      min-width: 0;
      height: 2.1rem;
    }
    & input {
      padding-left: 2.05rem;
    }
    & button.field {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      color: var(--muted);
      text-align: left;
    }
  }

  .scroll {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    overflow-y: auto;
    padding: 1rem 1.25rem 1.5rem;
    overscroll-behavior: contain;
  }

  ul {
    list-style: none;
  }

  li {
    margin: 0 -0.6rem;
    padding: 0 0.6rem;
    border-radius: 9px;

    &:hover {
      background: var(--hover);
    }
    &.editing {
      margin-block: 0.3rem;
      background: var(--panel);
      outline: 1px solid var(--line);
    }
  }

  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto 10.5rem 3.9rem;
    align-items: center;
    gap: 0.75rem;
    min-height: 2.6rem;
    padding: 0.25rem 0;
  }

  .what {
    display: grid;
  }

  small {
    font-size: 0.8125rem;
  }

  .caution {
    color: var(--warning);
  }

  small.warned {
    display: flex;
    align-items: baseline;
    gap: 0.3rem;

    & > :global(svg) {
      flex: none;
      translate: 0 2px;
    }
  }

  .origin {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.1rem 0.45rem;
    border-radius: 6px;
    color: var(--muted);
    font-size: 0.75rem;

    &[data-profile] {
      color: var(--ink);
      background: var(--wash);
      font-weight: 600;
    }
  }

  .fixed {
    padding-right: 0.45rem;
    color: var(--muted);
  }

  .combos {
    display: flex;
    flex-wrap: wrap;
    grid-column: 3 / -1;
    gap: 0.3rem 0.6rem;
    padding: 0.35rem;
  }

  .keys {
    display: flex;
    align-items: center;
    min-height: 2.1rem;
    padding: 0.25rem 0.35rem;
    border: 0;
    border-radius: 8px;
    background: none;
    cursor: pointer;

    &:hover,
    &[aria-expanded="true"] {
      background: var(--selected);
    }
    & > span:not(:global(.caps)) {
      padding: 0 0.35rem;
      color: var(--muted);
    }
    &.masked > :global(.caps) {
      opacity: 0.55;
      text-decoration: line-through;
    }
  }

  .tools {
    display: flex;
    justify-content: flex-end;
    color: var(--muted);
  }

  /* Une par ligne, ce serait un mur d'icônes : elle attend la souris ou le focus. */
  .off {
    opacity: 0;

    li:is(:hover, :focus-within) & {
      opacity: 1;
    }
  }

  .recorder {
    display: grid;
    gap: 0.6rem;
    padding: 0.25rem 0 0.75rem;
  }

  .stage {
    display: grid;
    place-items: center;
    min-height: 5rem;
    border: 1px dashed var(--control);
    border-radius: 10px;
    color: var(--muted);
    background: var(--page);

    &:focus {
      outline: 2px solid var(--accent);
      outline-offset: -1px;
    }
    &.refused {
      animation: shake 220ms var(--ease);
    }
  }

  @keyframes shake {
    25% {
      translate: -4px;
    }
    75% {
      translate: 4px;
    }
  }

  .choices {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.4rem;

    & label {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      margin-right: auto;
    }
    & input {
      margin: 0;
    }
  }

  .none {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 3rem 0;
  }

  footer {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.7rem 1.25rem;
    border-top: 1px solid var(--line);

    & p {
      flex: 1;
      min-width: 0;
    }
  }

  @media (width < 760px) {
    .row {
      grid-template-columns: minmax(0, 1fr) auto auto 3.9rem;
    }
  }
</style>
