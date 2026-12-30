<script lang="ts">
  import { type Command, commands, profileCommands, tableCommands } from "../lib/commands";
  import { findNotes } from "../lib/find";
  import { hrefTo } from "../lib/links";
  import { nameOf } from "../lib/names";
  import { fold, store } from "../lib/store.svelte";
  import type { NoteRow } from "../lib/types";
  import { ui } from "../lib/ui.svelte";

  let dialog = $state<HTMLDialogElement>();
  let query = $state("");
  let index = $state(0);

  const linking = $derived(ui.palette === "link");
  type Item = { key: string; label: string; hint: string; run: () => void };

  const items = $derived.by((): Item[] => {
    if (ui.palette === "closed") return [];
    const text = fold(query.trim());
    const fromNote = (note: NoteRow): Item => ({
      key: note.id,
      label: nameOf(note),
      hint: store.notebooks.find(({ slug }) => slug === note.notebook)?.title ?? "",
      run: () => (linking ? ui.editor?.insertLink(nameOf(note), hrefTo(note.id)) : store.select(note.id)),
    });
    const fromCommand = (command: Command): Item => ({
      key: command.label,
      label: command.label,
      hint: command.keys ?? "",
      run: command.run,
    });
    const notes = (store.notes ?? []).filter((note) => !linking || note.id !== store.selectedId);
    const actions = linking ? [] : [...tableCommands(), ...profileCommands(), ...commands].filter((c) => c.key !== "k" && fold(c.label).includes(text));
    const found = findNotes(notes, query, text ? 30 : linking ? 30 : 6).map(fromNote);
    const creation: Item[] =
      linking && text
        ? [
            {
              key: "+",
              label: `Créer « ${query.trim()} »`,
              hint: "",
              run: () => {
                const title = query.trim();
                ui.editor?.insertLink(title, hrefTo(store.create(title, { open: false })));
              },
            },
          ]
        : [];
    return [...found, ...actions.map(fromCommand), ...creation];
  });

  $effect(() => {
    if (ui.palette === "closed") return;
    query = "";
    index = 0;
    dialog?.showModal();
  });

  function choose(item: Item | undefined) {
    if (!item) return;
    // D'abord fermer : le navigateur rend le focus à l'éditeur, où l'action peut alors écrire.
    dialog?.close();
    item.run();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "ArrowDown") index = Math.min(index + 1, items.length - 1);
    else if (event.key === "ArrowUp") index = Math.max(index - 1, 0);
    else if (event.key === "Enter") choose(items[index]);
    else return;
    event.preventDefault();
    document.querySelector(`#item-${index}`)?.scrollIntoView({ block: "nearest" });
  }
</script>

<dialog
  bind:this={dialog}
  aria-label={linking ? "Citer une note" : "Aller à"}
  onclose={() => (ui.palette = "closed")}
  onclick={(event) => event.target === dialog && dialog?.close()}
>
  {#if ui.palette !== "closed"}
    <div class="box">
      <!-- svelte-ignore a11y_autofocus -->
      <input
        autofocus
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-items"
        aria-activedescendant="item-{index}"
        placeholder={linking ? "Quelle note citer ?" : "Une note ou une commande"}
        value={query}
        oninput={(event) => {
          query = event.currentTarget.value;
          index = 0;
        }}
        {onkeydown}
      />
      <div id="palette-items" class="items" role="listbox" aria-label="Résultats">
        {#each items as item, position (item.key)}
          <button
            id="item-{position}"
            role="option"
            tabindex="-1"
            aria-selected={position === index}
            onpointermove={() => (index = position)}
            onclick={() => choose(item)}
          >
            <span>{item.label}</span><small>{item.hint}</small>
          </button>
        {:else}
          <p>Rien ne correspond à « {query} ».</p>
        {/each}
      </div>
    </div>
  {/if}
</dialog>

<style>
  dialog {
    width: min(36rem, 90vw);
    margin: 12vh auto auto;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 12px;
    color: var(--text);
    background: var(--raised);
    box-shadow: var(--shadow);

    &::backdrop {
      background: oklch(0.2 0.02 225 / 0.28);
    }
  }

  input {
    width: 100%;
    height: 3rem;
    padding: 0 1rem;
    border: 0;
    border-bottom: 1px solid var(--line);
    outline: none;
    background: none;
    font-size: 1rem;
    user-select: text;
  }

  .items {
    max-height: 22rem;
    overflow-y: auto;
    padding: 0.4rem;
  }

  button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    width: 100%;
    min-height: 2.1rem;
    padding: 0 0.65rem;
    border: 0;
    border-radius: 7px;
    background: none;
    text-align: left;

    &[aria-selected="true"] {
      background: var(--selected);
    }
    & span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    & small {
      flex: none;
      color: color-mix(in oklch, var(--muted) 75%, var(--text));
      font-size: 0.75rem;
    }
  }

  p {
    padding: 0.6rem 0.65rem;
    color: var(--muted);
  }
</style>
