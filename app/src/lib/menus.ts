/** Ce que propose le clic droit, selon l'endroit. */
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Bell,
  BellOff,
  Bold,
  Check,
  CircleOff,
  ClipboardPaste,
  Code,
  Copy,
  CopyPlus,
  ExternalLink,
  Flag,
  GitCompareArrows,
  Hash,
  History,
  Italic,
  Link2,
  Link2Off,
  ListTodo,
  ListX,
  Notebook,
  Palette,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  Repeat,
  Scissors,
  SquarePen,
  Strikethrough,
  Table,
  Trash2,
  Type,
  Undo2,
} from "@lucide/svelte";

import { autoColor, COLORS, PRIORITY_COLORS, tagColors } from "./colors.svelte";
import { command as commandOf } from "./commands";
import type { Action, NoteEditor, TableAction } from "./editor/types";
import { keymap } from "./keymap.svelte";
import { hrefTo } from "./links";
import type { Entry, Item } from "./menu.svelte";
import { LOST, peersOf } from "./notebooks";
import { nameOf } from "./names";
import type { CommandId, ShortcutId } from "./shortcuts";
import { store } from "./store.svelte";
import { formatDue, REPEATS } from "./tokens";
import type { TodoRow } from "./types";
import { type Binned, GONE, tally } from "./trash";
import { ui } from "./ui.svelte";
import { laterChoices, soonChoices } from "./when";

const when = (condition: unknown, ...entries: Entry[]): Entry[] => (condition ? entries : []);

const newNote = (): Item => ({ label: "Nouvelle note", icon: SquarePen, hint: keymap.hint("note.new"), run: () => void store.create() });

export function listMenu(): Entry[] {
  return [newNote(), { label: "Synchroniser", icon: RefreshCw, hint: keymap.hint("sync"), run: () => void store.syncNow() }];
}

const pinning = (ids: string[], pinned: boolean): Item => ({
  label: pinned ? "Détacher" : "Épingler en tête",
  icon: pinned ? PinOff : Pin,
  run: () => void store.pinNotes(ids, !pinned),
});

/** Seulement pour des notes qui ont des cases. */
function asideFor(ids: string[]): Entry[] {
  const rows = store.listable(ids);
  const aside = rows.every(({ checklist }) => checklist);
  return when(rows.length, {
    label: aside ? "Montrer dans Todos" : "Ne pas montrer dans Todos",
    icon: aside ? ListTodo : ListX,
    run: () => void store.setAside(rows.map(({ id }) => id), !aside),
  });
}

export function noteMenu(id: string): Entry[] {
  const note = store.rows?.find((row) => row.id === id);
  if (!note) return [];
  const { editor } = ui;
  const notebooks = (): Entry[] => [
    { label: "Aucun carnet", checked: !note.notebook, run: () => void store.fileNotes([id], null) },
    ...store.notebooks.map((notebook) => ({
      label: notebook.title,
      notebook,
      checked: note.notebook === notebook.slug,
      run: () => void store.fileNotes([id], notebook.slug),
    })),
  ];
  const tags = (): Entry[] =>
    store.tags.map(([tag]) => ({
      label: `#${tag}`,
      icon: Hash,
      color: tagColors.of(tag),
      checked: store.rows?.find((row) => row.id === id)?.tags.includes(tag) ?? false,
      stay: true,
      run: () => void store.toggleTag(id, tag),
    }));
  const profiles = (): Entry[] =>
    store.profiles.map(({ slug, title, color }) => ({
      label: title,
      color,
      checked: note.profile === slug,
      run: () => note.profile !== slug && void store.moveTo(id, slug),
    }));
  return [
    ...when(note.conflict_of, { label: "Comparer avec l'original", icon: GitCompareArrows, run: () => store.compare(id) }, "line"),
    pinning([id], note.pinned),
    { label: "Renommer", icon: Pencil, run: () => void store.rename(id) },
    { label: "Dupliquer", icon: CopyPlus, run: () => void store.duplicate(id) },
    { label: "Copier le texte", icon: Copy, run: () => void store.copyText(id) },
    { label: "Versions précédentes", icon: History, run: () => void store.rewind(id) },
    ...when(editor && store.selectedId !== id && store.session, {
      label: "Citer dans la note ouverte",
      icon: Link2,
      run: () => editor!.insertLink(nameOf(note), hrefTo(id)),
    }),
    "line",
    { label: "Ranger dans un carnet", icon: Notebook, items: notebooks },
    ...when(store.tags.length, { label: "Tags", icon: Hash, items: tags }),
    ...when(store.profiles.length > 1, { label: "Changer de profil", icon: ArrowRightLeft, items: profiles }),
    ...asideFor([id]),
    "line",
    { label: "Supprimer", icon: Trash2, hint: keymap.hint("list.delete"), run: () => void store.remove(id) },
  ];
}

/** Plusieurs notes à la fois. */
export function notesMenu(ids: string[]): Entry[] {
  const rows = () => store.rows?.filter((row) => ids.includes(row.id)) ?? [];
  const inAll = (slug: string | null) => rows().every((row) => row.notebook === slug);
  return [
    { note: `${ids.length} notes` },
    pinning(ids, rows().every(({ pinned }) => pinned)),
    {
      label: "Ranger dans un carnet",
      icon: Notebook,
      items: () => [
        { label: "Aucun carnet", checked: inAll(null), run: () => void store.fileNotes(ids, null) },
        ...store.notebooks.map((notebook) => ({
          label: notebook.title,
          notebook,
          checked: inAll(notebook.slug),
          run: () => void store.fileNotes(ids, notebook.slug),
        })),
      ],
    },
    ...when(store.tags.length, {
      label: "Tags",
      icon: Hash,
      items: () =>
        store.tags.map(([tag]) => {
          const all = rows().every((row) => row.tags.includes(tag));
          return {
            label: `#${tag}`,
            icon: Hash,
            color: tagColors.of(tag),
            checked: all,
            run: () => void store.tagNotes(ids, tag, !all),
          };
        }),
    }),
    ...asideFor(ids),
    "line",
    { label: `Supprimer les ${ids.length} notes`, icon: Trash2, hint: keymap.hint("list.delete"), run: () => void store.remove(...ids) },
  ];
}

/** Ce que la barre latérale sait faire d'un carnet. */
export interface NotebookActions {
  rename: () => void;
  look: () => void;
  move: (step: number) => void;
}

export function notebookMenu(slug: string, { rename, look, move }: NotebookActions): Entry[] {
  const notebook = store.notebooks.find((candidate) => candidate.slug === slug);
  if (!notebook) return [];
  const { pinned, order } = notebook;
  const peers = peersOf(store.notebooks, slug);
  const at = peers.indexOf(notebook);
  const count = store.notes?.filter((note) => note.notebook === slug).length ?? 0;
  const away = { label: "Supprimer le carnet", icon: Trash2 };
  return [
    {
      label: "Nouvelle note dans ce carnet",
      icon: SquarePen,
      run: () => {
        store.show({ kind: "notebook", value: slug });
        store.create();
      },
    },
    // Sans fiche, il n'y a rien à modifier.
    ...when(
      order !== LOST,
      "line",
      {
        label: pinned ? "Détacher" : "Épingler en tête",
        icon: pinned ? PinOff : Pin,
        run: () => store.editNotebooks([[slug, { pinned: !pinned }]]),
      },
      { label: "Icône et couleur", icon: Palette, run: look },
      { label: "Renommer", icon: Pencil, run: rename },
      { label: "Monter", icon: ArrowUp, hint: keymap.hint("notebook.up"), disabled: at === 0, run: () => move(-1) },
      { label: "Descendre", icon: ArrowDown, hint: keymap.hint("notebook.down"), disabled: at === peers.length - 1, run: () => move(1) },
      "line",
      count
        ? {
            ...away,
            items: (): Entry[] => [
              { label: count > 1 ? `Avec ses ${count} notes` : "Avec sa note", run: () => void store.removeNotebook(slug, false) },
              { label: "Garder ses notes, sans carnet", run: () => void store.removeNotebook(slug, true) },
              { note: "Tout se restaure depuis la corbeille." },
            ],
          }
        : { ...away, run: () => void store.removeNotebook(slug, false) },
    ),
  ];
}

export function trashMenu(line: Binned): Entry[] {
  return [
    { label: "Restaurer", icon: Undo2, run: () => restore(line) },
    "line",
    { label: "Supprimer définitivement", icon: Trash2, run: () => askErase([line]) },
  ];
}

export function restore({ notebook, notes }: Binned): void {
  const ids = notes.map(({ id }) => id);
  if (notebook) void store.restoreNotebook(notebook.slug, ids);
  else void store.restoreNotes(ids);
}

export function askErase(lines: Binned[]): void {
  const notebooks = lines.filter(({ whole }) => whole).length;
  const notes = lines.reduce((sum, line) => sum + line.notes.length, 0);
  const [only] = lines;
  const name = only?.notebook?.title ?? (only?.notes[0] && nameOf(only.notes[0]));
  // Le carnet est revenu : ce n'est pas lui qui disparaît.
  const what = only?.notebook && !only.whole ? `${tally(0, notes)} de « ${name} »` : `« ${name} »`;
  ui.question = {
    title: lines.length === 1 ? `Supprimer ${what} définitivement ?` : "Vider la corbeille ?",
    text: `${tally(notebooks, notes)}, sur tous tes PC. ${GONE}`,
    action: "Supprimer définitivement",
    run: () => void store.erase(lines),
  };
}

export function tagMenu(tag: string): Entry[] {
  const chosen = tagColors.picked(tag);
  const swatches: Item[] = [
    {
      label: "Automatique",
      color: autoColor(tag),
      auto: true,
      checked: !chosen,
      run: () => store.setTagColor(tag, null),
    },
    ...COLORS.map(([color, label]) => ({
      label,
      color,
      checked: chosen === color,
      run: () => store.setTagColor(tag, color),
    })),
  ];
  const here = store.view === "notes" && store.scope.kind === "tag" && store.scope.value === tag;
  return [
    ...when(!here, { label: "Voir ses notes", icon: Hash, run: () => store.show({ kind: "tag", value: tag }) }),
    {
      label: "Nouvelle note avec ce tag",
      icon: SquarePen,
      run: () => {
        store.show({ kind: "tag", value: tag });
        store.create();
      },
    },
    "line",
    { note: "Couleur" },
    { row: swatches.slice(0, 5) },
    { row: swatches.slice(5) },
  ];
}

export function todoMenu(todo: TodoRow): Entry[] {
  const plan = (due: string) => store.planTodo(todo, due, "-0m");
  const priorities = [
    [1, "Haute"],
    [2, "Moyenne"],
    [3, "Basse"],
    [null, "Aucune"],
  ] as const;
  return [
    {
      label: todo.done ? "À refaire" : "Terminé",
      icon: todo.done ? Undo2 : Check,
      run: () => void store.toggleTodo(todo),
    },
    { label: "Ouvrir dans la note", icon: ExternalLink, run: () => store.select(todo.note_id, todo.line) },
    "line",
    {
      label: "Me rappeler",
      icon: Bell,
      disabled: todo.done,
      items: () => [
        ...soonChoices().map(([label, due]) => ({ label: `Dans ${label}`, hint: due.slice(11), run: () => plan(due) })),
        "line",
        ...laterChoices().map(([label, due]) => ({ label, hint: formatDue(due), run: () => plan(due) })),
      ],
    },
    {
      label: "Priorité",
      icon: Flag,
      items: () =>
        priorities.map(([value, label]) => ({
          label,
          color: value ? PRIORITY_COLORS[value] : undefined,
          checked: todo.priority === value,
          run: () => store.prioritizeTodo(todo, value),
        })),
    },
    {
      label: "Répéter",
      icon: Repeat,
      disabled: todo.done,
      items: () =>
        ([[null, "Jamais"], ...REPEATS] as const).map(([value, label]) => ({
          label,
          checked: todo.every === value,
          run: () => store.repeatTodo(todo, value),
        })),
    },
    ...when(todo.due || todo.remind_at, {
      label: "Retirer l'échéance et le rappel",
      icon: BellOff,
      run: () => store.planTodo(todo, null, null),
    }),
  ];
}

const STYLES: [Action, string][] = [
  ["paragraph", "Texte"],
  ["heading1", "Titre 1"],
  ["heading2", "Titre 2"],
  ["heading3", "Titre 3"],
  ["bullets", "Liste à puces"],
  ["numbers", "Liste numérotée"],
  ["quote", "Citation"],
];

/** `link` : l'adresse sous le pointeur. */
export function editorMenu(editor: NoteEditor, link: string | null, open: (href: string) => void): Entry[] {
  const selected = editor.hasSelection();
  const inTable = editor.inTable();
  const command = (id: CommandId, icon: Item["icon"]): Item => {
    const { label, run } = commandOf(id);
    return { label, icon, hint: keymap.hint(id), run };
  };
  const mark = (action: Action & ShortcutId, label: string, icon: Item["icon"]): Item => ({
    label,
    icon,
    hint: keymap.hint(action),
    checked: ui.active.has(action),
    run: () => editor.run(action),
  });
  const table = (action: TableAction, label: string): Item => ({ label, run: () => editor.editTable(action) });
  const copy = (cut: boolean) => () => {
    if (!editor.copy(cut)) store.say(`Utilise ${keymap.hint(cut ? "cut" : "copy")}`);
  };
  const paste = () =>
    void editor.paste().catch(() => store.say(`Le presse-papiers n'a pas répondu, utilise ${keymap.hint("paste")}`, "error"));
  return [
    ...when(
      link,
      { label: "Ouvrir le lien", icon: ExternalLink, run: () => open(link!) },
      ...when(/^(https?|mailto):/i.test(link ?? ""), {
        label: "Copier l'adresse",
        icon: Copy,
        run: () => void store.copy(link!, "Adresse copiée"),
      }),
      { label: "Retirer le lien", icon: Link2Off, run: () => editor.unlink() },
      "line",
    ),
    { label: "Couper", icon: Scissors, hint: keymap.hint("cut"), disabled: !selected, run: copy(true) },
    { label: "Copier", icon: Copy, hint: keymap.hint("copy"), disabled: !selected, run: copy(false) },
    { label: "Coller", icon: ClipboardPaste, hint: keymap.hint("paste"), run: paste },
    "line",
    {
      row: [
        mark("bold", "Gras", Bold),
        mark("italic", "Italique", Italic),
        mark("strike", "Barré", Strikethrough),
        mark("code", "Code", Code),
      ],
    },
    ...(inTable
      ? [
          "line" as const,
          { label: "Ajouter au tableau", icon: Table, items: () => [
            table("rowAbove", "Ligne au-dessus"),
            table("rowBelow", "Ligne en dessous"),
            table("columnBefore", "Colonne à gauche"),
            table("columnAfter", "Colonne à droite"),
          ] },
          { label: "Retirer du tableau", icon: CircleOff, items: () => [
            table("rowDelete", "Cette ligne"),
            table("columnDelete", "Cette colonne"),
            table("delete", "Tout le tableau"),
          ] },
        ]
      : [
          {
            label: "Style",
            icon: Type,
            items: () =>
              STYLES.map(([action, label]) => ({
                label,
                checked: action === "paragraph" ? !STYLES.some(([other]) => ui.active.has(other)) : ui.active.has(action),
                run: () => editor.run(action),
              })),
          },
          "line" as const,
          command("todo", ListTodo),
          command("reminder", Bell),
          command("table", Table),
        ]),
    command("link", Link2),
    { note: "Orthographe : Maj + clic droit" },
  ];
}
