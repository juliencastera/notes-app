import { convertFileSrc } from "@tauri-apps/api/core";

import { api } from "./api";
import { store } from "./store.svelte";
import { t } from "./lang";

const PREFIX = "../../assets/";
/** Images collées pendant cette session : affichées depuis la mémoire, sans attendre leur écriture sur le disque. */
const pasted = new Map<string, string>();

export function resolveImage(src: string): string {
  if (!src.startsWith(PREFIX)) return src;
  return pasted.get(src) ?? convertFileSrc(`${store.root}/assets/${src.slice(PREFIX.length)}`);
}

/** Rend tout de suite le chemin définitif (le nom est l'empreinte du contenu) et écrit le fichier en arrière-plan. */
export async function attachImage(file: File): Promise<string> {
  const content = new Uint8Array(await file.arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", content));
  const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const extension = { "image/jpeg": "jpg", "image/svg+xml": "svg" }[file.type] ?? file.type.slice("image/".length);
  const path = `${PREFIX}${hash.slice(0, 2)}/${hash}.${extension}`;
  pasted.set(path, URL.createObjectURL(file));
  if (content.length > 10 * 1024 * 1024) store.say(t("Image de plus de 10 Mo : elle ralentira chaque synchronisation", "Image over 10 MB: it will slow down every sync"));
  void api.addAsset(content, extension).catch((error: unknown) => {
    pasted.delete(path);
    store.fail(t("L'image n'a pas été enregistrée", "The image wasn't saved"), error);
  });
  return path;
}
