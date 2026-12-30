/** Ordre des carnets, et emojis qui les illustrent. */
import type { Notebook, NotebookEdit } from "./types";

const PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;

/** Le dernier emoji de ce texte. Un emoji peut compter plusieurs caractères : drapeau, teinte de peau, famille. */
export function emojiIn(text: string): string | null {
  const letters = [...new Intl.Segmenter("fr", { granularity: "grapheme" }).segment(text)];
  return letters.findLast(({ segment }) => PICTURE.test(segment))?.segment ?? null;
}

/** Un carnet nommé par une note mais sans fiche : rien ne peut y être enregistré, il reste en bas. */
export const LOST = Number.POSITIVE_INFINITY;

export function sortNotebooks(notebooks: Notebook[]): Notebook[] {
  return notebooks.toSorted(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      // Pas de soustraction : l'écart entre deux infinis n'est pas un nombre.
      (a.order === b.order ? a.title.localeCompare(b.title, "fr") : a.order < b.order ? -1 : 1),
  );
}

/** Ceux parmi lesquels il peut changer de place, lui compris : un épinglé reste avec les épinglés. */
export function peersOf(notebooks: Notebook[], slug: string): Notebook[] {
  const own = notebooks.find((notebook) => notebook.slug === slug);
  return notebooks.filter(({ pinned, order }) => own && pinned === own.pinned && order !== LOST);
}

/** Écart entre deux rangs, comme dans le cœur. */
export const STEP = 1000;

/** Les rangs à écrire pour mettre ce carnet à la place `to`. Un seul d'ordinaire : moins de fiches, moins de conflits. */
export function ranksFor(peers: Notebook[], slug: string, to: number): [string, NotebookEdit][] {
  const others = peers.filter((notebook) => notebook.slug !== slug);
  const own = peers.find((notebook) => notebook.slug === slug);
  if (!own || peers.indexOf(own) === to || to < 0 || to > others.length) return [];
  const before = others[to - 1]?.order;
  const after = others[to]?.order;
  const order =
    before === undefined ? after! - STEP : after === undefined ? before + STEP : Math.floor((before + after) / 2);
  if ((before === undefined || order > before) && (after === undefined || order < after)) return [[slug, { order }]];
  return others
    .toSpliced(to, 0, own)
    .map((notebook, index) => ({ notebook, order: (index + 1) * STEP }))
    .filter(({ notebook, order }) => notebook.order !== order)
    .map(({ notebook, order }) => [notebook.slug, { order }]);
}
