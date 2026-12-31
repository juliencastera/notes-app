import { t } from "./lang.ts";

/**
 * Toutes les couleurs de l'application. Ajouter un thème : ajouter une entrée à `THEMES`, rien d'autre. Le CSS en est tiré
 * (`vite.config.ts`), les réglages la proposent, et `tests/themes.test.ts` vérifie ses contrastes.
 *
 * Une valeur est en `#rrggbb` ou en `oklch()`. `var(--hue)` y est la teinte du profil affiché.
 */
interface Palette {
  /** Fonds, du plus en retrait au plus proche : barre latérale, liste, page, fenêtres et menus. */
  side: string;
  panel: string;
  page: string;
  raised: string;
  /** Voile posé sur n'importe quel fond. */
  hover: string;
  /** L'élément choisi, puis le bouton enfoncé d'une paire. */
  selected: string;
  pressed: string;
  /** Texte sélectionné. */
  selection: string;
  /** Séparations, sans rôle à elles seules. */
  line: string;
  /** Contour d'un champ, et barre de défilement : se voient à 3:1. */
  control: string;
  scroll: string;
  text: string;
  muted: string;
  /** Actions et focus. */
  accent: string;
  onAccent: string;
  success: string;
  warning: string;
  danger: string;
  onDanger: string;
  /** Passages trouvés ou modifiés ; `ring` cerne celui qu'on regarde. */
  mark: string;
  ring: string;
  /** Le texte d'une note, dans les deux modes. */
  heading: string;
  strong: string;
  link: string;
  code: string;
  quote: string;
  /** Signes du Markdown. */
  syntax: string;
  /** Tags, carnets et profils : clarté et saturation, chacun y ajoute sa teinte. Icône, texte, fond du texte. */
  dotTone: string;
  inkTone: string;
  washTone: string;
  /** Derrière une fenêtre, sous un menu (contact puis ombre portée), et reflet d'un chargement. */
  scrim: string;
  contact: string;
  shade: string;
  shine: string;
}

interface Theme {
  id: string;
  label: string;
  scheme: "light" | "dark";
  palette: Palette;
}

export const THEMES = [
  {
    id: "notes-light",
    label: t("Notes clair", "Notes light"),
    scheme: "light",
    palette: {
      side: "oklch(0.95 0.014 var(--hue))",
      panel: "oklch(0.977 0.005 210)",
      page: "oklch(0.995 0.002 210)",
      raised: "oklch(1 0 0)",
      hover: "oklch(0.25 0.03 220 / 0.06)",
      selected: "oklch(0.905 0.035 var(--hue))",
      pressed: "oklch(1 0 0)",
      selection: "oklch(0.86 0.06 var(--hue))",
      line: "oklch(0.9 0.008 215)",
      control: "oklch(0.62 0.015 220)",
      scroll: "oklch(0.62 0.015 220)",
      text: "oklch(0.25 0.015 225)",
      muted: "oklch(0.47 0.018 225)",
      accent: "oklch(0.45 0.085 var(--hue))",
      onAccent: "oklch(0.99 0.005 var(--hue))",
      success: "oklch(0.47 0.1 155)",
      warning: "oklch(0.47 0.1 65)",
      danger: "oklch(0.5 0.17 27)",
      onDanger: "oklch(0.99 0.005 27)",
      mark: "oklch(0.9 0.09 85)",
      ring: "oklch(0.62 0.13 70)",
      heading: "oklch(0.25 0.015 225)",
      strong: "oklch(0.25 0.015 225)",
      link: "oklch(0.45 0.085 var(--hue))",
      code: "oklch(0.25 0.015 225)",
      quote: "oklch(0.3 0.016 225)",
      syntax: "oklch(0.455 0.018 225)",
      dotTone: "0.57 0.14",
      inkTone: "0.42 0.11",
      washTone: "0.925 0.05",
      scrim: "oklch(0.2 0.02 225 / 0.28)",
      contact: "oklch(0.2 0.02 225 / 0.08)",
      shade: "oklch(0.2 0.02 225 / 0.16)",
      shine: "oklch(1 0 0 / 0.7)",
    },
  },
  {
    // Papier à lettres : crème, brun sépia, encre bleue.
    id: "papier",
    label: t("Papier", "Paper"),
    scheme: "light",
    palette: {
      side: "#e9dfc9",
      panel: "#f1e8d6",
      page: "#f7f0e1",
      raised: "#fcf7eb",
      hover: "#5a401417",
      selected: "#e2d3b3",
      pressed: "#fcf7eb",
      selection: "#c9d6dc",
      line: "#dccfb5",
      control: "#8c7b59",
      scroll: "#8c7b59",
      text: "#3b3226",
      muted: "#62553f",
      accent: "#2a587c",
      onAccent: "#fbf6ea",
      success: "#416020",
      warning: "#7c4a04",
      danger: "#9c3027",
      onDanger: "#fdf6ec",
      mark: "#f0d38a",
      ring: "#a96f12",
      heading: "#6d3c17",
      strong: "#4a3115",
      link: "#2a587c",
      code: "#7f3f2b",
      quote: "#5c4f3a",
      syntax: "#625539",
      dotTone: "0.55 0.12",
      inkTone: "0.4 0.09",
      washTone: "0.885 0.05",
      scrim: "#3b302233",
      contact: "#4a381a1a",
      shade: "#4a381a33",
      shine: "#fffaf0a6",
    },
  },
  {
    // Matin couvert : gris bleuté, sans éclat.
    id: "brume",
    label: t("Brume", "Mist"),
    scheme: "light",
    palette: {
      side: "#d6dce4",
      panel: "#dfe4ea",
      page: "#e7ebf0",
      raised: "#f1f4f7",
      hover: "#26344c14",
      selected: "#c5d0de",
      pressed: "#f1f4f7",
      selection: "#b9c9e2",
      line: "#c6ced8",
      control: "#707c8b",
      scroll: "#6f7b8a",
      text: "#29313c",
      muted: "#4c5767",
      accent: "#3b5590",
      onAccent: "#f3f6fa",
      success: "#22643f",
      warning: "#7a4d00",
      danger: "#9c2a37",
      onDanger: "#fbf3f4",
      mark: "#ecd592",
      ring: "#98690a",
      heading: "#32497d",
      strong: "#29313c",
      link: "#365088",
      code: "#80386a",
      quote: "#445062",
      syntax: "#495465",
      dotTone: "0.53 0.12",
      inkTone: "0.39 0.09",
      washTone: "0.865 0.045",
      scrim: "#1f2a3a40",
      contact: "#1f2a3a1a",
      shade: "#1f2a3a33",
      shine: "#ffffff80",
    },
  },
  {
    id: "notes-dark",
    label: t("Notes sombre", "Notes dark"),
    scheme: "dark",
    palette: {
      side: "oklch(0.168 0.014 var(--hue))",
      panel: "oklch(0.188 0.008 225)",
      page: "oklch(0.21 0.008 225)",
      raised: "oklch(0.255 0.01 225)",
      hover: "oklch(0.95 0.02 210 / 0.07)",
      selected: "oklch(0.315 0.038 var(--hue))",
      pressed: "oklch(0.315 0.038 var(--hue))",
      selection: "oklch(0.36 0.06 var(--hue))",
      line: "oklch(0.295 0.01 225)",
      control: "oklch(0.55 0.014 220)",
      scroll: "oklch(0.55 0.014 220)",
      text: "oklch(0.92 0.006 210)",
      muted: "oklch(0.73 0.014 215)",
      accent: "oklch(0.8 0.085 var(--hue))",
      onAccent: "oklch(0.2 0.03 var(--hue))",
      success: "oklch(0.8 0.1 155)",
      warning: "oklch(0.83 0.1 80)",
      danger: "oklch(0.77 0.125 25)",
      onDanger: "oklch(0.2 0.03 25)",
      mark: "oklch(0.42 0.07 75)",
      ring: "oklch(0.78 0.12 80)",
      heading: "oklch(0.92 0.006 210)",
      strong: "oklch(0.92 0.006 210)",
      link: "oklch(0.8 0.085 var(--hue))",
      code: "oklch(0.92 0.006 210)",
      quote: "oklch(0.88 0.008 211)",
      syntax: "oklch(0.77 0.014 215)",
      dotTone: "0.76 0.12",
      inkTone: "0.87 0.08",
      washTone: "0.33 0.06",
      scrim: "oklch(0.2 0.02 225 / 0.28)",
      contact: "oklch(0.2 0.02 225 / 0.08)",
      shade: "oklch(0.2 0.02 225 / 0.16)",
      shine: "oklch(1 0 0 / 0.07)",
    },
  },
  {
    // Les couleurs de One Dark, l'éditeur Atom ; ses gris de commentaire, trop pâles pour du texte, sont éclaircis.
    id: "one-dark",
    label: "One Dark",
    scheme: "dark",
    palette: {
      side: "#21252b",
      panel: "#252931",
      page: "#282c34",
      raised: "#2f343e",
      hover: "#c8d3e914",
      selected: "#363d4a",
      pressed: "#414957",
      selection: "#364055",
      line: "#3b414d",
      control: "#7b8496",
      scroll: "#7b8496",
      text: "#ced3dc",
      muted: "#a6aebc",
      accent: "#6cb6f2",
      onAccent: "#1a1f27",
      success: "#98c379",
      warning: "#e5c07b",
      danger: "#f2959c",
      onDanger: "#24191c",
      mark: "#5a4c2c",
      ring: "#e5c07b",
      heading: "#f2959c",
      strong: "#e3b083",
      link: "#6cb6f2",
      code: "#a2cc84",
      quote: "#b9c0cc",
      syntax: "#cf9ee3",
      dotTone: "0.75 0.12",
      inkTone: "0.87 0.075",
      washTone: "0.37 0.055",
      scrim: "#12151a80",
      contact: "#0d0f1333",
      shade: "#0d0f1366",
      shine: "#ffffff12",
    },
  },
  {
    // À la manière de Claude Code : charbon chaud, ivoire, terre cuite.
    id: "terracotta",
    label: "Terracotta",
    scheme: "dark",
    palette: {
      side: "#1e1d1b",
      panel: "#232220",
      page: "#282724",
      raised: "#2d2b28",
      hover: "#f5e6d30f",
      selected: "#443830",
      pressed: "#4f4138",
      selection: "#573f33",
      line: "#3d3a35",
      control: "#878072",
      scroll: "#878072",
      text: "#ebe6da",
      muted: "#b8b1a2",
      accent: "#e08a6a",
      onAccent: "#241a15",
      success: "#a3bd7f",
      warning: "#e2b968",
      danger: "#f28b8b",
      onDanger: "#2a1718",
      mark: "#5b4824",
      ring: "#e2b968",
      heading: "#eba98e",
      strong: "#f5efe2",
      link: "#eb9f81",
      code: "#dcbf8a",
      quote: "#cfc7b6",
      syntax: "#beb7a8",
      dotTone: "0.75 0.105",
      inkTone: "0.88 0.065",
      washTone: "0.36 0.048",
      scrim: "#14110e80",
      contact: "#0e0c0a33",
      shade: "#0e0c0a66",
      shine: "#fff3e012",
    },
  },
  {
    // Sous-bois : vert-de-gris profond, texte sable, accent mousse.
    id: "foret",
    label: t("Forêt", "Forest"),
    scheme: "dark",
    palette: {
      side: "#202a2a",
      panel: "#253030",
      page: "#293535",
      raised: "#2f3d3d",
      hover: "#dfeacd14",
      selected: "#3a4b45",
      pressed: "#455950",
      selection: "#3e5346",
      line: "#3b4a49",
      control: "#80918a",
      scroll: "#80918a",
      text: "#ddd5bf",
      muted: "#babfac",
      accent: "#a9c58a",
      onAccent: "#1c2620",
      success: "#8fcba0",
      warning: "#e3bd7c",
      danger: "#f4a79b",
      onDanger: "#2b1b18",
      mark: "#5c5230",
      ring: "#e3bd7c",
      heading: "#bdd6a1",
      strong: "#ece4ce",
      link: "#97d1c3",
      code: "#ebc198",
      quote: "#cfcdb9",
      syntax: "#bfc4b1",
      dotTone: "0.77 0.1",
      inkTone: "0.89 0.065",
      washTone: "0.4 0.05",
      scrim: "#10181880",
      contact: "#0c121233",
      shade: "#0c121266",
      shine: "#f3ffe612",
    },
  },
] as const satisfies readonly Theme[];

export type ThemeId = (typeof THEMES)[number]["id"];
export type Scheme = Theme["scheme"];

/** Sans choix valable : l'apparence d'origine, claire ou sombre selon l'ordinateur. */
export const DEFAULTS = { light: "notes-light", dark: "notes-dark" } as const satisfies Record<Scheme, ThemeId>;

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

function rule(selector: string, { scheme, palette }: Theme): string {
  const tokens = Object.entries(palette).map(([name, value]) => `--${kebab(name)}:${value};`);
  return `${selector}{color-scheme:${scheme};${tokens.join("")}}`;
}

/** `data-theme` habille la page, et les aperçus des réglages. Un nom inconnu ne prend rien : il reste alors le défaut. */
export function themesCss(): string {
  const find = (scheme: Scheme) => THEMES.find(({ id }) => id === DEFAULTS[scheme])!;
  return [
    rule(":root", find("light")),
    rule('[data-scheme="dark"]', find("dark")),
    ...THEMES.map((theme) => rule(`[data-theme="${theme.id}"]`, theme)),
  ].join("\n");
}
