<script lang="ts">
  import { getCurrentWindow } from "@tauri-apps/api/window";
  import { onMount } from "svelte";

  import NoteList from "./components/NoteList.svelte";
  import NotePane from "./components/NotePane.svelte";
  import Palette from "./components/Palette.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import Toasts from "./components/Toasts.svelte";
  import Todos from "./components/Todos.svelte";
  import Welcome from "./components/Welcome.svelte";
  import { commands, matches } from "./lib/commands";
  import { store } from "./lib/store.svelte";
  import { ui } from "./lib/ui.svelte";

  onMount(() => {
    void store.start();
    const window = getCurrentWindow();
    // Rien de ce qui vient d'être écrit ne se perd à la fermeture.
    const closing = window.onCloseRequested(async (event) => {
      if (await store.flushAll()) return;
      if (ui.closeAnyway) return;
      event.preventDefault();
      ui.closeAnyway = true;
      store.say("Des modifications ne sont pas enregistrées. Ferme encore une fois pour les abandonner.", "error");
    });
    // La CLI ou une synchro ont pu modifier des fichiers pendant qu'on était ailleurs.
    const focus = window.onFocusChanged(({ payload: focused }) => {
      if (focused) void store.reload();
      else void store.session?.flush();
    });
    return () => void Promise.all([closing, focus]).then((stops) => stops.forEach((stop) => stop()));
  });

  function onkeydown(event: KeyboardEvent) {
    if (store.phase === "welcome" || event.defaultPrevented) return;
    const command = commands.find((candidate) => matches(event, candidate));
    if (!command) return;
    event.preventDefault();
    command.run();
  }
</script>

<svelte:window {onkeydown} />

{#if store.phase === "welcome"}
  <Welcome />
{:else}
  <div class={["app", { "no-side": !ui.sidebar, wide: store.view === "todos" }]}>
    <Sidebar />
    {#if store.view === "todos"}
      <Todos />
    {:else}
      <NoteList />
      <NotePane />
    {/if}
  </div>
  <Palette />
{/if}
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
    &.no-side > :global(.sidebar) {
      display: none;
    }
  }

  @media (width < 900px) {
    .app {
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
