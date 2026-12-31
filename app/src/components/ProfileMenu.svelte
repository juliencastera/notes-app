<script lang="ts">
  import { ChevronsUpDown, Keyboard, Plus, Settings2 } from "@lucide/svelte";

  import { keymap } from "../lib/keymap.svelte";
  import { store } from "../lib/store.svelte";
  import { ui } from "../lib/ui.svelte";
  import Hint from "./Hint.svelte";
  import { t } from "../lib/lang";

  const current = $derived(store.profile);
  let menu = $state<HTMLElement>();
  let trigger = $state<HTMLButtonElement>();
  let open = $state(false);

  function run(action: () => void) {
    menu?.hidePopover();
    action();
  }

  function enter() {
    menu?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }

  function onkeydown(event: KeyboardEvent) {
    const items = [...menu!.querySelectorAll<HTMLElement>("[role^=menuitem]")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
    if (event.key === "Tab") menu?.hidePopover();
    if (next === undefined) return;
    event.preventDefault();
    items.at(next % items.length)?.focus();
  }
</script>

<button
  bind:this={trigger}
  class="trigger"
  title={keymap.tip(t("Changer de profil", "Switch profile"), "profile.next")}
  popovertarget="profile-menu"
  aria-haspopup="menu"
  aria-expanded={open}
  onkeydown={(event) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    if (!open) menu?.showPopover();
    enter();
  }}
>
  <i data-profile={current.color}></i><b><span>{current.title}</span>{#if store.following}<Hint id="profile.next" />{/if}</b><ChevronsUpDown size={14} />
</button>
<div
  bind:this={menu}
  id="profile-menu"
  class="popup"
  popover="auto"
  role="menu"
  tabindex="-1"
  aria-label={t("Profils", "Profiles")}
  ontoggle={(event) => {
    open = event.newState === "open";
    // Ouvert au clavier : on entre dans le menu. À la souris, le focus reste où il est.
    if (open && trigger?.matches(":focus-visible")) enter();
  }}
  {onkeydown}
>
  {#each store.profiles as profile (profile.slug)}
    <button
      role="menuitemradio"
      tabindex="-1"
      aria-checked={profile.slug === current.slug}
      onpointermove={(event) => event.currentTarget.focus()}
      onclick={() => run(() => store.switchTo(profile.slug))}
    >
      <i data-profile={profile.color}></i><span>{profile.title}</span>
      {#if profile === store.following}<Hint id="profile.next" />{/if}
    </button>
  {/each}
  <hr aria-hidden="true" />
  <button
    role="menuitem"
    tabindex="-1"
    onpointermove={(event) => event.currentTarget.focus()}
    onclick={() => run(() => (ui.settings = "new-profile"))}
  >
    <Plus size={15} /><span>{t("Nouveau profil", "New profile")}</span><Hint id="profile.new" />
  </button>
  <button
    role="menuitem"
    tabindex="-1"
    onpointermove={(event) => event.currentTarget.focus()}
    onclick={() => run(() => (ui.settings = "open"))}
  >
    <Settings2 size={15} /><span>{t("Réglages", "Settings")}</span><Hint id="settings" />
  </button>
  <button
    role="menuitem"
    tabindex="-1"
    onpointermove={(event) => event.currentTarget.focus()}
    onclick={() => run(() => (ui.guide = true))}
  >
    <Keyboard size={15} /><span>{t("Guide des raccourcis", "Keyboard shortcuts")}</span><Hint id="shortcuts.guide" />
  </button>
</div>

<style>
  button {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    width: 100%;
    height: 1.95rem;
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
  }

  .trigger {
    height: 2.25rem;
    font-weight: 650;

    &:hover,
    &[aria-expanded="true"] {
      background: var(--hover);
    }
  }

  span {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Une seule rangée : à côté d'un nom long, le raccourci passe dessous, hors de vue. */
  b {
    flex: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    column-gap: 0.5rem;
    min-width: 0;
    height: 1.45em;
    overflow: hidden;
    font-weight: inherit;

    & span {
      flex: none;
      max-width: 100%;
    }
  }

  i {
    flex: none;
    width: 0.8rem;
    height: 0.8rem;
    margin: 0 0.05rem;
    border-radius: 50%;
    background: var(--profile);
  }

  .popup {
    inset: 3.1rem auto auto 0.6rem;
    width: max-content;
    min-width: 14rem;
    max-width: 26rem;
    max-height: calc(100dvh - 4rem);
    overflow-y: auto;

    & button:focus {
      outline: none;
      background: var(--hover);
    }
    & button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    & [aria-checked="true"] {
      font-weight: 650;
    }
  }

  hr {
    margin: 0.35rem 0.5rem;
    border: 0;
    border-top: 1px solid var(--line);
  }
</style>
