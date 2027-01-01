import { listen } from "@tauri-apps/api/event";

import { api } from "./api";
import { shares } from "./shares.svelte";
import { store } from "./store.svelte";
import type { Link, Server } from "./types";

/** La liaison avec le serveur du NAS. Sans elle, la synchro régulière fait le même travail, un peu plus tard. */
class ServerLink {
  saved = $state.raw<Server | null>(null);
  link = $state.raw<Link>({ state: "off" });

  /** Rend de quoi arrêter l'écoute. */
  async start(): Promise<() => void> {
    const stops = await Promise.all([
      listen<Link>("server", ({ payload }) => (this.link = payload)),
      listen("news", () => {
        store.news();
        // Un serveur d'avant le partage n'a rien à en dire ; la fenêtre « Partager » l'expliquera.
        shares.refresh().catch(() => {});
      }),
    ]);
    this.saved = await api.listenServer();
    return () => stops.forEach((stop) => stop());
  }

  async save(server: Server | null): Promise<void> {
    await api.setServer(server);
    this.saved = server;
    shares.forget();
  }
}

export const server = new ServerLink();
