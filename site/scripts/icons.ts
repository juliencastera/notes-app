/** Les icônes du site, tirées de celle de l'application : `pnpm icons`. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const out = (name: string) => join(import.meta.dirname, "../public", name);
const svg = readFileSync(join(import.meta.dirname, "../../crates/server/assets/icon.svg"));
// Le système arrondit lui-même ces deux-là : fond plein, sans marge.
const full = Buffer.from(svg.toString().replace(/<rect[^>]*>/, '<rect width="1024" height="1024" fill="#0d5c6b"/>'));
const png = (source: Buffer, size: number) => sharp(source, { density: 300 }).resize(size).png({ compressionLevel: 9, palette: true }).toBuffer();

writeFileSync(out("favicon.svg"), svg);
writeFileSync(out("icon-192.png"), await png(svg, 192));
writeFileSync(out("icon-512.png"), await png(svg, 512));
writeFileSync(out("apple-touch-icon.png"), await png(full, 180));
writeFileSync(out("icon-maskable.png"), await png(full, 512));

// Un `.ico` n'est qu'un en-tête devant un PNG.
const small = await png(svg, 32);
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(1, 4);
head.set([32, 32, 0, 0, 1, 0, 32, 0], 6);
head.writeUInt32LE(small.length, 14);
head.writeUInt32LE(22, 18);
writeFileSync(out("favicon.ico"), Buffer.concat([head, small]));
