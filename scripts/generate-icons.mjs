// Generates the icon set required by the Tauri Windows bundler.
// Uses the KAIRO palette (forest #263B31, paper #F5F0E8, vermilion #E65038).
// No external image tooling is required: PNGs are encoded directly and the ICO
// embeds a PNG payload, which Windows Vista and later support.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.join('src-tauri', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

const FOREST = [0x26, 0x3b, 0x31];
const PAPER = [0xf5, 0xf0, 0xe8];
const VERMILION = [0xe6, 0x50, 0x38];

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(size, pixelAt) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0; // filter type: none
    for (let x = 0; x < size; x += 1) {
      const [r, g, b, a] = pixelAt(x, y);
      const offset = y * stride + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Distance from a point to a line segment, used to draw the K strokes. */
function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lengthSquared));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function makePixelFn(size) {
  const s = (value) => value * size;
  const stem = { x1: s(0.3), y1: s(0.24), x2: s(0.3), y2: s(0.76) };
  const upper = { x1: s(0.31), y1: s(0.5), x2: s(0.66), y2: s(0.24) };
  const lower = { x1: s(0.31), y1: s(0.5), x2: s(0.66), y2: s(0.76) };
  const stroke = s(0.075);

  return (x, y) => {
    // Rounded-square background: transparent outside the corner radius.
    const radius = size * 0.18;
    const cx = Math.min(Math.max(x, radius), size - 1 - radius);
    const cy = Math.min(Math.max(y, radius), size - 1 - radius);
    const outside = Math.hypot(x - cx, y - cy) > radius;
    if (outside) return [0, 0, 0, 0];

    const px = x + 0.5;
    const py = y + 0.5;

    const onK =
      distanceToSegment(px, py, stem.x1, stem.y1, stem.x2, stem.y2) <= stroke ||
      distanceToSegment(px, py, upper.x1, upper.y1, upper.x2, upper.y2) <= stroke ||
      distanceToSegment(px, py, lower.x1, lower.y1, lower.x2, lower.y2) <= stroke;

    if (onK) return [...PAPER, 255];

    // Vermilion accent mark in the lower-right, echoing the brand rule.
    const accentSize = size * 0.1;
    if (x >= size * 0.7 && x <= size * 0.7 + accentSize && y >= size * 0.68 && y <= size * 0.68 + accentSize) {
      return [...VERMILION, 255];
    }

    return [...FOREST, 255];
  };
}

function writePng(name, size) {
  const buffer = encodePng(size, makePixelFn(size));
  fs.writeFileSync(path.join(OUT_DIR, name), buffer);
  return buffer;
}

const png32 = writePng('32x32.png', 32);
writePng('128x128.png', 128);
writePng('128x128@2x.png', 256);
const png256 = writePng('icon.png', 256);
writePng('Square150x150Logo.png', 150);
writePng('Square44x44Logo.png', 44);
writePng('StoreLogo.png', 50);

// ICO container with a single 256x256 PNG frame (valid for Windows installers).
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(1, 4);

const icoEntry = Buffer.alloc(16);
icoEntry[0] = 0; // 256 px
icoEntry[1] = 0; // 256 px
icoEntry[2] = 0;
icoEntry[3] = 0;
icoEntry.writeUInt16LE(1, 4); // planes
icoEntry.writeUInt16LE(32, 6); // bit depth
icoEntry.writeUInt32LE(png256.length, 8);
icoEntry.writeUInt32LE(22, 12); // offset

fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), Buffer.concat([icoHeader, icoEntry, png256]));

console.log(`Wrote ${fs.readdirSync(OUT_DIR).length} icon files to ${OUT_DIR}`);
console.log(`32x32.png: ${png32.length} bytes, icon.ico: ${fs.statSync(path.join(OUT_DIR, 'icon.ico')).size} bytes`);

// Installable web app (PWA) icons, served from public/.
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  fs.writeFileSync(path.join('public', name), encodePng(size, makePixelFn(size)));
}
