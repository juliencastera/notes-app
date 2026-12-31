/** Place un panneau sous le bouton qui l'ouvre, sans sortir de la fenêtre. */
export function placeUnder(panel: HTMLElement, trigger: HTMLElement): void {
  const anchor = trigger.getBoundingClientRect();
  panel.style.maxHeight = `${innerHeight - anchor.bottom - 14}px`;
  panel.style.top = `${anchor.bottom + 6}px`;
  panel.style.left = `${Math.max(8, Math.min(anchor.left, innerWidth - panel.offsetWidth - 8))}px`;
}
