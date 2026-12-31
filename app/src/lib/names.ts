import { t } from "./lang";

/** Ce que le fichier porte tant qu'aucun titre n'est écrit, dans toutes les langues : il va d'un PC à l'autre. */
export const UNTITLED = "Sans titre";

const LONGEST = 48;

interface Named {
  title: string;
  excerpt: string;
}

/** Où couper le début du texte : à un mot entier, sans dépasser la longueur d'un titre. */
function cut(excerpt: string): number {
  if (excerpt.length <= LONGEST) return excerpt.length;
  const space = excerpt.lastIndexOf(" ", LONGEST);
  return space > 0 ? space : LONGEST;
}

/** Le nom à montrer : sans titre, une note se reconnaît au début de son texte. Rien n'est écrit dans le fichier. */
export function nameOf({ title, excerpt }: Named): string {
  if (title !== UNTITLED) return title;
  if (!excerpt) return t(UNTITLED, "Untitled");
  const end = cut(excerpt);
  return end < excerpt.length ? `${excerpt.slice(0, end)}…` : excerpt;
}

/** La suite du texte, quand son début sert déjà de nom. */
export function restOf({ title, excerpt }: Named): string {
  return title === UNTITLED ? excerpt.slice(cut(excerpt)).trim() : excerpt;
}
