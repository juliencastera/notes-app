export interface Meta {
  id: string;
  title: string;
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
  notebook: string | null;
  updated: string;
  conflict_of: string | null;
  tags: string[];
  excerpt: string;
}

export interface Notebook {
  slug: string;
  title: string;
}

export interface Library {
  notes: NoteRow[];
  notebooks: Notebook[];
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
  assets: number;
  problems: string[];
}
