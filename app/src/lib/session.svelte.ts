import type { Meta, Note, Saved } from "./types";

export interface SessionHooks {
  save: (base: Note | null, edited: Note) => Promise<Saved>;
  /** Après chaque changement visible, pour tenir la liste à jour sans attendre le disque. */
  changed: (session: NoteSession) => void;
  saved: (session: NoteSession) => void;
  conflicted: (session: NoteSession, previousId: string) => void;
  failed: (session: NoteSession, error: unknown) => void;
}

const SAVE_DELAY = 600;
const RETRY_DELAY = 5000;

let serials = 0;

/**
 * Une note ouverte. On écrit dans `draft` sans jamais attendre ; l'enregistrement suit en arrière-plan, un à la fois.
 * `base` est la version dont `draft` descend : le cœur s'en sert pour fusionner si le fichier a changé entre-temps.
 */
export class NoteSession {
  draft: Note;
  status = $state<"saved" | "dirty" | "saving" | "error">("saved");
  /** Augmente quand le texte a changé hors de l'éditeur, qui doit alors le relire. */
  revision = $state(0);
  /** L'éditeur affiché : convertir son contenu en Markdown n'a lieu qu'à l'enregistrement, pas à chaque frappe. */
  pull: (() => string) | null = null;
  /** Juste avant que l'éditeur ne soit remplacé, tant qu'il a encore le focus. */
  leaving: (() => void) | null = null;
  /** Vient d'être créée : le titre attend d'être saisi. */
  fresh = false;

  /** Stable même si un conflit change l'identifiant de la note : l'éditeur reste en place. */
  readonly serial = ++serials;

  private version = 0;
  private savedVersion = 0;
  private running: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    note: Note,
    private base: Note | null,
    private readonly hooks: SessionHooks,
  ) {
    this.draft = $state.raw(note);
  }

  get id(): string {
    return this.draft.meta.id;
  }

  get dirty(): boolean {
    return this.version !== this.savedVersion;
  }

  /** Titre ou texte modifié depuis le dernier enregistrement. */
  written = false;

  /** Jamais écrite, ni dans l'éditeur ni sur le disque. */
  get blank(): boolean {
    return this.base === null && this.version === 0;
  }

  editMeta(change: Partial<Meta>): void {
    this.draft = { ...this.draft, meta: { ...this.draft.meta, ...change } };
    this.touch("title" in change);
  }

  /** Signale une frappe dans l'éditeur. `text` : faux quand on ne fait que ranger la note, qui garde alors sa date. */
  touch(text = true): void {
    this.version++;
    this.written ||= text;
    if (this.status !== "saving") this.status = "dirty";
    this.schedule(SAVE_DELAY);
    this.hooks.changed(this);
  }

  /** Rapatrie le texte de l'éditeur dans `draft`. */
  collect(): void {
    const body = this.pull?.();
    if (body !== undefined && body !== this.draft.body) this.draft = { ...this.draft, body };
  }

  /** Une version plus récente vient du disque. Sans effet si on est en train d'écrire : l'enregistrement fusionnera. */
  adopt(note: Note): void {
    if (this.dirty || this.running) return;
    const changed = note.body !== this.draft.body;
    this.base = note;
    this.draft = note;
    if (changed) this.reload();
  }

  /** Remet un texte antérieur, comme si on venait de l'écrire. */
  replace(note: Note): void {
    this.draft = note;
    this.reload();
    this.touch();
  }

  /** Rend `false` si l'enregistrement a échoué. */
  async flush(): Promise<boolean> {
    clearTimeout(this.timer);
    if (this.running) await this.running;
    if (!this.dirty) return true;
    // Un autre appel a pu repartir pendant l'attente.
    this.running ??= this.save().finally(() => (this.running = null));
    return this.running;
  }

  private reload(): void {
    // L'éditeur affiche l'ancien texte : il ne doit plus pouvoir le rendre.
    this.pull = null;
    this.leaving?.();
    this.revision++;
  }

  private schedule(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private async save(): Promise<boolean> {
    this.collect();
    const sent = this.draft;
    const version = this.version;
    this.status = "saving";
    try {
      const { note, conflict } = await this.hooks.save(this.base, sent);
      this.savedVersion = version;
      if (this.version === version) this.written = false;
      const untouched = this.version === version;
      if (conflict) {
        // Notre texte vit désormais dans une copie : on continue d'y écrire, l'original reste intact.
        this.base = note;
        this.draft = { meta: note.meta, body: this.draft.body };
        this.hooks.conflicted(this, sent.meta.id);
      } else if (untouched) {
        this.base = note;
        this.draft = note;
        if (note.body !== sent.body) this.reload();
      } else {
        // On a continué d'écrire. Si le disque contient exactement ce qu'on a envoyé, c'est notre nouvelle base ;
        // sinon il contient aussi l'apport d'un autre PC, et c'est `sent` dont notre texte descend.
        this.base = sameContent(note, sent) ? note : sent;
      }
      this.status = untouched ? "saved" : "dirty";
      if (!untouched) this.schedule(SAVE_DELAY);
      this.hooks.saved(this);
      return true;
    } catch (error) {
      this.status = "error";
      this.schedule(RETRY_DELAY);
      this.hooks.failed(this, error);
      return false;
    }
  }

  /** La note a été supprimée : plus rien ne doit la réécrire. */
  discard(): void {
    clearTimeout(this.timer);
    this.savedVersion = this.version;
    this.pull = null;
  }
}

function sameContent(a: Note, b: Note): boolean {
  const key = ({ body, meta: { updated: _, ...meta } }: Note) => JSON.stringify([body, Object.entries(meta).sort()]);
  return key(a) === key(b);
}
