/** Attente après la dernière modification, puis au plus, si on écrit sans s'arrêter. */
const PAUSE = 10_000;
const LONGEST = 60_000;
/** Recherche de nouveautés, fenêtre au premier plan ou non. */
const WATCHED = 60_000;
const UNWATCHED = 5 * 60_000;
const RETRIES = [15_000, 60_000, 2 * 60_000, 5 * 60_000];

/** `local` : aucun dépôt distant, il n'y a rien à aller chercher. */
export type Outcome = "ok" | "failed" | "local";

/** Décide quand synchroniser : après chaque pause de frappe, régulièrement, et de moins en moins souvent hors ligne. */
export class AutoSync {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private changedAt = 0;
  private lastRun = 0;
  private failures = 0;

  constructor(
    private readonly run: () => Promise<Outcome>,
    private readonly watched: () => boolean,
  ) {}

  changed(): void {
    const now = Date.now();
    this.changedAt ||= now;
    // Hors ligne, écrire ne doit pas multiplier les essais : le prochain est déjà prévu.
    if (this.failures && !this.running) return;
    this.wait(Math.min(PAUSE, this.changedAt + LONGEST - now));
  }

  /** Une synchro à la fois ; en demander une pendant une autre rend celle en cours. */
  now(): Promise<void> {
    this.running ??= this.attempt().finally(() => (this.running = null));
    return this.running;
  }

  /** Au retour dans la fenêtre ou du réseau : tout de suite, sauf si on vient de le faire. */
  soon(): void {
    if (this.failures || this.changedAt || Date.now() - this.lastRun > PAUSE) void this.now();
  }

  private async attempt(): Promise<void> {
    clearTimeout(this.timer);
    this.changedAt = 0;
    const outcome = await this.run();
    this.lastRun = Date.now();
    this.failures = outcome === "failed" ? this.failures + 1 : 0;
    if (outcome === "failed") this.wait(RETRIES[Math.min(this.failures, RETRIES.length) - 1]!);
    // Une modification faite pendant la synchro a déjà prévu la suivante.
    else if (outcome === "ok" && !this.changedAt) this.wait(this.watched() ? WATCHED : UNWATCHED);
  }

  private wait(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.now(), Math.max(delay, 0));
  }
}
