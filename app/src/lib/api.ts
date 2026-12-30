import { invoke } from "@tauri-apps/api/core";

import type { Hit, JoplinReport, Library, Note, NoteRow, Profile, Saved, Server, SyncReport, TodoRow, Update } from "./types";

export const api = {
  currentVault: () => invoke<{ root: string } | null>("current_vault"),
  openVault: (path: string) => invoke<{ root: string }>("open_vault", { path }),
  createVault: (path: string, remote: string | null) => invoke<{ root: string }>("create_vault", { path, remote }),
  library: () => invoke<Library>("library"),
  search: (profile: string, query: string) => invoke<Hit[]>("search", { profile, query }),
  todos: () => invoke<TodoRow[]>("todos"),
  readNote: (id: string) => invoke<Note>("read_note", { id }),
  saveNote: (base: Note | null, edited: Note) => invoke<Saved>("save_note", { base, edited }),
  removeNote: (id: string) => invoke<Note>("remove_note", { id }),
  setTodo: (id: string, line: number, text: string, done: boolean) => invoke<void>("set_todo", { id, line, text, done }),
  backlinks: (id: string) => invoke<NoteRow[]>("backlinks", { id }),
  ensureNotebook: (profile: string, title: string) => invoke<string>("ensure_notebook", { profile, title }),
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
  /** Se relie au serveur retenu, et le rend. */
  listenServer: () => invoke<Server | null>("listen_server"),
  setServer: (server: Server | null) => invoke<void>("set_server", { server }),
  newerVersion: () => invoke<Update | null>("newer_version"),
};
