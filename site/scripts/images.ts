/**
 * Prépare les images de la page depuis un dossier de captures : `pnpm images <dossier>`.
 *
 * Chaque image sort en AVIF et en WebP, à plusieurs largeurs, sous un nom qui change avec son contenu : le navigateur peut
 * la garder pour toujours. `src/images.json` dit à la page ce qui existe.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp, { type Region } from "sharp";

interface Shot {
  /** Nom de la capture, s'il diffère. */
  from?: string;
  widths: number[];
  crop?: Region;
}

// Captures prises à l'échelle 2. Chacune est cadrée pour s'afficher à sa vraie taille, et rester lisible.
const NARROW = [375, 560, 750];
const THEMES = ["notes-light", "papier", "brume", "notes-dark", "one-dark", "terracotta", "foret"];
const theme = (id: string): [string, Shot][] => [
  // La liste et la note, sans la barre des carnets.
  [`theme-${id}`, { widths: [1155, 1732, 2310], crop: { left: 410, top: 0, width: 2310, height: 1240 } }],
  // Le texte seul : sur un écran étroit, la barre d'outils le repousserait.
  [`theme-m-${id}`, { widths: NARROW, crop: { left: 0, top: 236, width: 750, height: 640 } }],
];

const SHOTS: Record<string, Shot> = {
  note: { from: "hero", widths: [700, 1000, 1360, 1980, 2720] },
  "note-m": { from: "hero-375", widths: NARROW, crop: { left: 0, top: 268, width: 730, height: 820 } },
  todos: { widths: [774, 1160, 1548], crop: { left: 412, top: 0, width: 1548, height: 1180 } },
  "todos-m": { from: "todos-400", widths: [400, 600, 800], crop: { left: 0, top: 0, width: 800, height: 746 } },
  aller: { widths: [375, 644, 966, 1376], crop: { left: 412, top: 92, width: 1376, height: 500 } },
  "aller-m": { from: "aller-400", widths: [400, 600, 800], crop: { left: 0, top: 88, width: 800, height: 400 } },
  comparer: { widths: [716, 1074, 1432], crop: { left: 928, top: 0, width: 1432, height: 810 } },
  "comparer-m": { from: "comparer-850", widths: [436, 654, 872], crop: { left: 828, top: 0, width: 872, height: 1110 } },
  partage: { widths: [300, 390, 585, 780] },
  ...Object.fromEntries(THEMES.flatMap(theme)),
};

const source = process.argv[2];
if (!source) throw new Error("Indique le dossier des captures : pnpm images <dossier>");

const out = join(import.meta.dirname, "../public/img");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const manifest: Record<string, { width: number; height: number; avif: string; webp: string }> = {};
for (const [name, { from = name, widths, crop }] of Object.entries(SHOTS)) {
  const input = readFileSync(join(source, `${from}.png`));
  const whole = crop ? await sharp(input).extract(crop).toBuffer() : input;
  const { width, height } = await sharp(whole).metadata();
  const sizes = widths.filter((size) => size <= width);
  const set = async (format: "avif" | "webp", quality: number) => {
    const files = sizes.map(async (size) => {
      const data = await sharp(whole).resize(size).toFormat(format, { quality, effort: 4 }).toBuffer();
      const file = `${name}-${size}.${createHash("sha256").update(data).digest("hex").slice(0, 8)}.${format}`;
      writeFileSync(join(out, file), data);
      return `/img/${file} ${size}w`;
    });
    return (await Promise.all(files)).join(", ");
  };
  manifest[name] = { width, height, avif: await set("avif", 58), webp: await set("webp", 80) };
  console.log(name, `${width} × ${height}`);
}
writeFileSync(join(import.meta.dirname, "../src/images.json"), `${JSON.stringify(manifest, null, 2)}\n`);
