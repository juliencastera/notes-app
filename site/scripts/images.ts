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

const WIDE = [640, 960, 1280, 1920];
const NARROW = [420, 640, 828, 1108];

interface Shot {
  /** Nom de la capture, s'il diffère. */
  from?: string;
  widths: number[];
  crop?: Region;
}

// Les quatre étapes du week-end : la même fenêtre, cadrée au même format.
const NOTE_PANE = { left: 914, top: 0, width: 1646, height: 1219 };
const STEP = [640, 845, 1280, 1646];

const SHOTS: Record<string, Shot> = {
  note: { widths: [...WIDE, 2560] },
  "week-note": { from: "note", widths: STEP, crop: NOTE_PANE },
  "week-markdown": { from: "markdown", widths: STEP, crop: NOTE_PANE },
  "week-todos": { from: "todos-dit", widths: STEP, crop: { left: 400, top: 0, width: 2160, height: 1600 } },
  "week-partage": { from: "partage-pc", widths: STEP, crop: { left: 200, top: 0, width: 2160, height: 1600 } },
  aller: { from: "aller-m", widths: NARROW, crop: { left: 0, top: 0, width: 1108, height: 800 } },
  comparer: { widths: STEP, crop: { left: 914, top: 0, width: 1646, height: 790 } },
  "theme-notes-light": { from: "note", widths: WIDE },
  "theme-papier": { widths: WIDE },
  "theme-brume": { widths: WIDE },
  "theme-notes-dark": { widths: WIDE },
  "theme-one-dark": { widths: WIDE },
  "theme-terracotta": { widths: WIDE },
  "theme-foret": { widths: WIDE },
  "note-m": { widths: NARROW },
  "markdown-m": { widths: NARROW },
  "todos-m": { widths: NARROW },
  "comparer-m": { widths: NARROW, crop: { left: 0, top: 0, width: 1281, height: 830 } },
  "partage-tel": { widths: [360, 540, 780], crop: { left: 0, top: 62, width: 780, height: 1180 } },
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
