/** Identifiants de notes (ULID) et liens relatifs entre elles. */

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Créé ici plutôt que par le cœur : une nouvelle note s'ouvre sans attendre le disque. */
export function newId(time = Date.now()): string {
  let head = "";
  for (let rest = time, i = 0; i < 10; i++, rest = Math.floor(rest / 32)) head = ALPHABET[rest % 32] + head;
  const random = crypto.getRandomValues(new Uint8Array(16));
  return head + Array.from(random, (byte) => ALPHABET[byte % 32]).join("");
}

function year(id: string): number {
  let time = 0;
  for (const letter of id.slice(0, 10)) time = time * 32 + ALPHABET.indexOf(letter);
  return new Date(time).getUTCFullYear();
}

export function hrefTo(id: string): string {
  return `../${year(id)}/${id}.md`;
}

/** L'identifiant visé par un lien de note, ou `null` pour tout autre lien. */
export function noteIdOf(href: string): string | null {
  return /^\.\.\/\d{4}\/([0-9A-HJKMNP-TV-Z]{26})\.md$/.exec(href)?.[1] ?? null;
}
