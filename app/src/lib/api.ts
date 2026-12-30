import { invoke } from "@tauri-apps/api/core";

import type { Hit, JoplinReport, Library, Note, NoteRow, Saved, SyncReport, TodoRow } from "./types";

export const api = {
  currentVault: () => invoke<{ root: string } | null>("current_vault"),
  openVault: (path: string) => invoke<{ root: string }>("open_vault", { path }),
  createVault: (path: string, remote: string | null) => invoke<{ root: string }>("create_vault", { path, remote }),
  library: () => invoke<Library>("library"),
  search: (query: string) => invoke<Hit[]>("search", { query }),
  todos: () => invoke<TodoRow[]>("todos"),
  readNote: (id: string) => invoke<Note>("read_note", { id }),
  saveNote: (base: Note | null, edited: Note) => invoke<Saved>("save_note", { base, edited }),
  removeNote: (id: string) => invoke<Note>("remove_note", { id }),
  setTodo: (id: string, line: number, text: string, done: boolean) => invoke<void>("set_todo", { id, line, text, done }),
  backlinks: (id: string) => invoke<NoteRow[]>("backlinks", { id }),
  ensureNotebook: (title: string) => invoke<string>("ensure_notebook", { title }),
  addAsset: (content: Uint8Array, extension: string) =>
    invoke<string>("add_asset", content, { headers: { "x-extension": extension } }),
  /** `quiet` : lancée par l'application, sans fenêtre de connexion à GitHub. */
  syncNow: (quiet: boolean) => invoke<SyncReport>("sync_now", { quiet }),
  joplinSurvey: () => invoke<JoplinReport | null>("joplin_survey"),
  joplinImport: () => invoke<JoplinReport>("joplin_import"),
};
