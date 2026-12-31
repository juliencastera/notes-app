/** Le code qui relie un autre PC : où sont les notes, et le serveur. Il ne donne pas accès aux notes, GitHub s'en charge. */
import type { Server } from "./types";

export interface Pairing {
  remote: string;
  server: Server | null;
}

/** Le chiffre change si le contenu change de forme. */
const PREFIX = "notes1:";

export function writePairing({ remote, server }: Pairing): string {
  const bytes = new TextEncoder().encode(JSON.stringify(server ? [remote, server.url, server.token] : [remote]));
  return PREFIX + btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** `null` : ce n'est pas un code, ou il en manque un bout. */
export function readPairing(code: string): Pairing | null {
  // Une messagerie peut l'avoir coupé en plusieurs lignes.
  const text = code.replace(/\s+/g, "");
  if (!text.startsWith(PREFIX)) return null;
  try {
    const packed = atob(text.slice(PREFIX.length).replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(packed, (char) => char.charCodeAt(0));
    const parts: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!Array.isArray(parts) || !parts.length || !parts.every((part) => typeof part === "string" && part)) return null;
    const [remote, url, token] = parts as string[];
    // `ext::…` ferait lancer une commande à git.
    if (/^[\w+.-]+::/.test(remote!)) return null;
    if (parts.length === 1) return { remote: remote!, server: null };
    return parts.length === 3 ? { remote: remote!, server: { url: url!, token: token! } } : null;
  } catch {
    return null;
  }
}

/** Une adresse telle qu'on la reconnaît d'un coup d'œil. */
export const short = (address: string): string => address.replace(/^https?:\/\//, "").replace(/(?:\.git)?\/?$/, "");
