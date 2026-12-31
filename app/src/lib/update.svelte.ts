import { openUrl } from "@tauri-apps/plugin-opener";

import { api } from "./api";
import { store } from "./store.svelte";
import { t } from "./lang";

const RELEASES = "https://github.com/juliencastera/notes-app/releases/latest";

type Stage =
  | { at: "idle" | "checking" | "current" }
  | { at: "ready" | "installing"; version: string }
  | { at: "downloading"; version: string; percent: number }
  /** `version` : celle qu'on n'a pas réussi à installer ; sans elle, c'est la recherche qui a échoué. */
  | { at: "failed"; version: string | null; reason: string };

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** La mise à jour de l'application, de la recherche au redémarrage. */
class Updates {
  stage = $state.raw<Stage>({ at: "idle" });

  /** Une étape à ne pas déranger est en cours. */
  readonly busy = $derived(["checking", "downloading", "installing"].includes(this.stage.at));

  /** `quiet` : au démarrage, où seule une nouveauté se dit. */
  async check(quiet: boolean): Promise<void> {
    if (this.busy) return;
    this.stage = { at: "checking" };
    try {
      const version = await api.newerVersion();
      if (!version) {
        this.stage = { at: quiet ? "idle" : "current" };
        return;
      }
      this.stage = { at: "ready", version };
      if (quiet) store.say(t(`La version ${version} est disponible`, `Version ${version} is available`), "info", { label: t("Installer", "Install"), run: () => void this.install() });
    } catch (error) {
      this.stage = quiet ? { at: "idle" } : { at: "failed", version: null, reason: reasonOf(error) };
    }
  }

  /** Télécharge, met les notes à l'abri, installe : l'application redémarre d'elle-même. */
  async install(): Promise<void> {
    const { stage } = this;
    if (this.busy || !("version" in stage) || !stage.version) return;
    const { version } = stage;
    this.stage = { at: "downloading", version, percent: 0 };
    try {
      await api.downloadUpdate((percent) => {
        if (this.stage.at === "downloading") this.stage = { at: "downloading", version, percent };
      });
      this.stage = { at: "installing", version };
      await this.settle();
      // Comme à la fermeture : l'envoi a sa chance, sans s'éterniser.
      await Promise.race([store.sendRest(), new Promise((resolve) => setTimeout(resolve, 15_000))]);
      // On a pu écrire pendant l'envoi.
      await this.settle();
      await api.installUpdate();
    } catch (error) {
      const reason = reasonOf(error);
      this.stage = { at: "failed", version, reason };
      store.say(t(`Version ${version} non installée : ${reason}`, `Version ${version} wasn't installed: ${reason}`), "error", { label: t("Télécharger", "Download"), run: () => this.fetchByHand() });
    }
  }

  /** La page de la version, pour l'installer soi-même. */
  fetchByHand(): void {
    void openUrl(RELEASES).catch((error: unknown) => store.fail(t("Téléchargement", "Download"), error));
  }

  private async settle(): Promise<void> {
    if (!(await store.flushAll())) throw new Error(t("une note n'est pas enregistrée", "a note isn't saved"));
  }
}

export const updates = new Updates();
