<script lang="ts">
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { onMount } from "svelte";

  import Carried from "./components/Carried.svelte";
  import Compare from "./components/Compare.svelte";
  import Confirm from "./components/Confirm.svelte";
  import Joplin from "./components/Joplin.svelte";
  import Menu from "./components/Menu.svelte";
  import NoteList from "./components/NoteList.svelte";
  import NotePane from "./components/NotePane.svelte";
  import Palette from "./components/Palette.svelte";
  import Past from "./components/Past.svelte";
  import Settings from "./components/Settings.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import Toasts from "./components/Toasts.svelte";
  import Todos from "./components/Todos.svelte";
  import Trash from "./components/Trash.svelte";
  import Welcome from "./components/Welcome.svelte";
  import { commands, matches } from "./lib/commands";
  import { menu } from "./lib/menu.svelte";
  import { checkVersion, server } from "./lib/server.svelte";
  import { store } from "./lib/store.svelte";
  import { ui } from "./lib/ui.svelte";

  /** Mode concentration ; sans note à l'écran, il attend. */
  const alone = $derived(ui.focus && store.view === "notes" && store.selectedId !== null);

  $effect(() => {
    document.documentElement.dataset.profile = store.profile.color;
  });

  onMount(() => {
    void store.start();
    void checkVersion(true);
    const listening = server.start();
    const window = getCurrentWindow();
    // Rien de ce qui vient d'être écrit ne se perd à la fermeture.
    const closing = window.onCloseRequested(async (event) => {
      if (await store.flushAll()) {
        if (!store.leaving) return;
        // La fenêtre disparaît tout de suite ; l'envoi se termine derrière elle, sans s'éterniser.
        await window.hide();
        await Promise.race([store.sendRest(), new Promise((resolve) => setTimeout(resolve, 15_000))]);
        return;
      }
      if (ui.closeAnyway) return;
      event.preventDefault();
      ui.closeAnyway = true;
      store.say("Des modifications ne sont pas enregistrées. Ferme encore une fois pour les abandonner.", "error");
    });
    // La CLI ou une synchro ont pu modifier des fichiers pendant qu'on était ailleurs.
    const focus = window.onFocusChanged(({ payload: focused }) => {
      if (focused) store.arrive();
      if (focused) void store.reload();
      else void store.session?.flush();
      // On revient peut-être d'un autre PC, ou on y va.
      if (focused || store.unsent || store.session?.dirty) store.syncSoon();
    });
    const online = () => store.syncSoon();
    addEventListener("online", online);
    return () => {
      removeEventListener("online", online);
      void listening.then((stop) => stop());
      void Promise.all([closing, focus]).then((stops) => stops.forEach((stop) => stop()));
    };
  });

  function onkeydown(event: KeyboardEvent) {
    if (store.phase === "welcome" || event.defaultPrevented) return;
    const command = commands.find((candidate) => matches(event, candidate));
    if (!command) return;
    event.preventDefault();
    event.stopPropagation();
    // Derrière une fenêtre ouverte, on ne verrait pas ce que le raccourci a fait.
    if (!document.querySelector("dialog[open]")) (command.press ?? command.run)();
  }

  /** Les boutons latéraux de la souris, comme dans un navigateur. */
  function onmouseup(event: MouseEvent) {
    if (event.button !== 3 && event.button !== 4) return;
    event.preventDefault();
    if (store.phase !== "welcome" && !document.querySelector("dialog[open]")) store.go(event.button === 3 ? -1 : 1);
  }

  /** Celui du navigateur (« Actualiser », « Imprimer »…) n'a de sens que dans un champ ou sur un texte choisi. */
  function oncontextmenu(event: MouseEvent) {
    const field = (event.target as Element).closest("input, textarea, [contenteditable=true]");
    if (!field && !event.shiftKey && !getSelection()?.toString()) event.preventDefault();
  }
</script>

<!-- Avant l'éditeur, dont certains raccourcis (Ctrl+E, Ctrl+Maj+B) ont un autre sens. -->
<svelte:window onkeydowncapture={onkeydown} {onmouseup} {oncontextmenu} />

{#if store.phase === "welcome"}
  <Welcome />
{:else}
  <div class={["app", { alone, "no-side": !ui.sidebar && !ui.carry, wide: store.view !== "notes" }]}>
    <Sidebar />
    {#if store.view === "todos"}
      {#key store.profile.slug}<Todos />{/key}
    {:else if store.view === "trash"}
      {#key store.profile.slug}<Trash />{/key}
    {:else}
      <NoteList />
      {#if store.comparing}
        <Compare id={store.comparing} />
      {:else if store.rewinding}
        {#key store.rewinding}<Past id={store.rewinding} />{/key}
      {:else}
        <NotePane />
      {/if}
    {/if}
  </div>
  <Palette />
  <Joplin />
  <Settings />
  {#if ui.question}<Confirm question={ui.question} />{/if}
{/if}
{#if menu.current}{#key menu.current}<Menu opened={menu.current} />{/key}{/if}
<Carried />
<Toasts />

<style>
  .app {
    display: grid;
    grid-template: minmax(0, 1fr) / 13rem 18.5rem minmax(0, 1fr);
    height: 100dvh;

    &.wide {
      grid-template-columns: 13rem minmax(0, 1fr);
    }
    &.no-side {
      grid-template-columns: 18.5rem minmax(0, 1fr);
    }
    &.no-side.wide {
      grid-template-columns: minmax(0, 1fr);
    }
    &.no-side > :global(.sidebar),
    &.alone > :global(:not(main)) {
      display: none;
    }
    &.alone {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (width < 900px) {
    .app:not(.alone) {
      grid-template-columns: 11rem 14rem minmax(0, 1fr);

      &.wide {
        grid-template-columns: 11rem minmax(0, 1fr);
      }
      &.no-side {
        grid-template-columns: 14rem minmax(0, 1fr);
      }
    }
  }
</style>
