export interface Meta {
  id: string;
  title: string;
  profile?: string | null;
  notebook?: string | null;
  tags?: string[];
  created: string;
  updated: string;
  conflict_of?: string | null;
  [extra: string]: unknown;
}

export interface Note {
  meta: Meta;
  body: string;
}

export interface NoteRow {
  id: string;
  title: string;
  profile: string;
  notebook: string | null;
  updated: string;
  conflict_of: string | null;
  tags: string[];
  excerpt: string;
}

export interface Notebook {
  slug: string;
  title: string;
  profile: string;
}

/** Ce qu'on change à un todo sans ouvrir sa note. */
export type TodoEdit =
  | { done: boolean }
  | { plan: { due: string | null; remind: string | null } }
  | { priority: number | null };

export interface Profile {
  slug: string;
  title: string;
  color: string;
}

export interface Library {
  notes: NoteRow[];
  notebooks: Notebook[];
  profiles: Profile[];
  problems: string[];
}

export interface Hit {
  id: string;
  snippet: string;
}

export interface TodoRow {
  note_id: string;
  note_title: string;
  line: number;
  done: boolean;
  text: string;
  priority: number | null;
  due: string | null;
  remind_at: string | null;
  tags: string[];
  notebook: string | null;
}

export interface Saved {
  note: Note;
  conflict: boolean;
}

export interface SyncReport {
  received: boolean;
  sent: boolean;
  merged: string[];
  conflicts: { title: string; original: string; copy: string }[];
  set_aside: string[];
  local_only: boolean;
}

export interface JoplinReport {
  notes: number;
  known: number;
  notebooks: number;
  /** Le détail par carnet, avant l'import. */
  folders: { id: string; title: string; notes: number }[];
  assets: number;
  problems: string[];
}

export interface Server {
  url: string;
  token: string;
}

/** Où en est la liaison avec le serveur. */
export type Link = { state: "off" | "connecting" | "connected" } | { state: "failed"; reason: string };

export interface Update {
  version: string;
  url: string;
}
