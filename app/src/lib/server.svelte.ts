import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";

import { api } from "./api";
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
      listen("news", () => store.news()),
    ]);
    this.saved = await api.listenServer();
    return () => stops.forEach((stop) => stop());
  }

  async save(server: Server | null): Promise<void> {
    await api.setServer(server);
    this.saved = server;
  }
}

export const server = new ServerLink();

/** Propose la dernière version publiée. `quiet` : au démarrage, où l'absence de nouveauté ne se dit pas. */
export async function checkVersion(quiet: boolean): Promise<void> {
  try {
    const update = await api.newerVersion();
    if (update) {
      store.say(`La version ${update.version} est disponible`, "info", {
        label: "Télécharger",
        run: () => void openUrl(update.url).catch((error: unknown) => store.fail("Téléchargement", error)),
      });
    } else if (!quiet) store.say("Tu as la dernière version");
  } catch (error) {
    if (!quiet) store.fail("Vérification impossible", error);
  }
}
