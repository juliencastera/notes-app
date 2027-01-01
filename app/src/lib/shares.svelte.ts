import { api } from "./api";
import type { Server, Share, Wish } from "./types";

/** Un délai plus long ne tient pas dans un minuteur. */
const FAR = 2 ** 31 - 1;

/** Les notes partagées par un lien. Le serveur fait foi : ceci n'en est que le reflet, relu à chaque nouvelle. */
class Shares {
  private all = $state.raw<ReadonlyMap<string, Share>>(new Map());
  /** Avance quand un lien expire : la liste doit le montrer sans attendre. */
  private now = $state(Date.now());
  /** Une lecture partie avant un changement ne doit pas l'effacer en revenant. */
  private turn = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Le partage d'une note, même expiré. */
  of(note: string): Share | undefined {
    return this.all.get(note);
  }

  /** Son lien s'ouvre en ce moment. */
  live(note: string): boolean {
    const share = this.all.get(note);
    return share !== undefined && (share.expires === null || share.expires * 1000 > this.now);
  }

  async refresh(): Promise<void> {
    const turn = ++this.turn;
    const list = await api.shares();
    if (turn === this.turn) this.show(new Map(list.map((share) => [share.note, share])));
  }

  async create(note: string, wish: Wish): Promise<Share> {
    return this.keep(await api.shareNote(note, wish));
  }

  async change(note: string, wish: Wish): Promise<void> {
    this.keep(await api.changeShare(note, wish));
  }

  async stop(note: string): Promise<void> {
    await api.stopShare(note);
    this.turn++;
    this.show(new Map([...this.all].filter(([id]) => id !== note)));
  }

  /** Plus de serveur, ou un autre. */
  forget(): void {
    this.turn++;
    this.show(new Map());
  }

  private keep(share: Share): Share {
    this.turn++;
    this.show(new Map(this.all).set(share.note, share));
    return share;
  }

  private show(all: ReadonlyMap<string, Share>): void {
    this.all = all;
    this.now = Date.now();
    clearTimeout(this.timer);
    const next = Math.min(...[...all.values()].map(({ expires }) => (expires ?? Infinity) * 1000).filter((at) => at > this.now));
    if (next < Infinity) this.timer = setTimeout(() => this.show(this.all), Math.min(next - this.now, FAR));
  }
}

export const shares = new Shares();

/** L'adresse à envoyer. */
export const linkTo = (server: Server, share: Share): string => `${server.url.trim().replace(/\/+$/, "")}/p/${share.token}`;
