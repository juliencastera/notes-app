import { Channel, invoke } from "@tauri-apps/api/core";

import type { Language } from "./lang";
import type {
  Hit,
  JoplinReport,
  Library,
  Note,
  NotebookEdit,
  NoteRow,
  Profile,
  Saved,
  Server,
  Share,
  SyncReport,
  TodoEdit,
  TodoRow,
  Version,
  Wish,
} from "./types";

export const api = {
  currentVault: () => invoke<{ root: string } | null>("current_vault"),
  openVault: (path: string) => invoke<{ root: string }>("open_vault", { path }),
  createVault: (path: string, remote: string | null) => invoke<{ root: string }>("create_vault", { path, remote }),
  library: () => invoke<Library>("library"),
  search: (profile: string, query: string) => invoke<Hit[]>("search", { profile, query }),
  todos: () => invoke<TodoRow[]>("todos"),
  readNote: (id: string) => invoke<Note>("read_note", { id }),
  saveNote: (base: Note | null, edited: Note) => invoke<Saved>("save_note", { base, edited }),
  /** De la plus récente à la plus ancienne, sans le texte d'aujourd'hui. */
  versions: (id: string) => invoke<Version[]>("versions", { id }),
  readVersion: (id: string, commit: string) => invoke<Note>("read_version", { id, commit }),
  /** Met à l'abri dans l'historique tout ce qui est écrit maintenant. */
  keepVersion: () => invoke<void>("keep_version"),
  trashNote: (id: string) => invoke<void>("trash_note", { id }),
  /** Chacune revient avec son carnet, s'il existe encore. */
  restoreNotes: (ids: string[]) => invoke<void>("restore_notes", { ids }),
  /** Pour de bon, et seulement ce qui est dans la corbeille. */
  erase: (notes: string[], notebooks: string[]) => invoke<void>("erase", { notes, notebooks }),
  setTrashDays: (days: number) => invoke<void>("set_trash_days", { days }),
  editTodo: (id: string, line: number, text: string, change: TodoEdit) =>
    invoke<void>("edit_todo", { id, line, text, change }),
  /** Au bout de la première note du profil qui porte un de ces titres, sinon d'une nouvelle, `title`. Rend son identifiant. */
  addTodo: (known: string[], title: string, profile: string, text: string) => invoke<string>("add_todo", { known, title, profile, text }),
  backlinks: (id: string) => invoke<NoteRow[]>("backlinks", { id }),
  ensureNotebook: (profile: string, title: string) => invoke<string>("ensure_notebook", { profile, title }),
  renameNotebook: (slug: string, title: string) => invoke<void>("rename_notebook", { slug, title }),
  /** Tout ou rien, en une écriture. */
  editNotebooks: (edits: [string, NotebookEdit][]) => invoke<void>("edit_notebooks", { edits }),
  /** `notes` : les siennes, qui l'y suivent ou en sortent si `keep`. */
  trashNotebook: (slug: string, notes: string[], keep: boolean) => invoke<void>("trash_notebook", { slug, notes, keep }),
  restoreNotebook: (slug: string, notes: string[]) => invoke<void>("restore_notebook", { slug, notes }),
  /** `null` : la couleur d'office. */
  setKeymap: (changes: Record<string, string | null>) => invoke<void>("set_keymap", { changes }),
  setTagColor: (tag: string, color: string | null) => invoke<void>("set_tag_color", { tag, color }),
  /** `slug` à `null` : nouveau profil. */
  saveProfile: (slug: string | null, title: string, color: string) =>
    invoke<Profile>("save_profile", { slug, title, color }),
  removeProfile: (slug: string) => invoke<void>("remove_profile", { slug }),
  addAsset: (content: Uint8Array, extension: string) =>
    invoke<string>("add_asset", content, { headers: { "x-extension": extension } }),
  /** `quiet` : lancée par l'application, sans fenêtre de connexion à GitHub. */
  syncNow: (quiet: boolean) => invoke<SyncReport>("sync_now", { quiet }),
  joplinSurvey: () => invoke<JoplinReport | null>("joplin_survey"),
  joplinImport: (profile: string, folders: string[]) => invoke<JoplinReport>("joplin_import", { profile, folders }),
  /** L'adresse du dépôt distant, sans identifiant. */
  remote: () => invoke<string | null>("remote"),
  /** Se relie au serveur retenu, et le rend. */
  listenServer: () => invoke<Server | null>("listen_server"),
  setServer: (server: Server | null) => invoke<void>("set_server", { server }),
  shares: () => invoke<Share[]>("shares"),
  /** La note doit déjà être sur GitHub : c'est là que le serveur la lit. */
  shareNote: (note: string, wish: Wish) => invoke<Share>("share_note", { note, wish }),
  changeShare: (note: string, wish: Wish) => invoke<Share>("change_share", { note, wish }),
  stopShare: (note: string) => invoke<void>("stop_share", { note }),
  /** Le numéro de la dernière version publiée, si elle est plus récente. */
  newerVersion: () => invoke<string | null>("newer_version"),
  /** Celle que `newerVersion` vient de trouver. */
  downloadUpdate: (progress: (percent: number) => void) =>
    invoke<void>("download_update", { progress: new Channel<number>(progress) }),
  /** Ne revient que si l'installation échoue : l'application redémarre. */
  installUpdate: () => invoke<void>("install_update"),
  dressWindow: (color: number[], scheme: "light" | "dark" | null) => invoke<void>("dress_window", { color, scheme }),
  /** La langue des messages que le cœur renvoie. */
  speak: (language: Language) => invoke<void>("speak", { language }),
  showWindow: () => invoke<void>("show_window"),
};
