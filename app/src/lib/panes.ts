/** Largeur des deux volets de gauche, en pixels. `share` : la part de la fenêtre qu'un volet ne dépasse jamais. */
export type Pane = "side" | "list";

export const PANES = {
  side: { usual: 204, least: 140, most: 400, share: 21.5 },
  list: { usual: 260, least: 182, most: 560, share: 27.2 },
} as const satisfies Record<Pane, { usual: number; least: number; most: number; share: number }>;

/** La largeur demandée, ramenée à ce que la fenêtre permet. */
export function fit(pane: Pane, width: number, room: number): number {
  const { least, most, share } = PANES[pane];
  return Math.round(Math.max(least, Math.min(width, most, (room * share) / 100)));
}

/** La même règle en CSS : une fenêtre rétrécie puis agrandie retrouve la largeur choisie. */
export function widthOf(pane: Pane, chosen: number | undefined): string {
  const { usual, least, share } = PANES[pane];
  return `clamp(${least}px, ${chosen ?? usual}px, ${share}vw)`;
}

export function readPanes(saved: string | null): Partial<Record<Pane, number>> {
  try {
    const { side, list } = JSON.parse(saved ?? "{}") as Partial<Record<Pane, unknown>>;
    return {
      ...(Number.isFinite(side) && { side: fit("side", side as number, Infinity) }),
      ...(Number.isFinite(list) && { list: fit("list", list as number, Infinity) }),
    };
  } catch {
    return {};
  }
}
