<script lang="ts">
  import { CopyPlus, FileText, Hash, History, ListTodo, ListX, NotebookPen, Pin, PinOff, Search, Share2, Trash2 } from "@lucide/svelte";

  import { tagColors } from "../lib/colors.svelte";
  import { type Command, commands, profileCommands, searchNotes, tableCommands } from "../lib/commands";
  import { findNotes } from "../lib/find";
  import { keymap } from "../lib/keymap.svelte";
  import { hrefTo } from "../lib/links";
  import { nameOf } from "../lib/names";
  import { server } from "../lib/server.svelte";
  import { fold, store } from "../lib/store.svelte";
  import type { Notebook, NoteRow } from "../lib/types";
  import { ui } from "../lib/ui.svelte";
  import NotebookMark from "./NotebookMark.svelte";
  import { t } from "../lib/lang";

  let dialog = $state<HTMLDialogElement>();
  let input = $state<HTMLInputElement>();
  let query = $state("");
  let index = $state(0);

  const linking = $derived(ui.palette === "link");
  type Item = { key: string; label: string; hint: string; icon?: typeof FileText; color?: string; notebook?: Partial<Notebook>; run: () => void };

  /** Les notes sur lesquelles les actions portent : celles choisies dans la liste, sinon celle qu'on lit. */
  const targets = $derived.by((): NoteRow[] => {
    if (store.view !== "notes") return [];
    return store.chosen.length ? store.chosen : (store.notes?.filter(({ id }) => id === store.selectedId) ?? []);
  });
  const many = $derived(store.chosen.length > 1);
  const named = $derived(many ? `${targets.length} notes` : targets[0] ? nameOf(targets[0]) : "");

  function goTo(scope: typeof store.scope) {
    ui.focus = false;
    store.show(scope);
  }

  const items = $derived.by((): Item[] => {
    if (ui.palette === "closed") return [];
    const text = fold(query.trim());
    const answers = (label: string) => text.split(/\s+/).every((word) => fold(label).includes(word));
    if (ui.palette === "file") {
      if (!targets.length) return [];
      const ids = targets.map(({ id }) => id);
      return [{ slug: null, title: t("Aucun carnet", "No notebook") }, ...store.notebooks]
        .filter(({ title }) => answers(title))
        .map((notebook) => ({
          key: `b:${notebook.slug}`,
          label: notebook.title,
          hint: targets.every((note) => note.notebook === notebook.slug) ? (many ? t("Elles y sont déjà", "They're already there") : t("Elle y est déjà", "It's already there")) : "",
          ...(notebook.slug !== null && { notebook }),
          run: () => void store.fileNotes(ids, notebook.slug),
        }));
    }
    const fromNote = (note: NoteRow): Item => ({
      key: note.id,
      icon: FileText,
      label: nameOf(note),
      hint: store.notebooks.find(({ slug }) => slug === note.notebook)?.title ?? "",
      run: () => (linking ? ui.editor?.insertLink(nameOf(note), hrefTo(note.id)) : store.select(note.id)),
    });
    const fromCommand = (command: Command): Item => ({
      key: command.label,
      label: command.label,
      hint: (command.id && keymap.hint(command.id)) ?? "",
      run: command.run,
    });
    const notes = (store.notes ?? []).filter((note) => !linking || note.id !== store.selectedId);
    const actions = linking ? [] : [...tableCommands(), ...profileCommands(), ...commands].filter((c) => c.id !== "palette" && c.id !== "share" && answers(c.label));
    const found = findNotes(notes, query, text ? 30 : linking ? 30 : 6).map(fromNote);
    const creation: Item[] =
      linking && text
        ? [
            {
              key: "+",
              label: t(`Créer « ${query.trim()} »`, `Create “${query.trim()}”`),
              hint: "",
              run: () => {
                const title = query.trim();
                ui.editor?.insertLink(title, hrefTo(store.create(title, { open: false })));
              },
            },
          ]
        : [];
    if (linking) return [...found, ...creation];
    const places: Item[] = text
      ? [
          ...store.notebooks
            .filter(({ title }) => answers(title))
            .map((notebook) => ({
              key: `b:${notebook.slug}`,
              label: notebook.title,
              hint: t("Carnet", "Notebook"),
              notebook,
              run: () => goTo({ kind: "notebook", value: notebook.slug }),
            })),
          ...store.tags
            .filter(([tag]) => answers(`#${tag}`))
            .map(([tag, count]) => ({
              key: `t:${tag}`,
              label: tag,
              hint: count > 1 ? `${count} notes` : "1 note",
              icon: Hash,
              color: tagColors.of(tag),
              run: () => goTo({ kind: "tag", value: tag }),
            })),
        ]
      : [];
    const onNote: Item[] = [];
    const [first] = targets;
    if (first) {
      const which = many ? t(`les ${named} choisies`, `the ${targets.length} selected notes`) : t("la note ouverte", "the open note");
      const hint = many ? "" : named;
      const ids = targets.map(({ id }) => id);
      onNote.push({ key: "file", label: t(`Ranger ${which}…`, `Move ${which} to…`), hint, icon: NotebookPen, run: () => (ui.palette = "file") });
      const pinned = targets.every((note) => note.pinned);
      onNote.push({
        key: "pin",
        label: `${pinned ? t("Détacher", "Unpin") : t("Épingler", "Pin")} ${which}`,
        hint,
        icon: pinned ? PinOff : Pin,
        run: () => void store.pinNotes(ids, !pinned),
      });
      const boxed = store.listable(ids);
      if (boxed.length) {
        const aside = boxed.every((note) => note.checklist);
        onNote.push({
          key: "aside",
          label: t(`${aside ? "Montrer" : "Ne pas montrer"} ${which} dans Todos`, `${aside ? `Show ${which} in` : `Hide ${which} from`} Todos`),
          hint,
          icon: aside ? ListTodo : ListX,
          run: () => void store.setAside(boxed.map(({ id }) => id), !aside),
        });
      }
      if (!many && server.saved)
        onNote.push({ key: "share", label: t("Partager la note ouverte par un lien…", "Share the open note with a link…"), hint: keymap.hint("share") ?? "", icon: Share2, run: () => (ui.sharing = first.id) });
      if (!many)
        onNote.push({ key: "copy", label: t("Dupliquer la note ouverte", "Duplicate the open note"), hint, icon: CopyPlus, run: () => void store.duplicate(first.id) });
      if (!many)
        onNote.push({ key: "past", label: t("Versions précédentes de la note ouverte", "Previous versions of the open note"), hint, icon: History, run: () => void store.rewind(first.id) });
      onNote.push({ key: "bin", label: t(`Supprimer ${which}`, `Delete ${which}`), hint, icon: Trash2, run: () => void store.remove(...ids) });
    }
    const inText: Item[] = text
      ? [{ key: "?", label: t(`Rechercher « ${query.trim()} » dans les notes`, `Search for “${query.trim()}” in notes`), hint: "", icon: Search, run: () => searchNotes(query.trim()) }]
      : [];
    // Une commande reste à portée d'Entrée : la recherche ne passe devant elle que derrière un titre ou un lieu.
    const placed = found.length + places.length > 0;
    // Les titres d'abord, sans repousser trop loin les carnets, les tags et les commandes.
    return [
      ...found.slice(0, 7),
      ...places,
      ...(placed ? inText : []),
      ...onNote.filter(({ label }) => answers(label)),
      ...actions.map(fromCommand),
      ...(placed ? [] : inText),
      ...found.slice(7),
    ];
  });

  $effect(() => {
    if (ui.palette === "closed") return;
    query = "";
    index = 0;
    if (!dialog?.open) dialog?.showModal();
    input?.focus();
  });

  function choose(item: Item | undefined) {
    if (!item) return;
    if (item.key === "file") return item.run();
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
  aria-label={linking ? t("Citer une note", "Link to a note") : ui.palette === "file" ? t("Ranger dans un carnet", "Move to a notebook") : t("Aller à", "Go to")}
  onclose={() => (ui.palette = "closed")}
  onclick={(event) => event.target === dialog && dialog?.close()}
>
  {#if ui.palette !== "closed"}
    <div class="box">
      <!-- svelte-ignore a11y_autofocus -->
      <input
        autofocus
        bind:this={input}
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-items"
        aria-activedescendant="item-{index}"
        placeholder={linking
          ? t("Quelle note citer ?", "Link to which note?")
          : ui.palette === "file"
            ? t(`Ranger ${many ? named : `« ${named} »`} dans…`, `Move ${many ? named : `“${named}”`} to…`)
            : t("Une note, un carnet, un tag ou une commande", "A note, a notebook, a tag or a command")}
        value={query}
        oninput={(event) => {
          query = event.currentTarget.value;
          index = 0;
        }}
        {onkeydown}
      />
      <div id="palette-items" class="items" role="listbox" aria-label={t("Résultats", "Results")}>
        {#each items as item, position (item.key)}
          <button
            id="item-{position}"
            role="option"
            tabindex="-1"
            aria-selected={position === index}
            data-profile={item.color}
            onpointermove={() => (index = position)}
            onclick={() => choose(item)}
          >
            {#if item.notebook}<NotebookMark notebook={item.notebook} />
            {:else if item.icon}{const Icon = $derived(item.icon)}<Icon size={16} />
            {:else}<i></i>{/if}
            <span>{item.label}</span><small>{item.hint}</small>
          </button>
        {:else}
          <p>{t(`Rien ne correspond à « ${query} ».`, `Nothing matches “${query}”.`)}</p>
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
      background: var(--scrim);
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
    gap: 0.6rem;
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
    & i {
      width: 16px;
    }
    & i,
    & > :global(svg) {
      flex: none;
    }
    & > :global(svg) {
      color: var(--muted);
    }
    &[data-profile] > :global(svg) {
      color: var(--profile);
    }
    & span,
    & small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    & small {
      flex: 0 0 auto;
      max-width: 45%;
      margin-left: auto;
      color: color-mix(in oklab, var(--muted) 75%, var(--text));
      font-size: 0.75rem;
    }
  }

  p {
    padding: 0.6rem 0.65rem;
    color: var(--muted);
  }
</style>
