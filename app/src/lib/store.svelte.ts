import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";

import { api } from "./api";
import { AutoSync, type Outcome } from "./autosync";
import { COLORS, tagColors } from "./colors.svelte";
import { applied, keymap } from "./keymap.svelte";
import { newId } from "./links";
import { nameOf, UNTITLED } from "./names";
import { expectedProfile, type Opening, readOpening, writeOpening } from "./opening";
import { NoteSession } from "./session.svelte";
import { shares } from "./shares.svelte";
import { LOST, peersOf, ranksFor, sortNotebooks, STEP } from "./notebooks";
import { byNote, dayFrom, postponed, remindToken } from "./todos";
import { localMinute } from "./tokens";
import { type Binned, binned, nextOf } from "./trash";
import type { Meta, Note, Notebook, NotebookEdit, NoteRow, Profile, SyncReport, TodoEdit, TodoRow, Trash } from "./types";
import { COLON, t } from "./lang";

export type Scope = { kind: "all" } | { kind: "conflicts" | "shared" } | { kind: "notebook" | "tag"; value: string };

export interface Toast {
  id: number;
  text: string;
  tone: "info" | "error";
  action?: { label: string; run: () => void };
}

/** Profil des notes qui n'en nomment aucun ; il existe toujours. */
export const DEFAULT_PROFILE = "perso";

/** La note où vont les todos ajoutés depuis Todos. Les deux noms la désignent : un autre PC peut être dans l'autre langue. */
const INBOXES = ["À trier", "Inbox"];
const INBOX = t("À trier", "Inbox");

function recall<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** Les profils connus la dernière fois, pour montrer un nom et une teinte dès l'ouverture. */
function knownProfiles(): Profile[] {
  const last = recall<Profile>("profile");
  const known = recall<Profile[]>("profiles") ?? (last ? [last] : []);
  return known.length ? known : [{ slug: DEFAULT_PROFILE, title: t("Perso", "Personal"), color: "teal" }];
}

/**
 * L'état de l'application. Règle : un clic change l'écran tout de suite, le disque suit ; en cas d'échec on revient en
 * arrière et on le dit.
 */
class Store {
  phase = $state<"starting" | "welcome" | "ready">("starting");
  root = $state("");
  private screen = $state<"notes" | "todos" | "trash">("notes");
  scope = $state.raw<Scope>({ kind: "all" });
  /** Les notes de tous les profils ; `null` : pas encore chargées, on montre un squelette. */
  rows = $state.raw<NoteRow[] | null>(null);
  /** Les todos de tous les profils. */
  everyTodo = $state.raw<TodoRow[] | null>(null);
  private declared = $state.raw<Notebook[]>([]);
  /** La corbeille de tous les profils. */
  trash = $state.raw<Trash>({ notes: [], notebooks: [], days: 30 });
  /** Note de la corbeille qu'on est en train de lire. */
  previewing = $state<string | null>(null);
  /** Dernier geste en cours d'enregistrement. */
  private writing: Promise<void> = Promise.resolve();
  /** Dernier todo ajouté depuis la liste. */
  private adding: Promise<boolean> = Promise.resolve(true);
  private cards = $state.raw<Profile[]>(knownProfiles());
  /** Quel profil montrer en arrivant, sur ce PC. */
  opening = $state.raw<Opening>(readOpening());
  /** Ce que ce réglage a donné la dernière fois : un choix fait à la main tient jusqu'à ce qu'il change. */
  private expected = expectedProfile(this.opening);
  /** Profil demandé. Il peut manquer tant que ce PC ne l'a pas reçu. */
  private wanted = $state(this.expected ?? recall<Profile>("profile")?.slug ?? this.cards[0]!.slug);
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
  /** Note dont on regarde les versions d'avant. */
  rewinding = $state<string | null>(null);
  toasts = $state.raw<Toast[]>([]);

  private sessions = new SvelteMap<string, NoteSession>();
  /** Copies de conflit en train d'être retirées. */
  private removing = new Set<string>();
  /** Note ouverte dans chaque profil quitté. */
  private places = new Map<string, string | null>();
  /** Dernière note lue dans chaque carnet, tag… */
  private lastIn = new Map<string, string>();
  /** Notes visitées, pour y revenir. `since` : quand on a ouvert la dernière. */
  private trail = { ids: [] as string[], at: -1, since: 0 };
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

  /** Un profil nommé par une note existe, même si sa fiche n'est pas (encore) dans le coffre. */
  profiles = $derived.by((): Profile[] => {
    const known = new Set(this.cards.map(({ slug }) => slug));
    const others = new Set((this.rows ?? []).map(({ profile }) => profile).filter((slug) => !known.has(slug)));
    return [...this.cards, ...[...others].map((slug) => ({ slug, title: slug, color: "teal" }))];
  });

  /** Le profil à l'écran. */
  profile = $derived(this.profiles.find(({ slug }) => slug === this.wanted) ?? this.profiles[0]!);

  /** Les notes du profil à l'écran. Tout ce qui s'affiche part d'ici. */
  notes = $derived(this.rows?.filter((note) => note.profile === this.profile.slug) ?? null);

  todos = $derived.by((): TodoRow[] | null => {
    if (!this.everyTodo || !this.notes) return null;
    const mine = new Map(this.notes.map((note) => [note.id, note]));
    return this.everyTodo.filter((todo) => {
      const note = mine.get(todo.note_id);
      return note && (!note.checklist || dated(todo));
    });
  });

  /** Tous ceux d'une note, même tenue hors de Todos : elle dit elle-même ce qu'il lui reste. */
  todosIn = $derived(byNote(this.everyTodo ?? []));

  tags = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const note of this.notes ?? []) for (const tag of note.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => a.localeCompare(b, "fr"));
  });

  /** Un carnet nommé par une note existe, même si sa fiche n'est pas (encore) dans le coffre. */
  notebooks = $derived.by((): Notebook[] => {
    const named = new Set((this.notes ?? []).flatMap(({ notebook }) => notebook ?? []));
    const { slug: profile } = this.profile;
    const known = this.declared.filter((notebook) => notebook.profile === profile || named.has(notebook.slug));
    for (const { slug } of known) named.delete(slug);
    const look = { icon: null, color: null, pinned: false, order: LOST };
    return sortNotebooks([...known, ...[...named].map((slug) => ({ slug, title: slug, profile, ...look }))]);
  });

  /** La corbeille du profil à l'écran. */
  bins = $derived.by(() => {
    const mine = ({ profile }: { profile: string }) => profile === this.profile.slug;
    return binned(this.trash.notes.filter(mine), this.trash.notebooks.filter(mine), this.declared.filter(mine));
  });

  private picked = $state.raw<ReadonlySet<string>>(new Set());
  /** D'où part une sélection à la touche Maj, et où elle s'arrête. */
  private anchor: string | null = null;
  head = $state.raw<string | null>(null);

  /** Les notes choisies ensemble, dans l'ordre de la liste ; seules comptent celles qu'elle montre. */
  chosen = $derived.by((): NoteRow[] => (this.picked.size ? (this.visible?.filter(({ id }) => this.picked.has(id)) ?? []) : []));

  conflicts = $derived(this.notes?.filter((note) => note.conflict_of) ?? []);

  shared = $derived(this.notes?.filter(({ id }) => shares.live(id)) ?? []);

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
    if (scope.kind === "conflicts") return this.conflicts;
    if (scope.kind === "shared") return pinnedFirst(this.shared);
    if (scope.kind === "notebook") return pinnedFirst(this.notes.filter((note) => note.notebook === scope.value));
    if (scope.kind === "tag") return pinnedFirst(this.notes.filter((note) => note.tags.includes(scope.value)));
    return pinnedFirst(this.notes);
  });

  async start(): Promise<void> {
    try {
      const vault = await api.currentVault();
      if (vault) this.enter(vault.root);
      else this.phase = "welcome";
    } catch (error) {
      this.phase = "welcome";
      this.fail(t("Ton dossier de notes ne s'ouvre pas", "Couldn't open your notes folder"), error);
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
      const { writing } = this;
      await writing;
      const [library, todos] = await Promise.all([api.library(), api.todos()]);
      if (turn !== this.refreshes) return;
      // Un geste pendant la lecture : ce qu'on vient de lire est déjà dépassé.
      if (writing !== this.writing) return this.refreshSoon();
      this.declared = library.notebooks;
      const read = this.trash.notes.find(({ id }) => id === this.previewing);
      this.setTrash(library.trash);
      // Un geste d'ici l'aurait déjà retirée : c'est un autre PC, ou le ménage.
      if (read && read.id !== this.previewing && this.view === "trash") this.say(t(`« ${nameOf(read)} » n'est plus dans la corbeille`, `“${nameOf(read)}” is no longer in the trash`));
      this.cards = library.profiles;
      this.problems = library.problems;
      tagColors.receive(library.colors);
      keymap.receive(library.keymap);
      this.everyTodo = todos;
      const rows = new Map(library.notes.filter((row) => !this.removing.has(row.id)).map((row) => [row.id, row]));
      // Ce qui n'est pas encore enregistré prime sur ce que le disque vient de répondre.
      for (const session of this.sessions.values())
        if (session.dirty || session.blank) rows.set(session.id, this.rowOf(session));
      this.rows = sortRows([...rows.values()]);
      this.keepProfile();
      // Un carnet vide reste vide : on n'y montre pas une note d'ailleurs.
      if (!this.selectedId && this.visible?.length) {
        // La dernière écrite, même quand des épinglées passent devant dans la liste.
        const shown = new Set(this.visible.map(({ id }) => id));
        this.open(this.rows.find(({ id }) => shown.has(id))!.id);
      }
    } catch (error) {
      this.rows ??= [];
      this.everyTodo ??= [];
      this.fail(t("Tes notes n'ont pas pu être lues", "Couldn't read your notes"), error);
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
        const { slug } = this.profile;
        const hits = await api.search(slug, text);
        if (this.query.trim() === text && this.profile.slug === slug) this.hits = new Map(hits.map((hit) => [hit.id, hit.snippet]));
      } catch (error) {
        this.fail(t("Recherche impossible", "Couldn't search"), error);
      }
    }, 90);
  }

  /** Ajoute la note aux notes choisies, ou l'en retire. La première fois, celle qu'on lit en fait partie. */
  pick(id: string): void {
    const { visible, selectedId } = this;
    const from = this.chosen.map((note) => note.id);
    if (!from.length && selectedId && visible?.some((note) => note.id === selectedId)) from.push(selectedId);
    this.picked = new Set(from.includes(id) ? from.filter((other) => other !== id) : [...from, id]);
    this.anchor = this.head = id;
  }

  /** Choisit toutes les notes jusqu'à celle-ci. */
  pickTo(id: string): void {
    const list = this.visible?.map((note) => note.id) ?? [];
    const kept = this.chosen.length ? this.anchor : this.selectedId;
    const start = Math.max(list.indexOf(kept ?? id), 0);
    const end = list.indexOf(id);
    this.anchor = list[start] ?? id;
    this.head = id;
    this.picked = new Set(list.slice(Math.min(start, end), Math.max(start, end) + 1));
  }

  pickAll(): void {
    this.picked = new Set(this.visible?.map(({ id }) => id));
    this.anchor = this.visible?.[0]?.id ?? null;
    this.head = this.visible?.at(-1)?.id ?? null;
  }

  unpick(): void {
    this.picked = new Set();
    this.anchor = this.head = null;
  }

  /** Montre un autre profil, là où on l'avait laissé. */
  switchTo(slug: string): void {
    if (slug === this.profile.slug) return;
    this.enterProfile(slug);
    const last = this.places.get(slug);
    const target = this.notes?.find((note) => note.id === last) ?? this.notes?.[0];
    if (target) this.open(target.id);
  }

  /** Celui où mène « Profil suivant », en boucle. */
  following = $derived(
    this.profiles.length > 1 ? this.profiles[(this.profiles.indexOf(this.profile) + 1) % this.profiles.length]! : null,
  );

  /** Rend `false` s'il n'y a qu'un profil. */
  nextProfile(): boolean {
    if (!this.following) {
      this.say(t("Tu n'as qu'un profil. Ajoutes-en un depuis son nom, en haut à gauche.", "You only have one profile. Add another from its name, at the top left."));
      return false;
    }
    this.switchTo(this.following.slug);
    return true;
  }

  private enterProfile(slug: string): void {
    this.places.set(this.profile.slug, this.selectedId);
    this.quit();
    this.wanted = slug;
    this.scope = { kind: "all" };
    this.query = "";
    this.hits = null;
    this.comparing = null;
    this.previewing = null;
    this.keepProfile();
  }

  /** Change la règle, et l'applique tout de suite. */
  setOpening(opening: Opening): void {
    this.opening = opening;
    writeOpening(opening);
    this.expected = expectedProfile(opening);
    if (this.expected && this.profiles.some(({ slug }) => slug === this.expected)) this.switchTo(this.expected);
  }

  /** De retour dans la fenêtre : l'heure a pu changer de profil. Jamais pendant qu'on écrit. */
  arrive(): void {
    const expected = expectedProfile(this.opening);
    if (expected === this.expected) return;
    this.expected = expected;
    const before = this.profile;
    const next = this.profiles.find(({ slug }) => slug === expected);
    if (this.phase !== "ready" || !next || next === before) return;
    this.switchTo(next.slug);
    this.say(t(`Profil ${next.title}, selon l'heure`, `${next.title} profile, based on the time`), "info", {
      label: t(`Revenir à ${before.title}`, `Back to ${before.title}`),
      run: () => this.switchTo(before.slug),
    });
  }

  private keepProfile(): void {
    localStorage.setItem("profiles", JSON.stringify(this.cards));
    if (this.profile.slug === this.wanted) localStorage.setItem("profile", JSON.stringify(this.profile));
  }

  /** Crée un profil et le montre. Rend `false` en cas d'échec. */
  async addProfile(title: string): Promise<boolean> {
    try {
      const color = COLORS.find(([name]) => this.profiles.every((profile) => profile.color !== name))?.[0] ?? "teal";
      const profile = await this.inTurn(() => api.saveProfile(null, title, color));
      this.cards = inOrder([...this.cards, profile]);
      this.touched();
      this.switchTo(profile.slug);
      return true;
    } catch (error) {
      this.fail(t("Profil non créé", "Profile not created"), error);
      return false;
    }
  }

  /** Renomme ou recolore. Visible tout de suite. */
  async editProfile(slug: string, change: Partial<Omit<Profile, "slug">>): Promise<void> {
    const before = this.cards;
    const edited = { ...this.profiles.find((profile) => profile.slug === slug)!, ...change };
    this.cards = inOrder([...before.filter((profile) => profile.slug !== slug), edited]);
    try {
      await this.inTurn(() => api.saveProfile(slug, edited.title, edited.color));
      this.touched();
      this.keepProfile();
    } catch (error) {
      this.cards = before;
      this.fail(t("Profil inchangé", "Profile not changed"), error);
    }
  }

  /** Seulement s'il est vide : les notes, elles, ne se suppriment qu'une à une. */
  async removeProfile(slug: string): Promise<void> {
    try {
      if (!(await this.flushAll())) throw new Error(t("une note n'est pas enregistrée", "a note isn't saved"));
      await this.inTurn(() => api.removeProfile(slug));
      if (this.profile.slug === slug) this.switchTo(DEFAULT_PROFILE);
      this.cards = this.cards.filter((profile) => profile.slug !== slug);
      this.touched();
    } catch (error) {
      this.fail(t("Profil non supprimé", "Profile not deleted"), error);
    }
  }

  /** Range une note dans un autre profil. Annulable. */
  async moveTo(id: string, slug: string): Promise<void> {
    const list = this.visible ?? [];
    const position = list.findIndex((note) => note.id === id);
    const neighbour = list[position + 1] ?? list[position - 1];
    await this.load(id);
    const session = this.sessions.get(id);
    const target = this.profiles.find((profile) => profile.slug === slug);
    if (!session || !target) return;
    const { profile, notebook } = session.draft.meta;
    const title = nameOf(this.rowOf(session));
    // Son carnet reste dans le profil qu'elle quitte, sauf si l'autre en a un de même nom.
    const name = this.declared.find((candidate) => candidate.slug === notebook)?.title;
    const twin = this.declared.find((candidate) => candidate.profile === slug && candidate.title === name);
    session.editMeta({ profile: slug === DEFAULT_PROFILE ? null : slug, notebook: twin?.slug ?? null });
    if (this.selectedId === id) {
      this.selectedId = null;
      this.session = null;
      if (neighbour) this.select(neighbour.id);
    }
    this.say(t(`« ${title} » est maintenant dans ${target.title}`, `“${title}” is now in ${target.title}`), "info", {
      label: t("Annuler", "Undo"),
      run: () => {
        const current = this.sessions.get(id) ?? session;
        this.sessions.set(id, current);
        current.editMeta({ profile, notebook });
        this.select(id);
      },
    });
  }

  get view(): "notes" | "todos" | "trash" {
    return this.screen;
  }

  set view(view: "notes" | "todos" | "trash") {
    // La page va disparaître : c'est le dernier moment pour noter où l'on en était.
    if (view !== this.screen) this.session?.leaving?.();
    this.screen = view;
  }

  /** Montre un carnet, un tag… et la note qu'on y lisait, sinon la première. */
  show(scope: Scope): void {
    this.unpick();
    this.view = "notes";
    this.scope = scope;
    this.query = "";
    this.hits = null;
    const { visible } = this;
    if (!visible || visible.some(({ id }) => id === this.selectedId)) return;
    const last = this.lastIn.get(this.scopeKey());
    const target = visible.find(({ id }) => id === last) ?? visible[0];
    if (target) this.open(target.id);
    else this.quit();
  }

  private scopeKey(): string {
    return JSON.stringify([this.profile.slug, this.scope]);
  }

  /** Quitte la note ouverte. Créée et jamais écrite, elle disparaît. */
  private quit(): void {
    const { session } = this;
    session?.leaving?.();
    if (session?.blank) this.scrap(session.id);
    else void session?.flush();
    this.comparing = null;
    this.rewinding = null;
    this.selectedId = null;
    this.session = null;
  }

  private scrap(id: string): void {
    this.sessions.delete(id);
    this.rows = this.rows?.filter((note) => note.id !== id) ?? null;
  }

  /** Revient à la note d'avant (`-1`), ou repart vers celle d'après. */
  go(step: 1 | -1): void {
    // Depuis les todos ou la corbeille, la note d'avant est celle qu'on a laissée ouverte.
    if (this.view !== "notes" && step < 0 && this.selectedId) {
      this.view = "notes";
      return;
    }
    const known = new Set(this.rows?.map(({ id }) => id));
    let at = this.trail.at + step;
    // Celles supprimées entre-temps ne comptent plus.
    while (this.trail.ids[at] && !known.has(this.trail.ids[at]!)) at += step;
    const id = this.trail.ids[at];
    if (!id) return;
    this.trail.at = at;
    // Le carnet affiché ne la contient peut-être pas : la liste doit la montrer quand même.
    if (!this.visible?.some((note) => note.id === id)) {
      this.scope = { kind: "all" };
      this.query = "";
      this.hits = null;
    }
    this.select(id);
  }

  private track(id: string): void {
    const { trail } = this;
    if (trail.ids[trail.at] !== id) {
      // En parcourant la liste aux flèches, on ne retient que les notes où l'on s'arrête.
      const passing = Date.now() - trail.since < 500 && trail.at >= 0;
      trail.ids = [...trail.ids.slice(0, trail.at + (passing ? 0 : 1)), id].slice(-100);
      if (trail.ids.at(-2) === id) trail.ids.pop();
      trail.at = trail.ids.length - 1;
    }
    trail.since = Date.now();
    if (!this.query && this.visible?.some((note) => note.id === id)) this.lastIn.set(this.scopeKey(), id);
  }

  select(id: string, line: number | null = null): void {
    const lost = this.trash.notes.find((note) => note.id === id);
    if (lost) return this.inTrash(lost);
    // Un lien, un conflit ou une annulation peut mener à un autre profil.
    const owner = this.rows?.find((note) => note.id === id)?.profile;
    if (owner && owner !== this.profile.slug) this.enterProfile(owner);
    this.view = "notes";
    this.reveal = line;
    this.rewinding = null;
    if (this.selectedId !== id || !this.session) this.open(id);
  }

  /** Montre les versions d'avant de la note. */
  async rewind(id: string): Promise<void> {
    this.select(id);
    const session = await this.sessionOf(id);
    if (!session || this.selectedId !== id) return;
    if (session.blank) return this.say(t("Cette note n'est pas encore écrite", "This note hasn't been written yet"));
    session.leaving?.();
    this.rewinding = id;
  }

  /** Remet le titre et le texte d'une version ; carnet et tags restent ceux d'aujourd'hui. `when` : sa date, en clair. */
  async rewindTo(id: string, version: Note, when: string): Promise<void> {
    const session = await this.sessionOf(id);
    if (!session) return;
    const kept = await this.write(async () => {
      if (!(await session.flush())) throw new Error(t("le texte actuel n'a pas pu être enregistré", "the current text couldn't be saved"));
      // Le texte d'aujourd'hui devient lui aussi une version : on pourra y revenir plus tard.
      await api.keepVersion();
    }, t("Retour impossible", "Couldn't go back"));
    if (!kept) return;
    const before = session.draft;
    session.replace({ meta: { ...before.meta, title: version.meta.title }, body: version.body });
    if (this.rewinding === id) this.rewinding = null;
    this.say(t(`Version remise : ${when}`, `Version restored: ${when}`), "info", {
      label: t("Annuler", "Undo"),
      run: () => {
        const current = this.sessions.get(id) ?? session;
        this.sessions.set(id, current);
        current.replace({ meta: { ...current.draft.meta, title: before.meta.title }, body: before.body });
        this.select(id);
      },
    });
  }

  /** Un lien, ou un autre PC, mène à une note supprimée. */
  private inTrash(note: { id: string; title: string; excerpt?: string }): void {
    const { id } = note;
    this.say(t(`« ${nameOf({ excerpt: "", ...note })} » est dans la corbeille`, `“${nameOf({ excerpt: "", ...note })}” is in the trash`), "info", {
      label: t("Voir", "See"),
      run: () => void this.peek(id),
    });
  }

  /** Montre une note de la corbeille, sans l'en sortir. */
  async peek(id: string): Promise<void> {
    const find = () => this.trash.notes.find((note) => note.id === id);
    if (!find()) await this.refresh();
    const note = find();
    if (!note) return this.say(t("Cette note n'est plus dans la corbeille", "This note is no longer in the trash"));
    if (note.profile !== this.profile.slug) this.enterProfile(note.profile);
    this.view = "trash";
    this.previewing = id;
  }

  /** Le texte d'une note de la corbeille. Ne passe pas par une session : rien ne pourra l'enregistrer. */
  async readBinned(id: string): Promise<Note> {
    const { writing } = this;
    // On vient peut-être de la supprimer : ses dernières frappes s'enregistrent encore.
    await writing;
    const note = await api.readNote(id);
    return writing === this.writing ? note : this.readBinned(id);
  }

  /** Si la note qu'on lisait n'y est plus, la suivante prend sa place. */
  private setTrash(trash: Trash): void {
    const order = () => this.bins.flatMap(({ notes }) => notes.map(({ id }) => id));
    const before = order();
    this.trash = trash;
    const { previewing } = this;
    if (!previewing) return;
    const now = order();
    if (!now.includes(previewing)) this.previewing = nextOf(before, now, previewing);
  }

  /** La note ouverte vient d'être supprimée ailleurs. */
  private leave({ meta }: Note): void {
    this.sessions.delete(meta.id);
    if (this.selectedId !== meta.id) return;
    this.selectedId = null;
    this.session = null;
    this.inTrash(meta);
    this.refreshSoon();
  }

  compare(copyId: string): void {
    this.select(copyId);
    this.comparing = copyId;
  }

  private open(id: string): void {
    this.unpick();
    if (this.selectedId !== id) this.quit();
    this.comparing = null;
    this.rewinding = null;
    this.selectedId = id;
    this.track(id);
    this.session = this.sessions.get(id) ?? null;
    void this.load(id);
  }

  /** Lit la note, ou vérifie que celle déjà en mémoire est à jour. */
  async load(id: string): Promise<void> {
    const session = this.sessions.get(id);
    if (session?.dirty || session?.blank) return;
    const { writing } = this;
    try {
      await writing;
      const note = await api.readNote(id);
      if (writing !== this.writing) return this.load(id);
      if (note.meta.deleted) return this.leave(note);
      const known = this.sessions.get(id);
      if (known) known.adopt(note);
      else this.sessions.set(id, new NoteSession(note, note, this.hooks));
      if (this.selectedId === id) this.session = this.sessions.get(id)!;
    } catch (error) {
      if (this.selectedId !== id || this.sessions.has(id)) return;
      this.selectedId = null;
      const exists = this.rows?.some((note) => note.id === id);
      if (exists) this.fail(t("Cette note ne s'ouvre pas", "Couldn't open this note"), error);
      else this.say(t("Cette note n'existe plus", "This note no longer exists"), "error");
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
        title: title || UNTITLED,
        profile: this.profile.slug === DEFAULT_PROFILE ? null : this.profile.slug,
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
    const open = options.open ?? true;
    if (title || !open) {
      session.touch();
      void session.flush();
    } else {
      // Rien n'est écrit avant la première frappe : ouverte par erreur, elle ne laisse pas de trace.
      this.hooks.changed(session);
    }
    if (open) {
      this.query = "";
      this.hits = null;
      this.select(session.id);
    }
    return session.id;
  }

  /** À la corbeille. Annulable. */
  async remove(...ids: string[]): Promise<void> {
    const wanted = new Set(ids);
    const blank = ids.filter((id) => this.sessions.get(id)?.blank);
    const rows = this.rows?.filter(({ id }) => wanted.has(id) && !blank.includes(id)) ?? [];
    const list = this.visible ?? [];
    const position = list.findIndex((note) => note.id === this.selectedId);
    const left = (note: NoteRow) => !wanted.has(note.id);
    const neighbour = list.slice(position + 1).find(left) ?? list.slice(0, Math.max(position, 0)).findLast(left);
    const leaving = this.selectedId !== null && wanted.has(this.selectedId);
    this.unpick();
    // Jamais écrite : il n'y a rien à mettre à la corbeille.
    for (const id of blank) this.scrap(id);
    if (rows.length) this.bin(rows);
    if (leaving) {
      this.selectedId = null;
      this.session = null;
      if (neighbour) this.select(neighbour.id);
    }
    const [first] = rows;
    if (!first) return;
    const gone = rows.map(({ id }) => id);
    const done = await this.write(async () => {
      // D'abord les dernières frappes, pour que la corbeille rende bien tout.
      await this.forget(gone);
      for (const id of gone) await api.trashNote(id);
    }, t("Suppression impossible", "Couldn't delete"));
    if (!done) return;
    this.refreshSoon();
    this.say(rows.length > 1 ? t(`${rows.length} notes sont dans la corbeille`, `${rows.length} notes are in the trash`) : t(`« ${nameOf(first)} » est dans la corbeille`, `“${nameOf(first)}” is in the trash`), "info", {
      label: t("Annuler", "Undo"),
      run: () => void this.restoreNotes(gone, leaving ? gone.find((id) => id === list[position]?.id) : gone[0]),
    });
  }

  /** Enregistre ces notes, puis cesse de les suivre : plus rien ne les réécrira. */
  private async forget(ids: string[]): Promise<void> {
    await Promise.all(
      ids.map(async (id) => {
        const session = this.sessions.get(id);
        await session?.flush();
        session?.discard();
        this.sessions.delete(id);
      }),
    );
  }

  /** Les montre dans la corbeille, sans attendre le disque. */
  private bin(notes: NoteRow[], notebooks: Notebook[] = []): void {
    const deleted = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    const mark = <T,>(items: T[]) => items.map((item) => ({ ...item, deleted }));
    const ids = new Set(notes.map(({ id }) => id));
    const slugs = new Set(notebooks.map(({ slug }) => slug));
    this.rows = this.rows?.filter(({ id }) => !ids.has(id)) ?? null;
    this.declared = this.declared.filter(({ slug }) => !slugs.has(slug));
    this.trash = {
      ...this.trash,
      notes: [...mark(notes), ...this.trash.notes],
      notebooks: [...mark(notebooks), ...this.trash.notebooks],
    };
  }

  /** L'inverse de `bin`. */
  private unbin(ids: Set<string>, slugs: Set<string>): void {
    const { notes, notebooks } = this.trash;
    const back = notebooks.filter(({ slug }) => slugs.has(slug)).map((notebook) => ({ ...notebook, deleted: null }));
    this.declared = [...this.declared, ...back];
    const known = new Set(this.declared.map(({ slug }) => slug));
    const live = notes
      .filter(({ id }) => ids.has(id))
      .map((note) => ({ ...note, deleted: null, notebook: note.notebook && known.has(note.notebook) ? note.notebook : null }));
    this.rows = sortRows([...(this.rows ?? []), ...live]);
    this.drop(ids, slugs);
  }

  private drop(ids: Set<string>, slugs: Set<string>): void {
    const { notes, notebooks } = this.trash;
    this.setTrash({
      ...this.trash,
      notes: notes.filter(({ id }) => !ids.has(id)),
      notebooks: notebooks.filter(({ slug }) => !slugs.has(slug)),
    });
  }

  /** `open` : celle à ouvrir ensuite. Sinon on reste dans la corbeille, et une note seule propose de s'ouvrir. */
  async restoreNotes(ids: string[], open?: string): Promise<void> {
    const wanted = new Set(ids);
    const slugs = this.trash.notes.flatMap(({ id, notebook }) => (wanted.has(id) && notebook) || []);
    const [title] = this.trash.notes.flatMap((note) => (wanted.has(note.id) ? nameOf(note) : []));
    const along = this.trash.notebooks.find(({ slug }) => slugs.includes(slug))?.title;
    this.unbin(wanted, new Set(slugs));
    const done = this.write(() => api.restoreNotes(ids), t("Restauration impossible", "Couldn't restore"));
    if (open) this.select(open);
    if (!(await done)) return;
    this.refreshSoon();
    const [only] = ids;
    if (open || ids.length > 1 || !only) return;
    this.say(t(`« ${title} » est restaurée${along ? `, avec son carnet « ${along} »` : ""}`, `“${title}” is restored${along ? `, with its notebook “${along}”` : ""}`), "info", {
      label: t("Ouvrir", "Open"),
      run: () => this.select(only),
    });
  }

  /** `notes` : celles qui reviennent dans le carnet. */
  async restoreNotebook(slug: string, notes: string[]): Promise<void> {
    const ids = new Set(notes);
    this.unbin(ids, new Set([slug]));
    this.rows = this.rows?.map((note) => (ids.has(note.id) && !note.notebook ? { ...note, notebook: slug } : note)) ?? null;
    const done = await this.write(async () => {
      await Promise.all(notes.map((id) => this.sessions.get(id)?.flush()));
      await api.restoreNotebook(slug, notes);
    }, t("Carnet non rétabli", "Notebook not restored"));
    if (done) await this.reload();
  }

  /** Pour de bon : à confirmer avant. */
  async erase(lines: Binned[]): Promise<void> {
    const notes = lines.flatMap((line) => line.notes.map(({ id }) => id));
    const notebooks = lines.flatMap(({ notebook, whole }) => (whole && notebook ? [notebook.slug] : []));
    this.drop(new Set(notes), new Set(notebooks));
    if (await this.write(() => api.erase(notes, notebooks), t("Suppression impossible", "Couldn't delete"))) this.refreshSoon();
  }

  /** Pour tous les PC. */
  setTrashDays(days: number): void {
    this.trash = { ...this.trash, days };
    void this.write(() => api.setTrashDays(days), t("Réglage non enregistré", "Setting not saved"));
  }

  toggleTodo(todo: TodoRow): Promise<boolean> {
    const done = !todo.done;
    return this.editTodo(todo, { done }, { done, done_at: done ? localMinute(new Date()) : null });
  }

  /** Ajoute un todo à la note « À trier » du profil affiché. Rend `false` s'il n'est pas enregistré. */
  addTodo(text: string): Promise<boolean> {
    const { slug } = this.profile;
    const add = async () => {
      const inboxes = this.notes?.filter((note) => INBOXES.includes(note.title) && !note.conflict_of) ?? [];
      try {
        await Promise.all(inboxes.map(({ id }) => this.sessions.get(id)?.flush()));
        const id = await this.inTurn(() => api.addTodo(INBOXES, INBOX, slug, text));
        this.touched();
        if (this.sessions.has(id)) void this.load(id);
        await this.refresh();
        return true;
      } catch (error) {
        this.fail(t("Todo non ajouté", "Todo not added"), error);
        return false;
      }
    };
    // L'un après l'autre : deux ajouts rapides créeraient chacun leur note.
    return (this.adding = this.adding.then(add));
  }

  /** Échéance et rappel d'un todo, depuis la liste. Annulable en recommençant : la note garde le reste de la ligne. */
  planTodo(todo: TodoRow, due: string | null, remind: string | null): void {
    void this.editTodo(todo, { plan: { due, remind } }, { due, remind_at: remind && due, every: due && todo.every });
  }

  /** Sans échéance, la première est aujourd'hui. */
  repeatTodo(todo: TodoRow, every: string | null): void {
    void this.editTodo(todo, { repeat: every }, { every, due: todo.due ?? (every && dayFrom(0)) });
  }

  prioritizeTodo(todo: TodoRow, priority: number | null): void {
    void this.editTodo(todo, { priority }, { priority });
  }

  /** Reporte ces échéances au jour `to`, à la même heure. Annulable. */
  async postponeTodos(todos: TodoRow[], to: string, label: string): Promise<void> {
    const moved = await Promise.all(
      todos.map((todo) => this.editTodo(todo, { postpone: to }, { due: postponed(todo.due!, to) })),
    );
    const done = todos.filter((_, index) => moved[index]);
    if (!done.length) return;
    this.say(t(`${done.length > 1 ? `${done.length} todos reportés` : "Todo reporté"} à ${label}`, `${done.length > 1 ? `${done.length} todos moved` : "Todo moved"} to ${label}`), "info", {
      label: t("Annuler", "Undo"),
      run: () => done.forEach((todo) => this.planTodo(todo, todo.due, remindToken(todo))),
    });
  }

  /** Rend `false` si la note n'a pas pu être modifiée. */
  private async editTodo(todo: TodoRow, change: TodoEdit, shown: Partial<TodoRow>): Promise<boolean> {
    const show = (patch: Partial<TodoRow>) => {
      this.everyTodo =
        this.everyTodo?.map((row) =>
          row.note_id === todo.note_id && row.line === todo.line ? { ...row, ...patch } : row,
        ) ?? null;
    };
    show(shown);
    try {
      await this.sessions.get(todo.note_id)?.flush();
      await this.inTurn(() => api.editTodo(todo.note_id, todo.line, todo.text, change));
      this.touched();
      if (this.sessions.has(todo.note_id)) void this.load(todo.note_id);
      this.refreshSoon();
      return true;
    } catch (error) {
      show(todo);
      this.fail(t("Ce todo n'a pas pu être modifié", "This todo couldn't be changed"), error);
      void this.refresh();
      return false;
    }
  }

  /** La note, chargée au besoin, pour la modifier depuis la liste. */
  private async sessionOf(id: string): Promise<NoteSession | undefined> {
    if (!this.sessions.has(id)) await this.load(id);
    return this.sessions.get(id);
  }

  /** Change ces notes ensemble ; `change` rend `null` pour celles qui n'ont rien à changer. Rend les autres, telles qu'avant. */
  private async editAll(ids: string[], change: (meta: Meta) => Partial<Meta> | null): Promise<Meta[]> {
    const sessions = await Promise.all(ids.map((id) => this.sessionOf(id)));
    return sessions.flatMap((session) => {
      if (!session) return [];
      const { meta } = session.draft;
      const edit = change(meta);
      if (!edit) return [];
      session.editMeta(edit);
      void session.flush();
      return meta;
    });
  }

  /** Dit ce qui vient d'être rangé, et comment revenir en arrière. */
  private filed(before: Meta[], where: string, back: (meta: Meta, was: Meta) => Partial<Meta>): void {
    const [first] = before;
    if (!first) return;
    const row = this.rows?.find(({ id }) => id === first.id);
    const name = row ? nameOf(row) : first.title;
    const what = before.length > 1 ? `${before.length} notes` : t(`« ${name} »`, `“${name}”`);
    const known = new Map(before.map((meta) => [meta.id, meta]));
    this.say(`${what} ${where}`, "info", {
      label: t("Annuler", "Undo"),
      run: async () => {
        const undone = await this.editAll([...known.keys()], (meta) => back(meta, known.get(meta.id)!));
        // Supprimées depuis : il n'y a plus rien à ranger.
        if (!undone.length) this.say(t(`Rien à annuler : ${before.length > 1 ? "ces notes sont" : "cette note est"} dans la corbeille`, `Nothing to undo: ${before.length > 1 ? "these notes are" : "this note is"} in the trash`));
      },
    });
  }

  /** Range des notes dans un carnet, ou hors de tout carnet. */
  async fileNotes(ids: string[], notebook: string | null): Promise<void> {
    const before = await this.editAll(ids, (meta) => ((meta.notebook ?? null) === notebook ? null : { notebook }));
    const title = this.notebooks.find(({ slug }) => slug === notebook)?.title;
    this.filed(before, title ? t(`→ carnet « ${title} »`, `→ notebook “${title}”`) : t("→ aucun carnet", "→ no notebook"), (_, was) => ({ notebook: was.notebook ?? null }));
  }

  /** Ajoute (ou retire) un tag à des notes. */
  async tagNotes(ids: string[], tag: string, on = true): Promise<void> {
    const put = ({ tags = [] }: Meta, wanted: boolean) => {
      if (tags.includes(tag) === wanted) return null;
      return { tags: wanted ? [...tags, tag] : tags.filter((other) => other !== tag) };
    };
    const before = await this.editAll(ids, (meta) => put(meta, on));
    this.filed(before, on ? `→ tag #${tag}` : t(`sans le tag #${tag}`, `no longer tagged #${tag}`), (meta) => put(meta, !on) ?? {});
  }

  /** Met des notes en tête de leur carnet et de toutes les notes, ou les en détache. Leur date ne change pas. */
  async pinNotes(ids: string[], on: boolean): Promise<void> {
    const before = await this.editAll(ids, (meta) => ((meta.pinned ?? false) === on ? null : { pinned: on }));
    const s = before.length > 1 ? "s" : "";
    const where = on ? t(`épinglée${s} en tête`, `pinned to the top`) : s ? t("ne sont plus épinglées", "no longer pinned") : t("n'est plus épinglée", "is no longer pinned");
    // Une seule : l'épingle le montre, et un clic l'enlève.
    if (ids.length > 1) this.filed(before, where, () => ({ pinned: !on }));
  }

  /** Celles de ces notes dont les cases peuvent quitter Todos, ou y revenir. « À trier » y reste : on y ajoute depuis Todos. */
  listable(ids: string[]): NoteRow[] {
    const boxed = new Set(this.everyTodo?.map((todo) => todo.note_id));
    return this.rows?.filter((row) => ids.includes(row.id) && (row.checklist || (boxed.has(row.id) && !INBOXES.includes(row.title)))) ?? [];
  }

  /** Garde les cases de ces notes hors de Todos, ou les y remet. Celles qui ont une échéance ou un rappel y restent. */
  async setAside(ids: string[], on: boolean): Promise<void> {
    const before = await this.editAll(ids, (meta) => ((meta.checklist ?? false) === on ? null : { checklist: on }));
    const changed = new Set(before.map(({ id }) => id));
    const kept = on && this.everyTodo?.some((todo) => changed.has(todo.note_id) && !todo.done && dated(todo));
    const verb = before.length > 1 ? "sont" : "est";
    const where = on ? t(`${before.length > 1 ? "ne sont" : "n'est"} plus dans Todos`, `${before.length > 1 ? "are" : "is"} no longer in Todos`) : t(`${verb} de nouveau dans Todos`, `${before.length > 1 ? "are" : "is"} back in Todos`);
    this.filed(before, kept ? t(`${where}, sauf les cases avec une échéance`, `${where}, except checkboxes with a due date`) : where, () => ({ checklist: !on }));
  }

  async toggleTag(id: string, tag: string): Promise<void> {
    const session = await this.sessionOf(id);
    if (!session) return;
    const tags = session.draft.meta.tags ?? [];
    session.editMeta({ tags: tags.includes(tag) ? tags.filter((other) => other !== tag) : [...tags, tag] });
  }

  /** Ouvre la note, titre sélectionné. */
  async rename(id: string): Promise<void> {
    this.select(id);
    await this.sessionOf(id);
    await tick();
    if (this.selectedId === id) document.querySelector<HTMLInputElement>("#note-title")?.select();
  }

  async duplicate(id: string): Promise<void> {
    const source = await this.sessionOf(id);
    if (!source) return;
    source.collect();
    const { meta, body } = source.draft;
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    const title = t(`${meta.title} (copie)`, `${meta.title} (copy)`);
    const copy: Note = { meta: { ...meta, id: newId(), title, created: now, updated: now, conflict_of: null, pinned: false }, body };
    const session = new NoteSession(copy, null, this.hooks);
    this.sessions.set(session.id, session);
    session.touch();
    void session.flush();
    this.select(session.id);
  }

  /** La note telle qu'elle est à l'écran, pas encore enregistrée peut-être. */
  async textOf(id: string): Promise<Note | undefined> {
    const session = await this.sessionOf(id);
    session?.collect();
    return session?.draft;
  }

  async copyText(id: string): Promise<void> {
    const note = await this.textOf(id);
    if (note) await this.copy(note.body.trim(), t("Texte copié", "Text copied"));
  }

  async copy(text: string, done: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.say(done);
    } catch (error) {
      this.fail(t("Copie impossible", "Couldn't copy"), error);
    }
  }

  async renameNotebook(slug: string, title: string): Promise<void> {
    const before = this.declared;
    this.declared = before.map((notebook) => (notebook.slug === slug ? { ...notebook, title } : notebook));
    try {
      await this.inTurn(() => api.renameNotebook(slug, title));
      this.touched();
    } catch (error) {
      this.declared = before;
      this.fail(t("Carnet non renommé", "Notebook not renamed"), error);
    }
  }

  /** Icône, couleur, épingle ou rang : visible tout de suite, enregistré ensuite. */
  editNotebooks(edits: [string, NotebookEdit][]): void {
    if (!edits.length) return;
    this.declared = this.declared.map((notebook) =>
      edits.reduce((known, [slug, edit]) => (slug === known.slug ? { ...known, ...edit } : known), notebook),
    );
    void this.write(() => api.editNotebooks(edits), t("Carnet non modifié", "Notebook not changed"));
  }

  /** `null` : la couleur d'office. */
  setTagColor(tag: string, color: string | null): void {
    const { [tag]: _, ...others } = tagColors.chosen;
    tagColors.chosen = color ? { ...others, [tag]: color } : others;
    void this.write(() => api.setTagColor(tag, color), t("Couleur non enregistrée", "Color not saved"));
  }

  /** Change des raccourcis pour tous les PC, d'un seul geste. Une valeur `null` rend la touche d'office. */
  setKeymap(changes: Record<string, string | null>): void {
    keymap.synced = applied(keymap.synced, changes);
    void this.write(() => api.setKeymap(changes), t("Raccourcis non enregistrés", "Shortcuts not saved"));
  }

  /** Un geste déjà à l'écran, enregistré dans l'ordre. Rend `false` si le disque l'a refusé : on relit alors tout. */
  private write(job: () => Promise<unknown>, failure: string): Promise<boolean> {
    return this.inTurn(job).then(
      () => {
        this.touched();
        return true;
      },
      (error: unknown) => {
        this.fail(failure, error);
        this.refreshSoon();
        return false;
      },
    );
  }

  /** Écrit après les gestes précédents. Une lecture du coffre commencée avant ne l'effacera pas de l'écran. */
  private inTurn<T>(job: () => Promise<T>): Promise<T> {
    const run = this.writing.then(job);
    this.writing = run.then(() => {}, () => {});
    return run;
  }

  /** Le met à la place `to` parmi ses semblables. Rend `false` s'il y est déjà. */
  moveNotebook(slug: string, to: number): boolean {
    const edits = ranksFor(peersOf(this.notebooks, slug), slug, to);
    this.editNotebooks(edits);
    return edits.length > 0;
  }

  /** À la corbeille, avec ses notes ; `keep` : elles restent, sans carnet. Annulable. */
  async removeNotebook(slug: string, keep: boolean): Promise<void> {
    const notebook = this.declared.find((candidate) => candidate.slug === slug);
    if (!notebook) return;
    const mine = (this.rows ?? []).filter((note) => note.notebook === slug);
    const ids = mine.map(({ id }) => id);
    this.bin(keep ? [] : mine, [notebook]);
    if (keep) this.rows = this.rows?.map((note) => (note.notebook === slug ? { ...note, notebook: null } : note)) ?? null;
    if (this.scope.kind === "notebook" && this.scope.value === slug) this.scope = { kind: "all" };
    if (!keep && this.selectedId && ids.includes(this.selectedId)) {
      this.selectedId = null;
      this.session = null;
      if (this.notes?.[0]) this.open(this.notes[0].id);
    }
    const done = await this.write(async () => {
      if (keep) await Promise.all(ids.map((id) => this.sessions.get(id)?.flush()));
      else await this.forget(ids);
      await api.trashNotebook(slug, ids, keep);
    }, t("Carnet non supprimé", "Notebook not deleted"));
    if (!done) return;
    await this.reload();
    const notes = keep || !ids.length ? "" : ids.length > 1 ? t(` avec ses ${ids.length} notes`, ` with its ${ids.length} notes`) : t(" avec sa note", " with its note");
    this.say(t(`Carnet « ${notebook.title} » dans la corbeille${notes}`, `Notebook “${notebook.title}” moved to the trash${notes}`), "info", {
      label: t("Annuler", "Undo"),
      run: () => void this.restoreNotebook(slug, ids),
    });
  }

  async createNotebook(title: string): Promise<string | null> {
    try {
      const { slug: profile } = this.profile;
      const slug = await this.inTurn(() => api.ensureNotebook(profile, title));
      this.touched();
      if (!this.declared.some((notebook) => notebook.slug === slug)) {
        const orders = this.declared.filter((notebook) => notebook.profile === profile).map(({ order }) => order);
        const order = Math.max(-STEP, ...orders) + STEP;
        this.declared = [...this.declared, { slug, title, profile, icon: null, color: null, pinned: false, order }];
      }
      return slug;
    } catch (error) {
      this.fail(t("Carnet non créé", "Notebook not created"), error);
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

  /** Le serveur annonce du nouveau. */
  news(): void {
    if (this.phase === "ready") this.auto.news();
  }

  /** Il reste quelque chose à envoyer, ou un envoi en cours à ne pas couper. */
  get leaving(): boolean {
    return (this.unsent || this.sync.running) && !this.sync.local;
  }

  /** Avant de fermer : les autres PC doivent trouver les dernières modifications. */
  async sendRest(): Promise<void> {
    // Celle en cours a pu commencer avant la dernière frappe.
    for (let i = 0; i < 2 && this.leaving; i++) await this.auto.now();
  }

  /** Envoie cette note à GitHub, où le serveur la lira. Échoue en disant pourquoi. */
  async send(id: string): Promise<void> {
    const session = await this.sessionOf(id);
    if (!(await this.flushAll())) throw new Error(t("la note n'a pas pu être enregistrée", "the note couldn't be saved"));
    if (session && session.id !== id)
      throw new Error(t("cette note a aussi changé ailleurs, compare d'abord les deux versions", "this note also changed elsewhere, compare the two versions first"));
    // Au démarrage, des modifications de la veille attendent peut-être encore. Et la synchro en cours a pu commencer
    // avant la dernière frappe : il en faut alors une autre.
    for (let i = 0; i < 3 && (this.leaving || this.sync.error || !this.sync.at); i++) {
      await this.auto.now();
      if (this.sync.local)
        throw new Error(t("tes notes ne sont que sur ce PC : sans dépôt GitHub, le serveur ne peut pas la lire", "your notes are only on this computer: without a GitHub repository, the server can't read it"));
      if (this.sync.error) throw new Error(t(`la note n'est pas partie vers GitHub (${this.sync.error})`, `the note wasn't sent to GitHub (${this.sync.error})`));
    }
  }

  private async syncOnce(): Promise<Outcome> {
    const quiet = !this.asked;
    // Une simple vérification de routine ne fait rien clignoter.
    if (this.asked || this.unsent) this.sync = { ...this.sync, running: true };
    let outcome: Outcome = "failed";
    let error = "";
    try {
      if (!(await this.flushAll())) throw new Error(t("une note n'a pas pu être enregistrée", "a note couldn't be saved"));
      this.unsent = false;
      const report = await api.syncNow(quiet);
      outcome = report.local_only ? "local" : "ok";
      if (this.asked) this.tell(report);
      this.warn(report);
      if (report.received || report.conflicts.length || report.set_aside.length) await this.reload();
    } catch (reason) {
      error = reason instanceof Error ? reason.message : String(reason);
      this.unsent = true;
      if (this.asked) this.fail(t("Synchronisation impossible", "Couldn't sync"), reason);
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
    if (report.local_only) this.say(t("Enregistré, mais seulement sur ce PC : aucun dépôt GitHub n'est relié.", "Saved, but only on this computer: no GitHub repository is connected."));
    else if (!report.received && !report.sent) this.say(t("Déjà à jour", "Already up to date"));
    else this.say(report.received ? t("Synchronisé, des changements ont été reçus", "Synced, changes were received") : t("Synchronisé", "Synced"));
  }

  private warn(report: SyncReport): void {
    const [first] = report.conflicts;
    if (first) {
      const more = report.conflicts.length - 1;
      const text = more
        ? t(`« ${first.title} » et ${more === 1 ? "une autre note" : `${more} autres notes`} ont changé sur deux PC`, `“${first.title}” and ${more === 1 ? "another note" : `${more} other notes`} changed on two computers`)
        : t(`« ${first.title} » a changé sur deux PC : les deux versions sont gardées`, `“${first.title}” changed on two computers: both versions are kept`);
      this.say(text, "info", { label: t("Comparer", "Compare"), run: () => this.compare(first.copy) });
    }
    if (report.set_aside.length) this.say(t(`Ce que tu avais écrit sur ce PC est gardé dans ${report.set_aside.join(", ")}`, `What you wrote on this computer is kept in ${report.set_aside.join(", ")}`));
  }

  /** Remplace l'original par la version choisie et retire la copie. Annulable. */
  async settle(original: Note, copy: Note, merged: Note): Promise<void> {
    const id = original.meta.id;
    const session = new NoteSession(merged, original, this.hooks);
    this.sessions.set(id, session);
    session.touch();
    this.select(id);
    this.removing.add(copy.meta.id);
    this.rows = this.rows?.filter((note) => note.id !== copy.meta.id) ?? null;
    try {
      // L'original d'abord : une coupure entre les deux laisse une copie de trop, jamais un trou.
      const saved = await session.flush();
      // L'original a pu partir à la corbeille entre-temps : la copie est alors tout ce qui reste.
      if (!saved || session.id !== id || session.draft.meta.deleted) return;
      this.sessions.get(copy.meta.id)?.discard();
      this.sessions.delete(copy.meta.id);
      if (!(await this.write(() => api.trashNote(copy.meta.id), t("La copie n'a pas pu être retirée", "The copy couldn't be removed")))) return;
      this.say(t("Les deux versions sont réunies", "Both versions are merged"), "info", {
        label: t("Annuler", "Undo"),
        run: () => {
          const current = this.sessions.get(id) ?? session;
          this.sessions.set(id, current);
          current.replace(original);
          void this.restoreNotes([copy.meta.id], copy.meta.id);
        },
      });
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

  /** Dans le profil à l'écran. */
  async importJoplin(folders: string[]): Promise<void> {
    const report = await api.joplinImport(this.profile.slug, folders);
    if (report.notes) this.touched();
    this.say(report.notes === 1 ? t("Une note importée de Joplin", "One note imported from Joplin") : t(`${report.notes} notes importées de Joplin`, `${report.notes} notes imported from Joplin`));
    if (report.problems.length) this.say(t(`Non repris : ${report.problems.join(" ; ")}`, `Not imported: ${report.problems.join("; ")}`), "error");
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
    await Promise.all([this.writing, this.adding]);
    const results = await Promise.all([...this.sessions.values()].map((session) => session.flush()));
    return results.every(Boolean);
  }

  say(text: string, tone: Toast["tone"] = "info", action?: Toast["action"]): void {
    const id = ++this.toastId;
    this.toasts = [...this.toasts.filter((toast) => toast.text !== text), { id, text, tone, action }].slice(-3);
    setTimeout(() => this.dismiss(id), tone === "error" || action ? 9000 : 3500);
  }

  fail(what: string, error: unknown): void {
    this.say(`${what}${COLON}${error instanceof Error ? error.message : String(error)}`, "error");
  }

  dismiss(id: number): void {
    this.toasts = this.toasts.filter((toast) => toast.id !== id);
  }

  private rowOf(session: NoteSession): NoteRow {
    const { meta } = session.draft;
    const known = this.rows?.find((note) => note.id === meta.id);
    return {
      id: meta.id,
      title: meta.title,
      profile: meta.profile ?? DEFAULT_PROFILE,
      notebook: meta.notebook ?? null,
      tags: meta.tags ?? [],
      conflict_of: meta.conflict_of ?? null,
      updated: session.written || !known ? new Date().toISOString() : known.updated,
      excerpt: known?.excerpt ?? "",
      pinned: meta.pinned ?? false,
      checklist: meta.checklist ?? false,
    };
  }

  private hooks = {
    save: api.saveNote,
    changed: (session: NoteSession) => {
      const rest = (this.rows ?? []).filter((note) => note.id !== session.id);
      this.rows = sortRows([this.rowOf(session), ...rest]);
      // Dès la frappe : sans s'arrêter d'écrire, rien n'est enregistré, et la synchro croirait qu'on a fini.
      this.auto.changed();
    },
    saved: (session: NoteSession) => {
      this.touched();
      if (session.draft.meta.deleted) return this.leave(session.draft);
      this.refreshSoon();
    },
    conflicted: (session: NoteSession, previousId: string) => {
      this.sessions.delete(previousId);
      this.sessions.set(session.id, session);
      if (this.selectedId === previousId) this.selectedId = session.id;
      this.say(t("Cette note a aussi changé ailleurs : tu écris maintenant dans une copie", "This note also changed elsewhere: you're now writing in a copy"), "info", {
        label: t("Comparer", "Compare"),
        run: () => this.compare(session.id),
      });
    },
    failed: (_: NoteSession, error: unknown) => this.fail(t("Enregistrement impossible, nouvel essai dans 5 s", "Couldn't save, trying again in 5 s"), error),
  };
}

const COPY = / \(conflit (.+), \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\)$/;

/** Le titre d'une copie de conflit, sans la mention ajoutée à sa création. */
export function titleOf(copy: Note): string {
  return copy.meta.title.replace(COPY, "") || UNTITLED;
}

/** Le PC d'où vient une copie de conflit. */
export function originOf(copy: Note): string | null {
  return COPY.exec(copy.meta.title)?.[1] ?? null;
}

export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Comme le cœur les rend. */
function inOrder(profiles: Profile[]): Profile[] {
  const late = ({ slug }: Profile) => Number(slug !== DEFAULT_PROFILE);
  return profiles.sort((a, b) => late(a) - late(b) || a.title.localeCompare(b.title, "fr"));
}

const dated = (todo: TodoRow) => todo.due !== null || todo.remind_at !== null;

/** Les épinglées en tête, chaque groupe gardant son ordre. */
function pinnedFirst(rows: NoteRow[]): NoteRow[] {
  return rows.some(({ pinned }) => pinned) ? rows.toSorted((a, b) => Number(b.pinned) - Number(a.pinned)) : rows;
}

function sortRows(rows: NoteRow[]): NoteRow[] {
  return rows.sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated) || (a.id < b.id ? 1 : -1));
}

export const store = new Store();
