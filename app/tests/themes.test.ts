import { describe, expect, it } from "vitest";

import page from "../index.html?raw";
import { COLORS } from "../src/lib/colors.svelte";
import { DEFAULTS, THEMES } from "../src/lib/themes";

const SOURCES = Object.entries({
  ...import.meta.glob<string>(["../src/**/*.{svelte,css,ts}", "!../src/lib/themes.ts"], {
    query: "?raw",
    import: "default",
    eager: true,
  }),
  "../index.html": page,
});
const CSS = SOURCES.find(([path]) => path.endsWith("/app.css"))![1];
const HUES = COLORS.map(([color]) => {
  const hue = new RegExp(`\\[data-profile="${color}"\\] \\{\\s*--hue: (\\d+);`).exec(CSS);
  return Number(hue![1]);
});

/** Rouge, vert, bleu entre 0 et 1, puis opacité. */
type Rgba = [number, number, number, number];

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const encoded = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

function parse(color: string, hue: number): Rgba {
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(color);
  if (hex) {
    const [r, g, b] = [0, 2, 4].map((at) => parseInt(hex[1]!.slice(at, at + 2), 16) / 255) as [number, number, number];
    return [r, g, b, hex[2] ? parseInt(hex[2], 16) / 255 : 1];
  }
  const oklch = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(color.replace("var(--hue)", String(hue)));
  if (!oklch) throw new Error(`couleur illisible : ${color}`);
  const [lightness, chroma, angle] = oklch.slice(1, 4).map(Number) as [number, number, number];
  const a = chroma * Math.cos((angle * Math.PI) / 180);
  const b = chroma * Math.sin((angle * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((value) => encoded(clamp(value))) as [number, number, number];
  return [...rgb, Number(oklch[4] ?? 1)];
}

const over = (top: Rgba, under: Rgba): Rgba =>
  [...[0, 1, 2].map((at) => top[at]! * top[3] + under[at]! * (1 - top[3])), 1] as Rgba;

const luminance = ([r, g, b]: Rgba) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

function contrast(one: Rgba, other: Rgba): number {
  const [low, high] = [luminance(one), luminance(other)].sort((a, b) => a - b) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

it("calcule les contrastes comme le WCAG", () => {
  expect(contrast(parse("#000000", 0), parse("#ffffff", 0))).toBeCloseTo(21, 5);
  expect(contrast(parse("#767676", 0), parse("#ffffff", 0))).toBeCloseTo(4.54, 2);
  expect(contrast(parse("oklch(0 0 0)", 0), parse("oklch(1 0 0)", 0))).toBeCloseTo(21, 1);
});

describe.each(THEMES)("$label", ({ palette, scheme }) => {
  const SURFACES = ["side", "panel", "page", "raised"] as const;

  /** Les couples sous le seuil, chacun dans la pire des teintes de profil. */
  function failures(check: (color: (value: string) => Rgba, hue: number) => [string, number, Rgba, Rgba][]): string[] {
    const worst = new Map<string, [number, number]>();
    for (const hue of HUES) {
      for (const [name, least, one, other] of check((value) => parse(value, hue), hue)) {
        const ratio = contrast(one, other);
        if (ratio < least && ratio < (worst.get(name)?.[0] ?? Infinity)) worst.set(name, [ratio, hue]);
      }
    }
    return [...worst].map(([name, [ratio, hue]]) => `${name} : ${ratio.toFixed(2)} (teinte ${hue})`);
  }

  it("texte à 4,5:1 sur chaque fond, au repos, survolé et choisi", () => {
    expect(
      failures((color) => {
        const backs: [string, Rgba][] = SURFACES.flatMap((name): [string, Rgba][] => {
          const back = color(palette[name]);
          return [
            [name, back],
            [`${name} survolé`, over(color(palette.hover), back)],
          ];
        });
        backs.push(["selected", color(palette.selected)]);
        return backs.flatMap(([back, under]) =>
          (["text", "muted"] as const).map((name): [string, number, Rgba, Rgba] => [
            `${name} sur ${back}`,
            4.5,
            color(palette[name]),
            under,
          ]),
        );
      }),
    ).toEqual([]);
  });

  it("couleurs de sens à 4,5:1 sur chaque fond", () => {
    expect(
      failures((color) =>
        SURFACES.flatMap((back) =>
          (["accent", "success", "warning", "danger"] as const).flatMap((name): [string, number, Rgba, Rgba][] => [
            [`${name} sur ${back}`, 4.5, color(palette[name]), color(palette[back])],
            [`${name} sur ${back} survolé`, 4.5, color(palette[name]), over(color(palette.hover), color(palette[back]))],
          ]),
        ),
      ),
    ).toEqual([]);
  });

  it("texte des notes et des boutons pleins à 4,5:1, sélection et surlignage compris", () => {
    expect(
      failures((color) => {
        const page = color(palette.page);
        const written = ["text", "heading", "strong", "link", "code", "quote", "syntax"] as const;
        return [
          ...written.flatMap((name): [string, number, Rgba, Rgba][] => [
            [`${name} sur page`, 4.5, color(palette[name]), page],
            [`${name} sélectionné`, 4.5, color(palette[name]), color(palette.selection)],
          ]),
          ["code sur son fond", 4.5, color(palette.code), over(color(palette.hover), page)],
          ["text surligné", 4.5, color(palette.text), color(palette.mark)],
          ["text sur pressed", 4.5, color(palette.text), color(palette.pressed)],
          ["onAccent", 4.5, color(palette.onAccent), color(palette.accent)],
          ["onDanger", 4.5, color(palette.onDanger), color(palette.danger)],
        ];
      }),
    ).toEqual([]);
  });

  it("éléments d'interface à 3:1 : focus, champs, défilement, passage trouvé", () => {
    expect(
      failures((color) => [
        ...SURFACES.flatMap((back) =>
          (["accent", "control", "scroll"] as const).map((name): [string, number, Rgba, Rgba] => [
            `${name} sur ${back}`,
            3,
            color(palette[name]),
            color(palette[back]),
          ]),
        ),
        ["accent sur selected", 3, color(palette.accent), color(palette.selected)],
        ["ring sur page", 3, color(palette.ring), color(palette.page)],
      ]),
    ).toEqual([]);
  });

  it("tags, carnets et profils : texte à 4,5:1, icône à 3:1, dans les neuf teintes", () => {
    expect(
      failures((color, hue) => {
        const tone = (value: string) => color(`oklch(${value} ${hue})`);
        return [
          ["ink sur wash", 4.5, tone(palette.inkTone), tone(palette.washTone)],
          ...[...SURFACES, "selected" as const].map((back): [string, number, Rgba, Rgba] => [
            `dot sur ${back}`,
            3,
            tone(palette.dotTone),
            color(palette[back]),
          ]),
        ];
      }),
    ).toEqual([]);
  });

  it("ni blanc pur en fond, ni noir pur en texte", () => {
    for (const hue of HUES) {
      expect(luminance(parse(palette.page, hue))).toBeLessThan(1);
      expect(luminance(parse(palette.text, hue))).toBeGreaterThan(0);
      expect(luminance(parse(palette.page, hue)) > 0.4).toBe(scheme === "light");
    }
  });
});

it("chaque thème a son nom, et chaque côté son thème par défaut", () => {
  expect(new Set(THEMES.map(({ id }) => id)).size).toBe(THEMES.length);
  for (const scheme of ["light", "dark"] as const) {
    expect(THEMES.find(({ id }) => id === DEFAULTS[scheme])?.scheme).toBe(scheme);
  }
});

it("aucune couleur en dur hors des palettes", () => {
  const literal = /#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b(?!-)|\b(?:rgba?|hsla?|hwb|oklab|oklch|lab|lch|light-dark)\((?!var\()|(?:color|background|border|outline|fill|stroke|shadow)[\w-]*:[^;{]*\b(?:white|black|red|green|blue|gr[ae]y|orange|yellow)\b/gi;
  const found = SOURCES.flatMap(([path, text]) =>
    text
      .split("\n")
      .filter((line) => !/^\s*(?:\/\/|\/?\*)/.test(line) && line.match(literal))
      .map((line) => `${path} : ${line.trim()}`),
  );
  expect(found).toEqual([]);
});

it("toute variable utilisée existe, et aucune ne masque celle d'une palette", () => {
  const names = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]!);
  const palette = Object.keys(THEMES[0].palette).map(
    (name) => `--${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`,
  );
  const own = SOURCES.flatMap(([, text]) => names(text, /(--[\w-]+)["']?\s*[:=]/g));
  expect(own.filter((name) => palette.includes(name))).toEqual([]);
  const known = new Set([...palette, ...own]);
  const missing = SOURCES.flatMap(([path, text]) =>
    names(text, /var\((--[\w-]+)\)/g)
      .filter((name) => !known.has(name))
      .map((name) => `${path} : ${name}`),
  );
  expect(missing).toEqual([]);
});
