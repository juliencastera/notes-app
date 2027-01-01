/** Toutes les icônes de Notes, tirées de `brand/icon.svg` : l'application, le site et les notes partagées. `pnpm icons`. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const root = join(import.meta.dirname, "../..");
const site = (name: string) => join(root, "site/public", name);
const server = (name: string) => join(root, "crates/server/assets", name);
const app = (name: string) => join(root, "app/src-tauri/icons", name);

const SIDE = 256;
const svg = readFileSync(join(root, "brand/icon.svg"), "utf8");
// Le système découpe lui-même ces deux-là : le dessin rentre dans ce qui reste, sur un fond plein.
const inset = (scale: number) =>
  svg
    .replace("</title>", `</title><path fill="#0c1e22" d="M0 0H${SIDE}V${SIDE}H0Z"/><g transform="translate(${(SIDE * (1 - scale)) / 2} ${(SIDE * (1 - scale)) / 2}) scale(${scale})">`)
    .replace("</svg>", "</g></svg>");

// Dessiné directement à sa taille, jamais réduit : chaque bord reste sur un pixel.
const png = (source: string, size: number) =>
  sharp(Buffer.from(source), { density: (72 * size) / SIDE }).resize(size, size).ensureAlpha().png({ compressionLevel: 9 }).toBuffer();

/** Un `.ico` n'est qu'une table devant des PNG. */
async function ico(sizes: number[]): Promise<Buffer> {
  // À 24 px, la taille de la barre des tâches, le contour tomberait entre deux pixels.
  const thin = svg.replace("M16 16V240H128", "M10.667 10.667V245.333H128").replace("V16Z", "V10.667Z");
  const images = await Promise.all(sizes.map((size) => png(size === 24 ? thin : svg, size)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  images.forEach((image, i) => {
    const at = 6 + 16 * i;
    // 256 s'écrit 0.
    const side = (sizes[i] ?? 0) % 256;
    head.set([side, side, 0, 0, 1, 0, 32, 0], at);
    head.writeUInt32LE(image.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += image.length;
  });
  return Buffer.concat([head, ...images]);
}

writeFileSync(site("favicon.svg"), svg);
writeFileSync(site("favicon.ico"), await ico([16, 32, 48]));
writeFileSync(site("icon-192.png"), await png(svg, 192));
writeFileSync(site("icon-512.png"), await png(svg, 512));
writeFileSync(site("apple-touch-icon.png"), await png(inset(0.8), 180));
writeFileSync(site("icon-maskable.png"), await png(inset(0.62), 512));

writeFileSync(server("icon.svg"), svg);
writeFileSync(server("icon.png"), await png(inset(0.8), 512));

writeFileSync(app("icon.svg"), svg);
writeFileSync(app("32x32.png"), await png(svg, 32));
writeFileSync(app("128x128.png"), await png(svg, 128));
// Tauri donne la première image à la fenêtre ; Windows choisit parmi les autres.
writeFileSync(app("icon.ico"), await ico([32, 16, 24, 48, 64, 256]));
