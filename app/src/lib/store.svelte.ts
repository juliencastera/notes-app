import { SvelteMap } from "svelte/reactivity";

import { api } from "./api";
import { AutoSync, type Outcome } from "./autosync";
import { newId } from "./links";
import { NoteSession } from "./session.svelte";
import type { Note, Notebook, NoteRow, SyncReport, TodoRow } from "./types";

export type Scope = { kind: "all" } | { kind: "conflicts" } | { kind: "notebook" | "tag"; value: string };

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "error";
  action?: { label: string; run: () => void };
}

/**
 * L'état de l'application. Règle : un clic change l'écran tout de suite, le disque suit ; en cas d'échec on revient en
 * arrière et on le dit.
 */
class Store {
  phase = $state<"starting" | "welcome" | "ready">("starting");
  root = $state("");
  view = $state<"notes" | "todos">("notes");
  scope = $state.raw<Scope>({ kind: "all" });
  /** `null` : pas encore chargé, on montre un squelette. */
  notes = $state.raw<NoteRow[] | null>(null);
  private declared = $state.raw<Notebook[]>([]);
  todos = $state.raw<TodoRow[] | null>(null);
  problems = $state.raw<string[]>([]);
  query = $state("");
  /** Passages trouvés par la recherche plein texte ; `null` tant qu'elle n'a pas répondu. */
  hits = $state.raw<Map<string, string> | null>(null);
  selectedId = $state<string | null>(null);
  session = $state.raw<NoteSession | null>(null);
  /** Ligne à montrer à l'ouverture, quand on arrive depuis un todo. */
  reveal = $state.raw<number | null>(null);
  /** `running` : seulement s'il y a quelque chose à montrer. `at` : dernière synchro réussie. `local` : ce coffre n'a pas de dépôt distant. */
  sync = $state.raw<{ running: boolean; at: Date | null; error: string; local: boolean }>({
    running: false,
    at: null,
    error: "",
    local: false,
  });
  /** Des modifications ne sont pas encore parties. */
  unsent = $state(false);
  /** Copie de conflit en cours de comparaison. */
  comparing = $state<string | null>(null);
  toasts = $state.raw<Toast[]>([]);

  private sessions = new SvelteMap<string, NoteSession>();
  private removing = new Set<string>();
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private refreshes = 0;
  private toastId = 0;
  /** L'utilisateur attend le résultat de la synchro en cours : on le lui dira. */
  private asked = $state(false);
  private auto = new AutoSync(
    () => this.syncOnce(),
    () => document.hasFocus(),
  );

  tags = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const note of this.notes ?? []) for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b, "fr"));
  });

  /** Un carnet nommé par une note existe, même si sa fiche n'est pas (encore) dans le coffre. */
  notebooks = $derived.by((): Notebook[] => {
    const titles = new Map((this.notes ?? []).flatMap(({ notebook }) => (notebook ? [[notebook, notebook]] : [])));
    for (const { slug, title } of this.declared) titles.set(slug, title);
    return [...titles].map(([slug, title]) => ({ slug, title })).sort((a, b) => a.title.localeCompare(b.title, "fr"));
  });

  conflicts = $derived(this.notes?.filter((note) => note.conflict_of) ?? []);

  openTodos = $derived(this.todos?.filter((todo) => !todo.done).length ?? 0);

  visible = $derived.by((): NoteRow[] | null => {
    if (!this.notes) return null;
    const { scope, hits } = this;
    const query = fold(this.query.trim());
    if (query) {
      // En attendant le plein texte, titres et extraits répondent déjà à chaque frappe.
      if (!hits) return this.notes.filter((note) => fold(`${note.title} ${note.excerpt}`).includes(query));
      const rows = new Map(this.notes.map((note) => [note.id, note]));
      return [...hits.keys()].flatMap((id) => rows.get(id) ?? []);
    }
    if (scope.kind === "notebook") return this.notes.filter((note) => note.notebook === scope.value);
    if (scope.kind === "tag") return this.notes.filter((note) => note.tags.includes(scope.value));
    if (scope.kind === "conflicts") return this.conflicts;
    return this.notes;
  });

  async start(): Promise<void> {
    try {
      const vault = await api.currentVault();
      if (vault) this.enter(vault.root);
      else this.phase = "welcome";
    } catch (error) {
      this.phase = "welcome";
      this.fail("Le dernier coffre ne s'ouvre pas", error);
    }
  }

  enter(root: string): void {
    this.root = root;
    this.phase = "ready";
    void this.refresh();
    void this.auto.now();
  }

  async refresh(): Promise<void> {
    const turn = ++this.refreshes;
    try {
      const [library, todos] = await Promise.all([api.library(), api.todos()]);
      if (turn !== this.refreshes) return;
      this.declared = library.notebooks;
      this.problems = library.problems;
      this.todos = todos;
      const rows = new Map(library.notes.filter((row) => !this.removing.has(row.id)).map((row) => [row.id, row]));
      // Ce qui n'est pas encore enregistré prime sur ce que le disque vient de répondre.
      for (const session of this.sessions.values()) if (session.dirty) rows.set(session.id, this.rowOf(session));
      this.notes = sortRows([...rows.values()]);
      if (!this.selectedId && this.notes[0]) this.open(this.notes[0].id);
    } catch (error) {
      this.notes ??= [];
      this.todos ??= [];
      this.fail("Lecture du coffre impossible", error);
    }
  }

  private refreshSoon(): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => void this.refresh(), 400);
  }

  search(query: string): void {
    this.query = query;
    this.view = "notes";
    this.hits = null;
    clearTimeout(this.searchTimer);
    const text = query.trim();
    if (!text) return;
    this.searchTimer = setTimeout(async () => {
      try {
        const hits = await api.search(text);
        if (this.query.trim() === text) this.hits = new Map(hits.map((hit) => [hit.id, hit.snippet]));
      } catch (error) {
        this.fail("Recherche impossible", error);
      }
    }, 90);
  }

  show(scope: Scope): void {
    this.view = "notes";
    this.scope = scope;
    this.query = "";
    this.hits = null;
  }

  select(id: string, line: number | null = null): void {
    this.view = "notes";
    this.reveal = line;
    if (this.selectedId !== id || !this.session) this.open(id);
  }

  compare(copyId: string): void {
    this.select(copyId);
    this.comparing = copyId;
  }

  private open(id: string): void {
    void this.session?.flush();
    this.comparing = null;
    this.selectedId = id;
    this.session = this.sessions.get(id) ?? null;
    void this.load(id);
  }

  /** Lit la note, ou vérifie que celle déjà en mémoire est à jour. */
  async load(id: string): Promise<void> {
    if (this.sessions.get(id)?.dirty) return;
    try {
      const note = await api.readNote(id);
      const known = this.sessions.get(id);
      if (known) known.adopt(note);
      else this.sessions.set(id, new NoteSession(note, note, this.hooks));
      if (this.selectedId === id) this.session = this.sessions.get(id)!;
    } catch (error) {
      if (this.selectedId !== id || this.sessions.has(id)) return;
      this.selectedId = null;
      const exists = this.notes?.some((note) => note.id === id);
      if (exists) this.fail("Cette note ne s'ouvre pas", error);
      else this.say("Cette note n'existe plus", "error");
    }
  }

  /** Au survol, pour que le clic n'ait plus rien à attendre. */
  prefetch(id: string): void {
    if (!this.sessions.has(id)) void this.load(id);
  }

  create(title = "", options: { open?: boolean } = {}): string {
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    const { scope } = this;
    const note: Note = {
      meta: {
        id: newId(),
        title: title || "Sans titre",
        notebook: scope.kind === "notebook" ? scope.value : null,
        tags: scope.kind === "tag" ? [scope.value] : [],
        created: now,
        updated: now,
      },
      body: "\n",
    };
    const session = new NoteSession(note, null, this.hooks);
    this.sessions.set(session.id, session);
    session.fresh = !title;
    session.touch();
    void session.flush();
    if (options.open ?? true) {
      this.query = "";
      this.hits = null;
      this.select(session.id);
    }
    return session.id;
  }

  async remove(id: string): Promise<void> {
    const rows = this.notes ?? [];
    const row = rows.find((note) => note.id === id);
    if (!row || this.removing.has(id)) return;
    const list = this.visible ?? [];
    const position = list.findIndex((note) => note.id === id);
    const neighbour = list[position + 1] ?? list[position - 1];

    this.removing.add(id);
    this.notes = rows.filter((note) => note.id !== id);
    if (this.selectedId === id) {
      this.selectedId = null;
      this.session = null;
      if (neighbour) this.select(neighbour.id);
    }
    const session = this.sessions.get(id);
    try {
      // D'abord les dernières frappes, pour qu'« Annuler » rende bien tout.
      await session?.flush();
      session?.discard();
      const note = await api.removeNote(id);
      this.sessions.delete(id);
      this.touched();
      this.say(`« ${row.title} » supprimée`, "info", { label: "Annuler", run: () => void this.restore(note) });
      this.refreshSoon();
    } catch (error) {
      this.notes = sortRows([...(this.notes ?? []), row]);
      this.fail("Suppression impossible", error);
    } finally {
      this.removing.delete(id);
    }
  }

  private async restore(note: Note): Promise<void> {
    const session = new NoteSession(note, null, this.hooks);
    this.sessions.set(note.meta.id, session);
    session.touch();
    this.select(note.meta.id);
    await session.flush();
  }

  async toggleTodo(todo: TodoRow): Promise<void> {
    const done = !todo.done;
    const mark = (value: boolean) => {
      this.todos =
        this.todos?.map((row) =>
          row.note_id === todo.note_id && row.line === todo.line ? { ...row, done: value } : row,
        ) ?? null;
    };
    mark(done);
    try {
      await this.sessions.get(todo.note_id)?.flush();
      await api.setTodo(todo.note_id, todo.line, todo.text, done);
      this.touched();
      if (this.sessions.has(todo.note_id)) void this.load(todo.note_id);
      this.refreshSoon();
    } catch (error) {
      mark(!done);
      this.fail("Ce todo n'a pas pu être modifié", error);
      void this.refresh();
    }
  }

  async createNotebook(title: string): Promise<string | null> {
    try {
      const slug = await api.ensureNotebook(title);
      this.touched();
      if (!this.declared.some((notebook) => notebook.slug === slug)) this.declared = [...this.declared, { slug, title }];
      return slug;
    } catch (error) {
      this.fail("Carnet non créé", error);
      return null;
    }
  }

  /** Quelque chose a changé sur ce PC et doit partir. */
  touched(): void {
    this.unsent = true;
    this.auto.changed();
  }

  /** Synchro demandée par l'utilisateur, qui en verra le résultat. */
  async syncNow(): Promise<void> {
    if (this.phase !== "ready") return;
    this.asked = true;
    this.sync = { ...this.sync, running: true };
    await this.auto.now();
  }

  /** Retour dans la fenêtre, ou du réseau. */
  syncSoon(): void {
    if (this.phase === "ready") this.auto.soon();
  }

  /** Avant de fermer : les autres PC doivent trouver les dernières modifications. */
  async sendRest(): Promise<void> {
    // Celle en cours a pu commencer avant la dernière frappe.
    for (let i = 0; i < 2 && this.unsent && !this.sync.local; i++) await this.auto.now();
  }

  private async syncOnce(): Promise<Outcome> {
    const quiet = !this.asked;
    // Une simple vérification de routine ne fait rien clignoter.
    if (this.asked || this.unsent) this.sync = { ...this.sync, running: true };
    let outcome: Outcome = "failed";
    let error = "";
    try {
      if (!(await this.flushAll())) throw new Error("une note n'a pas pu être enregistrée");
      this.unsent = false;
      const report = await api.syncNow(quiet);
      outcome = report.local_only ? "local" : "ok";
      if (this.asked) this.tell(report);
      this.warn(report);
      if (report.received || report.conflicts.length || report.set_aside.length) await this.reload();
    } catch (reason) {
      error = reason instanceof Error ? reason.message : String(reason);
      this.unsent = true;
      if (this.asked) this.fail("Synchronisation impossible", reason);
    }
    this.asked = false;
    this.sync = {
      running: false,
      at: outcome === "ok" ? new Date() : this.sync.at,
      error,
      local: outcome === "local" || (outcome === "failed" && this.sync.local),
    };
    return outcome;
  }

  private tell(report: SyncReport): void {
    if (report.local_only) this.say("Enregistré sur ce PC. Aucun dépôt GitHub n'est relié à ce coffre.");
    else if (!report.received && !report.sent) this.say("Déjà à jour");
    else this.say(report.received ? "Synchronisé, des changements ont été reçus" : "Synchronisé");
  }

  private warn(report: SyncReport): void {
    const [first] = report.conflicts;
    if (first) {
      const more = report.conflicts.length - 1;
      const text = more
        ? `« ${first.title} » et ${more === 1 ? "une autre note" : `${more} autres notes`} ont changé sur deux PC`
        : `« ${first.title} » a changé sur deux PC : les deux versions sont gardées`;
      this.say(text, "info", { label: "Comparer", run: () => this.compare(first.copy) });
    }
    if (report.set_aside.length) this.say(`Versions locales gardées dans ${report.set_aside.join(", ")}`);
  }

  /** Remplace l'original par la version choisie et retire la copie. Annulable. */
  async settle(original: Note, copy: Note, merged: Note): Promise<void> {
    const id = original.meta.id;
    const session = new NoteSession(merged, original, this.hooks);
    this.sessions.set(id, session);
    session.touch();
    this.select(id);
    this.removing.add(copy.meta.id);
    this.notes = this.notes?.filter((note) => note.id !== copy.meta.id) ?? null;
    try {
      // L'original d'abord : une coupure entre les deux laisse une copie de trop, jamais un trou.
      const saved = await session.flush();
      if (!saved || session.id !== id) return;
      this.sessions.get(copy.meta.id)?.discard();
      await api.removeNote(copy.meta.id);
      this.sessions.delete(copy.meta.id);
      this.touched();
      this.say("Les deux versions sont réunies", "info", {
        label: "Annuler",
        run: () => {
          const current = this.sessions.get(id) ?? session;
          this.sessions.set(id, current);
          current.replace(original);
          void this.restore(copy);
        },
      });
    } catch (error) {
      this.fail("La copie n'a pas pu être retirée", error);
    } finally {
      this.removing.delete(copy.meta.id);
      this.refreshSoon();
    }
  }

  /** La copie de conflit devient une note comme les autres. */
  keepBoth(copy: Note): void {
    this.comparing = null;
    const known = this.sessions.get(copy.meta.id);
    const session = known ?? new NoteSession(copy, copy, this.hooks);
    this.sessions.set(session.id, session);
    session.editMeta({ conflict_of: null, title: titleOf(copy) });
    this.select(session.id);
  }

  async importJoplin(): Promise<void> {
    const report = await api.joplinImport();
    if (report.notes) this.touched();
    this.say(report.notes === 1 ? "Une note importée de Joplin" : `${report.notes} notes importées de Joplin`);
    if (report.problems.length) this.say(`Non repris : ${report.problems.join(" ; ")}`, "error");
    await this.refresh();
  }

  /** Relit tout ce qui a pu changer hors de l'application (synchro, CLI). */
  async reload(): Promise<void> {
    if (this.phase !== "ready") return;
    // Les notes en mémoire peuvent dater : on ne garde que celle à l'écran et celles qui ne sont pas enregistrées.
    for (const [id, session] of this.sessions) {
      if (id !== this.selectedId && !session.dirty) this.sessions.delete(id);
    }
    if (this.selectedId) void this.load(this.selectedId);
    await this.refresh();
  }

  async flushAll(): Promise<boolean> {
    const results = await Promise.all([...this.sessions.values()].map((session) => session.flush()));
    return results.every(Boolean);
  }

  say(text: string, tone: Toast["tone"] = "info", action?: Toast["action"]): void {
    const id = ++this.toastId;
    this.toasts = [...this.toasts.filter((toast) => toast.text !== text), { id, text, tone, action }].slice(-3);
    setTimeout(() => this.dismiss(id), tone === "error" || action ? 9000 : 3500);
  }

  fail(what: string, error: unknown): void {
    this.say(`${what} : ${error instanceof Error ? error.message : String(error)}`, "error");
  }

  dismiss(id: number): void {
    this.toasts = this.toasts.filter((toast) => toast.id !== id);
  }

  private rowOf(session: NoteSession): NoteRow {
    const { meta } = session.draft;
    const known = this.notes?.find((note) => note.id === meta.id);
    return {
      id: meta.id,
      title: meta.title,
      notebook: meta.notebook ?? null,
      tags: meta.tags ?? [],
      conflict_of: meta.conflict_of ?? null,
      updated: new Date().toISOString(),
      excerpt: known?.excerpt ?? "",
    };
  }

  private hooks = {
    save: api.saveNote,
    changed: (session: NoteSession) => {
      const rest = (this.notes ?? []).filter((note) => note.id !== session.id);
      this.notes = [this.rowOf(session), ...rest];
    },
    saved: () => {
      this.touched();
      this.refreshSoon();
    },
    conflicted: (session: NoteSession, previousId: string) => {
      this.sessions.delete(previousId);
      this.sessions.set(session.id, session);
      if (this.selectedId === previousId) this.selectedId = session.id;
      this.say("Cette note a aussi changé ailleurs : tu écris maintenant dans une copie", "info", {
        label: "Comparer",
        run: () => this.compare(session.id),
      });
    },
    failed: (_: NoteSession, error: unknown) => this.fail("Enregistrement impossible, nouvel essai dans 5 s", error),
  };
}

const COPY = / \(conflit (.+), \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\)$/;

/** Le titre d'une copie de conflit, sans la mention ajoutée à sa création. */
export function titleOf(copy: Note): string {
  return copy.meta.title.replace(COPY, "") || "Sans titre";
}

/** Le PC d'où vient une copie de conflit. */
export function originOf(copy: Note): string | null {
  return COPY.exec(copy.meta.title)?.[1] ?? null;
}

export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function sortRows(rows: NoteRow[]): NoteRow[] {
  return rows.sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated) || (a.id < b.id ? 1 : -1));
}

export const store = new Store();
