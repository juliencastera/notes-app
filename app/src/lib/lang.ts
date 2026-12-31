/**
 * La langue de l'interface : propre à ce PC, jamais synchronisée. `index.html` la choisit avant le premier affichage,
 * d'après le réglage de ce PC, sinon d'après le système. En changer recharge la page : elle ne bouge pas en cours de route.
 */
export const LANGUAGES = [
  ["fr", "Français"],
  ["en", "English"],
] as const;

export type Language = (typeof LANGUAGES)[number][0];

// Sans page (construction, tests) : le français.
export const language: Language = globalThis.document?.documentElement.lang === "en" ? "en" : "fr";

/** Un texte de l'interface, dans ses deux langues. */
export const t = <T>(fr: T, en: T): T => (language === "en" ? en : fr);

/** Pour les dates. L'anglais britannique écrit l'heure sur 24 h, comme le reste de l'application. */
export const LOCALE = t("fr", "en-GB");

/** Entre un intitulé et ce qui le suit. */
export const COLON = t(" : ", ": ");
