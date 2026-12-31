import { expect, test } from "vitest";

import { fit, PANES, readPanes, widthOf } from "../src/lib/panes";

test("un volet reste entre ses bornes et laisse sa place à la note", () => {
  expect(fit("side", 300, 1600)).toBe(300);
  expect(fit("side", 20, 1600)).toBe(PANES.side.least);
  expect(fit("side", Infinity, 3000)).toBe(PANES.side.most);
  // À la plus petite taille de la fenêtre, la barre d'outils tient encore sur une ligne.
  expect(720 - fit("side", Infinity, 720) - fit("list", Infinity, 720)).toBeGreaterThanOrEqual(369);
});

test("la largeur gardée sur ce PC revient ; une valeur abîmée est ignorée", () => {
  expect(readPanes('{"side":260,"list":9999}')).toEqual({ side: 260, list: PANES.list.most });
  for (const broken of [null, "", "non", "null", '{"side":"large"}']) expect(readPanes(broken)).toEqual({});
  expect(widthOf("side", undefined)).toContain(`${PANES.side.usual}px`);
});
