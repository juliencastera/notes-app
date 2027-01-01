export interface Meta {
  id: string;
  title: string;
  profile?: string | null;
  notebook?: string | null;
  tags?: string[];
  pinned?: boolean;
  checklist?: boolean;
  created: string;
  updated: string;
  conflict_of?: string | null;
  deleted?: string | null;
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
  /** En tête de son carnet et de toutes les notes. */
  pinned: boolean;
  /** Liste à part : ses cases sans échéance ni rappel ne se mêlent pas aux todos. */
  checklist: boolean;
  /** Dans la corbeille depuis cette date. */
  deleted?: string | null;
}

export interface Notebook {
  slug: string;
  title: string;
  profile: string;
  /** Nom d'une icône de `notebooks.ts`, ou un emoji. */
  icon: string | null;
  color: string | null;
  pinned: boolean;
  order: number;
  /** Dans la corbeille depuis cette date. */
  deleted?: string | null;
}

/** Ce qu'on change à un carnet sans le renommer. */
export type NotebookEdit = { icon: string | null } | { color: string | null } | { pinned: boolean } | { order: number };

/** Ce qu'on change à un todo sans ouvrir sa note. */
export type TodoEdit =
  | { done: boolean }
  | { plan: { due: string | null; remind: string | null } }
  | { priority: number | null }
  | { postpone: string }
  | { repeat: string | null };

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
  trash: Trash;
  /** Couleurs choisies, par tag. */
  colors: Record<string, string>;
  /** Raccourcis changés pour tous les PC : une combinaison ou `none`, par identifiant. */
  keymap: Record<string, string>;
}

export interface Trash {
  notes: NoteRow[];
  notebooks: Notebook[];
  /** Durée de garde, pour tous les PC ; 0 : pas de ménage. */
  days: number;
}

export interface Hit {
  id: string;
  snippet: string;
}

/** Une note telle qu'une synchro l'a envoyée. */
export interface Version {
  commit: string;
  at: string;
  /** Le PC qui l'a écrite, ou ce que faisait l'application. */
  origin: string;
  /** Écrite sur ce PC. */
  here: boolean;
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
  every: string | null;
  /** Absent si le todo a été coché par une ancienne version. */
  done_at: string | null;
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

/** Une note qui s'ouvre par un lien. */
export interface Share {
  note: string;
  token: string;
  /** Secondes depuis 1970 ; `null` : jamais. */
  expires: number | null;
  protected: boolean;
}

/** Les réglages d'un partage : absent, il reste comme il est ; `null` l'enlève. */
export interface Wish {
  days?: number | null;
  password?: string | null;
}

/** Où en est la liaison avec le serveur. */
export type Link = { state: "off" | "connecting" | "connected" } | { state: "failed"; reason: string };
