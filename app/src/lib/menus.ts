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
  Share2,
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
import { server } from "./server.svelte";
import { store } from "./store.svelte";
import { formatDue, REPEATS } from "./tokens";
import type { TodoRow } from "./types";
import { type Binned, GONE, tally } from "./trash";
import { ui } from "./ui.svelte";
import { laterChoices, soonChoices } from "./when";
import { t } from "./lang";

const when = (condition: unknown, ...entries: Entry[]): Entry[] => (condition ? entries : []);

const newNote = (): Item => ({ label: t("Nouvelle note", "New note"), icon: SquarePen, hint: keymap.hint("note.new"), run: () => void store.create() });

export function listMenu(): Entry[] {
  return [newNote(), { label: t("Synchroniser", "Sync"), icon: RefreshCw, hint: keymap.hint("sync"), run: () => void store.syncNow() }];
}

const pinning = (ids: string[], pinned: boolean): Item => ({
  label: pinned ? t("Détacher", "Unpin") : t("Épingler en tête", "Pin to the top"),
  icon: pinned ? PinOff : Pin,
  run: () => void store.pinNotes(ids, !pinned),
});

/** Seulement pour des notes qui ont des cases. */
function asideFor(ids: string[]): Entry[] {
  const rows = store.listable(ids);
  const aside = rows.every(({ checklist }) => checklist);
  return when(rows.length, {
    label: aside ? t("Montrer dans Todos", "Show in Todos") : t("Ne pas montrer dans Todos", "Hide from Todos"),
    icon: aside ? ListTodo : ListX,
    run: () => void store.setAside(rows.map(({ id }) => id), !aside),
  });
}

export function noteMenu(id: string): Entry[] {
  const note = store.rows?.find((row) => row.id === id);
  if (!note) return [];
  const { editor } = ui;
  const notebooks = (): Entry[] => [
    { label: t("Aucun carnet", "No notebook"), checked: !note.notebook, run: () => void store.fileNotes([id], null) },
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
    ...when(note.conflict_of, { label: t("Comparer avec l'original", "Compare with the original"), icon: GitCompareArrows, run: () => store.compare(id) }, "line"),
    pinning([id], note.pinned),
    { label: t("Renommer", "Rename"), icon: Pencil, run: () => void store.rename(id) },
    { label: t("Dupliquer", "Duplicate"), icon: CopyPlus, run: () => void store.duplicate(id) },
    { label: t("Copier le texte", "Copy the text"), icon: Copy, run: () => void store.copyText(id) },
    ...when(server.saved, { label: t("Partager…", "Share…"), icon: Share2, hint: keymap.hint("share"), run: () => (ui.sharing = id) }),
    { label: t("Versions précédentes", "Previous versions"), icon: History, run: () => void store.rewind(id) },
    ...when(editor && store.selectedId !== id && store.session, {
      label: t("Citer dans la note ouverte", "Link from the open note"),
      icon: Link2,
      run: () => editor!.insertLink(nameOf(note), hrefTo(id)),
    }),
    "line",
    { label: t("Ranger dans un carnet", "Move to a notebook"), icon: Notebook, items: notebooks },
    ...when(store.tags.length, { label: "Tags", icon: Hash, items: tags }),
    ...when(store.profiles.length > 1, { label: t("Changer de profil", "Switch profile"), icon: ArrowRightLeft, items: profiles }),
    ...asideFor([id]),
    "line",
    { label: t("Supprimer", "Delete"), icon: Trash2, hint: keymap.hint("list.delete"), run: () => void store.remove(id) },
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
      label: t("Ranger dans un carnet", "Move to a notebook"),
      icon: Notebook,
      items: () => [
        { label: t("Aucun carnet", "No notebook"), checked: inAll(null), run: () => void store.fileNotes(ids, null) },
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
    { label: t(`Supprimer les ${ids.length} notes`, `Delete the ${ids.length} notes`), icon: Trash2, hint: keymap.hint("list.delete"), run: () => void store.remove(...ids) },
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
  const away = { label: t("Supprimer le carnet", "Delete the notebook"), icon: Trash2 };
  return [
    {
      label: t("Nouvelle note dans ce carnet", "New note in this notebook"),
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
        label: pinned ? t("Détacher", "Unpin") : t("Épingler en tête", "Pin to the top"),
        icon: pinned ? PinOff : Pin,
        run: () => store.editNotebooks([[slug, { pinned: !pinned }]]),
      },
      { label: t("Icône et couleur", "Icon and color"), icon: Palette, run: look },
      { label: t("Renommer", "Rename"), icon: Pencil, run: rename },
      { label: t("Monter", "Move up"), icon: ArrowUp, hint: keymap.hint("notebook.up"), disabled: at === 0, run: () => move(-1) },
      { label: t("Descendre", "Move down"), icon: ArrowDown, hint: keymap.hint("notebook.down"), disabled: at === peers.length - 1, run: () => move(1) },
      "line",
      count
        ? {
            ...away,
            items: (): Entry[] => [
              { label: count > 1 ? t(`Avec ses ${count} notes`, `With its ${count} notes`) : t("Avec sa note", "With its note"), run: () => void store.removeNotebook(slug, false) },
              { label: t("Garder ses notes, sans carnet", "Keep its notes, without a notebook"), run: () => void store.removeNotebook(slug, true) },
              { note: t("Tout se restaure depuis la corbeille.", "Everything can be restored from the trash.") },
            ],
          }
        : { ...away, run: () => void store.removeNotebook(slug, false) },
    ),
  ];
}

export function trashMenu(line: Binned): Entry[] {
  return [
    { label: t("Restaurer", "Restore"), icon: Undo2, run: () => restore(line) },
    "line",
    { label: t("Supprimer définitivement", "Delete permanently"), icon: Trash2, run: () => askErase([line]) },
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
  const what = only?.notebook && !only.whole ? t(`${tally(0, notes)} de « ${name} »`, `${tally(0, notes)} from “${name}”`) : t(`« ${name} »`, `“${name}”`);
  ui.question = {
    title: lines.length === 1 ? t(`Supprimer ${what} définitivement ?`, `Permanently delete ${what}?`) : t("Vider la corbeille ?", "Empty the trash?"),
    text: t(`${tally(notebooks, notes)}, sur tous tes PC. ${GONE}`, `${tally(notebooks, notes)}, on all your computers. ${GONE}`),
    action: t("Supprimer définitivement", "Delete permanently"),
    run: () => void store.erase(lines),
  };
}

export function tagMenu(tag: string): Entry[] {
  const chosen = tagColors.picked(tag);
  const swatches: Item[] = [
    {
      label: t("Automatique", "Automatic"),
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
    ...when(!here, { label: t("Voir ses notes", "See its notes"), icon: Hash, run: () => store.show({ kind: "tag", value: tag }) }),
    {
      label: t("Nouvelle note avec ce tag", "New note with this tag"),
      icon: SquarePen,
      run: () => {
        store.show({ kind: "tag", value: tag });
        store.create();
      },
    },
    "line",
    { note: t("Couleur", "Color") },
    { row: swatches.slice(0, 5) },
    { row: swatches.slice(5) },
  ];
}

export function todoMenu(todo: TodoRow): Entry[] {
  const plan = (due: string) => store.planTodo(todo, due, "-0m");
  const priorities = [
    [1, t("Haute", "High")],
    [2, t("Moyenne", "Medium")],
    [3, t("Basse", "Low")],
    [null, t("Aucune", "None")],
  ] as const;
  return [
    {
      label: todo.done ? t("À refaire", "Mark as not done") : t("Terminé", "Done"),
      icon: todo.done ? Undo2 : Check,
      run: () => void store.toggleTodo(todo),
    },
    { label: t("Ouvrir dans la note", "Open in the note"), icon: ExternalLink, run: () => store.select(todo.note_id, todo.line) },
    "line",
    {
      label: t("Me rappeler", "Remind me"),
      icon: Bell,
      disabled: todo.done,
      items: () => [
        ...soonChoices().map(([label, due]) => ({ label: t(`Dans ${label}`, `In ${label}`), hint: due.slice(11), run: () => plan(due) })),
        "line",
        ...laterChoices().map(([label, due]) => ({ label, hint: formatDue(due), run: () => plan(due) })),
      ],
    },
    {
      label: t("Priorité", "Priority"),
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
      label: t("Répéter", "Repeat"),
      icon: Repeat,
      disabled: todo.done,
      items: () =>
        ([[null, t("Jamais", "Never")], ...REPEATS] as const).map(([value, label]) => ({
          label,
          checked: todo.every === value,
          run: () => store.repeatTodo(todo, value),
        })),
    },
    ...when(todo.due || todo.remind_at, {
      label: t("Retirer l'échéance et le rappel", "Remove due date and reminder"),
      icon: BellOff,
      run: () => store.planTodo(todo, null, null),
    }),
  ];
}

const STYLES: [Action, string][] = [
  ["paragraph", t("Texte", "Text")],
  ["heading1", t("Titre 1", "Heading 1")],
  ["heading2", t("Titre 2", "Heading 2")],
  ["heading3", t("Titre 3", "Heading 3")],
  ["bullets", t("Liste à puces", "Bulleted list")],
  ["numbers", t("Liste numérotée", "Numbered list")],
  ["quote", t("Citation", "Quote")],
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
    if (!editor.copy(cut)) store.say(t(`Utilise ${keymap.hint(cut ? "cut" : "copy")}`, `Use ${keymap.hint(cut ? "cut" : "copy")}`));
  };
  const paste = () =>
    void editor.paste().catch(() => store.say(t(`Le presse-papiers n'a pas répondu, utilise ${keymap.hint("paste")}`, `The clipboard didn't respond, use ${keymap.hint("paste")}`), "error"));
  return [
    ...when(
      link,
      { label: t("Ouvrir le lien", "Open the link"), icon: ExternalLink, run: () => open(link!) },
      ...when(/^(https?|mailto):/i.test(link ?? ""), {
        label: t("Copier l'adresse", "Copy the address"),
        icon: Copy,
        run: () => void store.copy(link!, t("Adresse copiée", "Address copied")),
      }),
      { label: t("Retirer le lien", "Remove the link"), icon: Link2Off, run: () => editor.unlink() },
      "line",
    ),
    { label: t("Couper", "Cut"), icon: Scissors, hint: keymap.hint("cut"), disabled: !selected, run: copy(true) },
    { label: t("Copier", "Copy"), icon: Copy, hint: keymap.hint("copy"), disabled: !selected, run: copy(false) },
    { label: t("Coller", "Paste"), icon: ClipboardPaste, hint: keymap.hint("paste"), run: paste },
    "line",
    {
      row: [
        mark("bold", t("Gras", "Bold"), Bold),
        mark("italic", t("Italique", "Italic"), Italic),
        mark("strike", t("Barré", "Strikethrough"), Strikethrough),
        mark("code", "Code", Code),
      ],
    },
    ...(inTable
      ? [
          "line" as const,
          { label: t("Ajouter au tableau", "Add to the table"), icon: Table, items: () => [
            table("rowAbove", t("Ligne au-dessus", "Row above")),
            table("rowBelow", t("Ligne en dessous", "Row below")),
            table("columnBefore", t("Colonne à gauche", "Column to the left")),
            table("columnAfter", t("Colonne à droite", "Column to the right")),
          ] },
          { label: t("Retirer du tableau", "Remove from the table"), icon: CircleOff, items: () => [
            table("rowDelete", t("Cette ligne", "This row")),
            table("columnDelete", t("Cette colonne", "This column")),
            table("delete", t("Tout le tableau", "The whole table")),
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
    { note: t("Orthographe : Maj + clic droit", "Spelling: Shift + right-click") },
  ];
}
