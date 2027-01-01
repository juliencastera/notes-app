<script lang="ts">
  import { ChevronDown, CloudOff, Compass, GitCompareArrows, Hash, ListTodo, Moon, NotebookText, Pin, Plus, RefreshCw, Share2, Sun, Trash2 } from "@lucide/svelte";

  import { tick } from "svelte";
  import { flip } from "svelte/animate";

  import { tagColors } from "../lib/colors.svelte";
  import { command } from "../lib/commands";
  import { shortDate } from "../lib/dates";
  import { edgeSpeed } from "../lib/drop";
  import { keymap } from "../lib/keymap.svelte";
  import { menu } from "../lib/menu.svelte";
  import { notebookMenu, tagMenu } from "../lib/menus";
  import { LOST, peersOf } from "../lib/notebooks";
  import { type Scope, store } from "../lib/store.svelte";
  import { theme } from "../lib/theme.svelte";
  import { ui } from "../lib/ui.svelte";
  import Hint from "./Hint.svelte";
  import NotebookLook from "./NotebookLook.svelte";
  import NotebookMark from "./NotebookMark.svelte";
  import ProfileMenu from "./ProfileMenu.svelte";
  import Splitter from "./Splitter.svelte";
  import { t } from "../lib/lang";

  let adding = $state(false);
  let name = $state("");
  let renaming = $state<string | null>(null);
  /** Carnet dont on choisit l'icône. */
  let looking = $state<string | null>(null);
  let scroller = $state<HTMLElement>();
  let list = $state<HTMLElement>();
  /** Lu par les lecteurs d'écran après un déplacement. */
  let said = $state("");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const current = (scope: Scope) =>
    store.view === "notes" &&
    !store.query &&
    scope.kind === store.scope.kind &&
    ("value" in scope ? scope.value : "") === ("value" in store.scope ? store.scope.value : "");

  /** Une note tenue à la souris doit pouvoir se poser partout : les sections s'ouvrent le temps du geste. */
  const open = (section: "notebooks" | "tags") => !ui.folded.has(section) || ui.carry !== null;

  const looked = $derived(store.notebooks.find((notebook) => notebook.slug === looking));

  const sync = $derived.by(() => {
    const { running, at, error, local } = store.sync;
    if (running) return { label: t("Synchronisation…", "Syncing…"), detail: "" };
    if (error) return { label: t("Non synchronisé", "Not synced"), detail: error };
    if (local) return { label: t("Sur ce PC", "On this computer"), detail: t("Tes notes ne sont que sur ce PC : aucun dépôt GitHub n'est relié", "Your notes are only on this computer: no GitHub repository is connected") };
    if (store.unsent) return { label: t("À envoyer", "To send"), detail: t("Partira tout seul dans quelques secondes", "Will be sent by itself in a few seconds") };
    if (!at) return { label: t("Synchroniser", "Sync"), detail: "" };
    return { label: t("À jour", "Up to date"), detail: t(`Synchronisé à ${shortDate(at.toISOString())}`, `Synced ${shortDate(at.toISOString())}`) };
  });

  function rename(slug: string, input: HTMLInputElement) {
    renaming = null;
    const title = input.value.trim();
    const current = store.notebooks.find((notebook) => notebook.slug === slug)?.title;
    if (title && title !== current) void store.renameNotebook(slug, title);
  }

  const rowOf = (slug: string) => list?.querySelector<HTMLElement>(`[data-slug="${CSS.escape(slug)}"]`);

  async function place(slug: string, to: number) {
    if (!store.moveNotebook(slug, to)) return;
    await tick();
    const row = rowOf(slug);
    row?.scrollIntoView({ block: "nearest" });
    // Changer de place dans la page fait perdre le focus.
    row?.querySelector("button")?.focus({ preventScroll: true });
    const peers = peersOf(store.notebooks, slug);
    said = t(`${peers[to]?.title}, position ${to + 1} sur ${peers.length}`, `${peers[to]?.title}, position ${to + 1} of ${peers.length}`);
  }

  const move = (slug: string, step: number) =>
    void place(slug, peersOf(store.notebooks, slug).findIndex((notebook) => notebook.slug === slug) + step);

  /** Appui sur un carnet : un clic, tant que la souris n'a pas bougé. */
  let press: { slug: string; pointer: number; y: number; scroll: number } | null = null;
  /** `shift` : de combien il suit la souris. `mark` : hauteur du repère dans la liste, absent s'il ne changerait pas de place. */
  let drag = $state.raw<{ slug: string; to: number; shift: number; mark: number | null } | null>(null);
  /** Le relâchement est suivi d'un clic, qui n'en est pas un. */
  let dragged = false;
  let pointerY = 0;

  function grab(event: PointerEvent, slug: string, order: number) {
    dragged = false;
    if (event.button !== 0 || event.pointerType === "touch" || order === LOST) return;
    press = { slug, pointer: event.pointerId, y: event.clientY, scroll: scroller!.scrollTop };
  }

  function follow(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (!press || event.pointerId !== press.pointer) return;
    pointerY = event.clientY;
    if (!drag) {
      if (Math.abs(pointerY - press.y) < 5) return;
      event.currentTarget.setPointerCapture(press.pointer);
      dragged = true;
      requestAnimationFrame(scroll);
    }
    aim();
  }

  function aim() {
    const { slug, y, scroll } = press!;
    const peers = peersOf(store.notebooks, slug);
    const from = peers.findIndex((notebook) => notebook.slug === slug);
    const others = peers.toSpliced(from, 1).map((notebook) => rowOf(notebook.slug)!);
    const at = pointerY - list!.getBoundingClientRect().top;
    const found = others.findIndex((row) => row.offsetTop + row.offsetHeight / 2 > at);
    const to = found < 0 ? others.length : found;
    const next = others[to];
    const last = others.at(-1);
    const mark = to === from ? null : next ? next.offsetTop : last!.offsetTop + last!.offsetHeight;
    drag = { slug, to, mark, shift: pointerY - y + scroller!.scrollTop - scroll };
  }

  /** Près d'un bord, la liste défile sous le carnet tenu. */
  function scroll() {
    if (!drag) return;
    const before = scroller!.scrollTop;
    scroller!.scrollTop += edgeSpeed(pointerY, scroller!.getBoundingClientRect());
    if (scroller!.scrollTop !== before) aim();
    requestAnimationFrame(scroll);
  }

  const carrying = $derived(ui.carry !== null);
  $effect(() => {
    if (!carrying) return;
    let frame = 0;
    const step = () => {
      const at = ui.carry;
      const box = scroller!.getBoundingClientRect();
      if (at && at.x < box.right) scroller!.scrollTop += edgeSpeed(at.y, box);
      frame = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(frame);
  });

  const drop = (target: string) => ({ "data-drop": target, "data-over": ui.carry?.over === target || undefined });

  function release() {
    const dropped = drag;
    press = drag = null;
    if (dropped?.mark != null) void place(dropped.slug, dropped.to);
  }

  function cancel() {
    press = drag = null;
  }

  async function add() {
    const title = name.trim();
    adding = false;
    name = "";
    if (!title) return;
    const { slug: profile } = store.profile;
    const slug = await store.createNotebook(title);
    // On a pu changer de profil entre-temps.
    if (slug && profile === store.profile.slug) store.show({ kind: "notebook", value: slug });
  }
</script>

<svelte:window
  onkeydowncapture={(event) => {
    if (!drag || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }}
/>

{#snippet fold(section: "notebooks" | "tags", title: string)}
  <h2>
    <button aria-expanded={open(section)} title={open(section) ? t("Replier", "Collapse") : t("Déplier", "Expand")} onclick={() => ui.fold(section)}>
      {title}<ChevronDown size={14} />
    </button>
  </h2>
{/snippet}

<nav class="sidebar" aria-label="Navigation">
  <div class="who"><ProfileMenu /></div>
  <ul class="go">
    <li>
      <button title={keymap.tip(command("palette").label, "palette")} aria-haspopup="dialog" onclick={command("palette").run}>
        <Compass size={16} /><span>{t("Aller à…", "Go to…")}</span><Hint id="palette" />
      </button>
    </li>
  </ul>
  <div class="scroll" bind:this={scroller}>
    <ul>
      <li>
        <!-- Depuis Todos ou la corbeille, le raccourci ramène d'abord au carnet qu'on regardait. -->
        <button
          title={store.view === "notes" || store.scope.kind === "all" ? keymap.tip(t("Voir toutes les notes", "See all notes"), "view.notes") : undefined}
          aria-current={current({ kind: "all" }) || undefined}
          onclick={() => store.show({ kind: "all" })}
        >
          <i class="tint" data-profile="blue"><NotebookText size={16} /></i><span>{t("Toutes les notes", "All notes")}</span>
          <small>{store.notes?.length ?? ""}</small>
        </button>
      </li>
      <li>
        <button
          title={keymap.tip(t("Voir les todos", "See the todos"), "view.todos")}
          aria-current={store.view === "todos" || undefined}
          onclick={() => (store.view = "todos")}
        >
          <i class="tint" data-profile="green"><ListTodo size={16} /></i><span>Todos</span>
          <small>{store.openTodos || ""}</small>
        </button>
      </li>
      {#if store.conflicts.length}
        <li>
          <button
            aria-current={current({ kind: "conflicts" }) || undefined}
            onclick={() => store.show({ kind: "conflicts" })}
          >
            <i class="tint" data-profile="orange"><GitCompareArrows size={16} /></i><span>{t("Conflits", "Conflicts")}</span>
            <small>{store.conflicts.length}</small>
          </button>
        </li>
      {/if}
      {#if store.shared.length}
        <li>
          <button aria-current={current({ kind: "shared" }) || undefined} onclick={() => store.show({ kind: "shared" })}>
            <i class="tint" data-profile="blue"><Share2 size={16} /></i><span>{t("Partagées", "Shared")}</span>
            <small>{store.shared.length}</small>
          </button>
        </li>
      {/if}
    </ul>

    <div class="heading">
      {@render fold("notebooks", t("Carnets", "Notebooks"))}
      <button
        class="button icon"
        title={t("Nouveau carnet", "New notebook")}
        aria-label={t("Nouveau carnet", "New notebook")}
        onclick={() => {
          ui.fold("notebooks", false);
          adding = true;
        }}
      >
        <Plus size={15} />
      </button>
    </div>
    <p class="sr-only" aria-live="polite">{said}</p>
    {#if open("notebooks")}
      <ul class="notebooks" bind:this={list} style:--landing={drag?.mark == null ? undefined : `${drag.mark}px`}>
        {#if adding}
          <li>
            <input
              class="field"
              aria-label={t("Nom du carnet", "Notebook name")}
              placeholder={t("Nom du carnet", "Notebook name")}
              {@attach (input) => input.focus()}
              bind:value={name}
              onblur={add}
              onkeydown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") {
                  name = "";
                  event.currentTarget.blur();
                }
              }}
            />
          </li>
        {/if}
        {#each store.notebooks as notebook (notebook.slug)}
          {const { slug, title } = $derived(notebook)}
          {const scope = $derived({ kind: "notebook", value: slug } as const)}
          <li
            data-slug={slug}
            {...drop(`notebook:${slug}`)}
            class={{ held: drag?.slug === slug }}
            style:translate={drag?.slug === slug ? `0 ${drag.shift}px` : undefined}
            animate:flip={{ duration: still ? 0 : 160 }}
          >
            {#if renaming === slug}
              <input
                class="field"
                aria-label={t("Nom du carnet", "Notebook name")}
                value={title}
                {@attach (input) => input.select()}
                onblur={(event) => rename(slug, event.currentTarget)}
                onkeydown={(event) => {
                  if (event.key === "Escape") event.currentTarget.value = title;
                  if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
                }}
              />
            {:else}
              <button
                aria-current={current(scope) || undefined}
                onclick={() => dragged || store.show(scope)}
                ondblclick={() => (renaming = slug)}
                onpointerdown={(event) => grab(event, slug, notebook.order)}
                onpointermove={follow}
                onpointerup={release}
                onlostpointercapture={cancel}
                onpointercancel={cancel}
                onkeydown={(event) => {
                  const step = keymap.is(event, "notebook.up") ? -1 : keymap.is(event, "notebook.down") ? 1 : 0;
                  if (!step) return;
                  event.preventDefault();
                  move(slug, step);
                }}
                oncontextmenu={(event) =>
                  menu.show(event, title, () =>
                    notebookMenu(slug, {
                      rename: () => (renaming = slug),
                      look: () => (looking = slug),
                      move: (step) => move(slug, step),
                    }),
                  )}
              >
                <NotebookMark {notebook} /><span>{title}</span>
                {#if notebook.pinned}<Pin size={13} aria-label={t("épinglé", "pinned")} />{/if}
              </button>
            {/if}
          </li>
        {:else}
          {#if store.notes === null}
            {#each [70, 55, 62] as width (width)}
              <li class="waiting"><div class="skeleton" style:width="{width}%"></div></li>
            {/each}
          {:else if !adding}
            <li class="hint">{t("Range tes notes par sujet avec le bouton +", "Organize your notes by topic with the + button")}</li>
          {/if}
        {/each}
      </ul>
    {/if}

    {#if store.tags.length}
      <div class="heading">{@render fold("tags", "Tags")}</div>
    {/if}
    {#if store.tags.length && open("tags")}
      <ul>
        {#each store.tags as [tag, count] (tag)}
          {const scope = $derived({ kind: "tag", value: tag } as const)}
          <li {...drop(`tag:${tag}`)}>
            <button
              aria-current={current(scope) || undefined}
              onclick={() => store.show(scope)}
              oncontextmenu={(event) => menu.show(event, `#${tag}`, () => tagMenu(tag))}
            >
              <i class="tint" data-profile={tagColors.of(tag)}><Hash size={16} /></i><span>{tag}</span><small>{count}</small>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <ul class="bin">
    <li {...drop("trash")}>
      <button
        title={keymap.tip(t("Voir la corbeille", "See the trash"), "view.trash")}
        aria-current={store.view === "trash" || undefined}
        onclick={() => (store.view = "trash")}
      >
        <Trash2 size={16} /><span>{t("Corbeille", "Trash")}</span>
        <small>{store.bins.length || ""}</small>
      </button>
    </li>
  </ul>

  <footer>
    <button
      class={["button", "sync", { failed: store.sync.error }]}
      title="{sync.detail && `${sync.detail}\n`}{keymap.tip(t("Synchroniser maintenant", "Sync now"), "sync")}"
      onclick={() => store.syncNow()}
    >
      <span class={["spin", { on: store.sync.running }]}>
        {#if store.sync.error && !store.sync.running}<CloudOff size={15} />{:else}<RefreshCw size={15} />{/if}
      </span>
      <span class="label">{sync.label}</span>
    </button>
    <button class="button icon" title={keymap.tip(t("Thème clair ou sombre", "Light or dark theme"), "theme")} aria-label={t("Changer de thème", "Switch theme")} onclick={() => theme.toggle()}>
      {#if theme.scheme === "dark"}<Moon size={16} />{:else}<Sun size={16} />{/if}
    </button>
  </footer>
  <Splitter pane="side" label={t("Largeur des carnets", "Width of the notebooks")} />
</nav>
{#if looked}
  <NotebookLook notebook={looked} row={rowOf(looked.slug)!} onclose={() => (looking = null)} />
{/if}

<style>
  .sidebar {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    background: var(--side);
    border-right: 1px solid var(--line);
  }

  .who {
    padding: 0.45rem 0.6rem 0;
  }

  .go {
    padding: 0.3rem 0.6rem 0;
  }

  .scroll {
    flex: 1;
    overflow-y: auto;
    padding: 0.6rem;
  }

  ul {
    list-style: none;
  }

  .bin {
    padding: 0.3rem 0.6rem;
  }

  .notebooks {
    position: relative;

    /* Où le carnet tenu se posera. */
    &[style*="--landing"]::after {
      content: "";
      position: absolute;
      inset: calc(var(--landing) - 1px) 0.25rem auto;
      height: 2px;
      border-radius: 1px;
      background: var(--accent);
      pointer-events: none;
      z-index: 2;
    }
  }

  [data-over] button {
    background: var(--selected);
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }

  .held {
    position: relative;
    z-index: 1;

    & button,
    & button:hover {
      background: color-mix(in oklab, var(--raised) 80%, transparent);
      box-shadow: var(--shadow);
      cursor: grabbing;
    }
  }

  li button {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    height: 1.875rem;
    padding: 0 0.5rem;
    border: 0;
    border-radius: 6px;
    background: transparent;
    text-align: left;
    cursor: default;

    & :global(svg) {
      flex: none;
      color: var(--muted);
    }
    &:hover {
      background: var(--hover);
    }
    &[aria-current] {
      background: var(--selected);
      font-weight: 600;
    }
    &[aria-current] :global(svg) {
      color: var(--accent);
    }
  }

  span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }

  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 1.875rem;
    margin-top: 1rem;
    padding-left: 0.5rem;
  }

  h2 {
    flex: 1;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--muted);

    & button {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      width: 100%;
      height: 1.875rem;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: default;

      &:hover {
        color: var(--text);
      }
      & :global(svg) {
        transition: rotate 0.12s;
      }
      &[aria-expanded="false"] :global(svg) {
        rotate: -90deg;
      }
    }
  }

  .hint {
    padding: 0.15rem 0.5rem;
    color: var(--muted);
    font-size: 0.8125rem;
  }

  .waiting {
    display: flex;
    align-items: center;
    height: 1.875rem;
    padding: 0 0.5rem;

    & .skeleton {
      height: 0.75rem;
    }
  }

  .field {
    width: 100%;
  }

  footer {
    display: flex;
    justify-content: space-between;
    padding: 0.5rem 0.6rem;
    border-top: 1px solid var(--line);

    & span {
      flex: none;
      display: grid;
    }
    /* Dans une fenêtre étroite, c'est le texte qui se coupe, jamais le bouton d'à côté. */
    & .sync {
      min-width: 0;
    }
    & .label {
      display: block;
      flex: 0 1 auto;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .failed {
    color: var(--danger);
  }

  .spin.on {
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      rotate: 1turn;
    }
  }
</style>
