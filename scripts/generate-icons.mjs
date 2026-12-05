#!/usr/bin/env node
// Regenerates every app icon from the single source: assets/icon.svg.
//
//   npm run icons
//
// Outputs (all committed, never hand-edited):
//   public/favicon.svg               copy of the source
//   public/favicon.ico               32x32 (PNG-in-ICO)
//   public/icons/icon-192.png        purpose "any"  — the mark as drawn, transparent corners
//   public/icons/icon-512.png        purpose "any"
//   public/icons/icon-maskable-512.png  full-bleed background, artwork inside the safe zone
//   public/icons/apple-touch-icon.png   180x180, full-bleed, fully opaque
//
// The source is a disc in the brand colour with the artwork on top. The
// full-bleed variants fill the whole square with that same colour (read from
// the source's <circle fill>) and shrink the artwork so it sits inside a
// circle of radius ART_RADIUS × size. The maskable safe zone is radius 0.40,
// so 0.38 leaves a little margin for circle and squircle masks.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(root, "assets/icon.svg");
const PUBLIC = path.join(root, "public");
const ICONS = path.join(PUBLIC, "icons");

// How far the artwork reaches from the centre, in source units (viewBox 160).
// The ring is r=60 with a 14-wide stroke, so it reaches 60 + 7 = 67.
const ART_EXTENT = 67;
const VIEWBOX = 160;
const ART_RADIUS = 0.38;

const source = await readFile(SOURCE, "utf8");

const bgMatch = source.match(/<circle[^>]*fill="(#[0-9a-fA-F]{6})"/);
if (!bgMatch) throw new Error("assets/icon.svg: expected a <circle fill=\"#rrggbb\"> background disc");
const BG = bgMatch[1];

const inner = source
  .replace(/^[\s\S]*?<svg[^>]*>/, "")
  .replace(/<\/svg>\s*$/, "")
  .replace(/<title>[\s\S]*?<\/title>/, "");

// Square, opaque background; artwork scaled about the centre into the safe zone.
function fullBleedSvg() {
  const k = (ART_RADIUS * VIEWBOX) / ART_EXTENT;
  const c = VIEWBOX / 2;
  return `<svg viewBox="0 0 ${VIEWBOX} ${VIEWBOX}" xmlns="http://www.w3.org/2000/svg">
<rect width="${VIEWBOX}" height="${VIEWBOX}" fill="${BG}"/>
<g transform="translate(${c} ${c}) scale(${k.toFixed(4)}) translate(${-c} ${-c})">${inner}</g>
</svg>`;
}

// Rasterise at 2x the target density, then downsample, for clean edges.
function render(svg, size) {
  const density = Math.ceil(((72 * size) / VIEWBOX) * 2);
  return sharp(Buffer.from(svg), { density }).resize(size, size);
}

// ICO container holding a single PNG image (supported by every current browser).
function pngToIco(png, size) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // image count
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0); // width
  entry.writeUInt8(size >= 256 ? 0 : size, 1); // height
  entry.writeUInt8(0, 2); // palette colours
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // colour planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(png.length, 8); // image size
  entry.writeUInt32LE(6 + 16, 12); // image offset
  return Buffer.concat([header, entry, png]);
}

await mkdir(ICONS, { recursive: true });

const outputs = [];
async function out(file, buf) {
  await writeFile(file, buf);
  outputs.push(path.relative(root, file));
}

await out(path.join(PUBLIC, "favicon.svg"), Buffer.from(source));

const fav32 = await render(source, 32).png().toBuffer();
await out(path.join(PUBLIC, "favicon.ico"), pngToIco(fav32, 32));

for (const size of [192, 512]) {
  await out(path.join(ICONS, `icon-${size}.png`), await render(source, size).png().toBuffer());
}

const bleed = fullBleedSvg();
await out(
  path.join(ICONS, "icon-maskable-512.png"),
  await render(bleed, 512).flatten({ background: BG }).removeAlpha().png().toBuffer(),
);
await out(
  path.join(ICONS, "apple-touch-icon.png"),
  await render(bleed, 180).flatten({ background: BG }).removeAlpha().png().toBuffer(),
);

console.log(`Generated from assets/icon.svg (background ${BG}):\n  ${outputs.join("\n  ")}`);
