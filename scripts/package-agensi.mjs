// Builds kairo.mjs, validates, and writes a deterministic ZIP + manifest + sha256 into dist/agensi/.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { validate, walk, SKILL_DIR } from './validate-agensi.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist', 'agensi');
const NAME = 'kairo-email-intelligence';

export async function buildCli() {
  await build({
    entryPoints: [path.join(SKILL_DIR, 'src', 'cli.ts')],
    outfile: path.join(SKILL_DIR, 'scripts', 'kairo.mjs'),
    bundle: true, platform: 'node', format: 'esm', target: 'node18', legalComments: 'none',
    banner: { js: '#!/usr/bin/env node' },
  });
}

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// Minimal ZIP writer: deflate, UTF-8 names, fixed DOS timestamp 1980-01-01 00:00 for determinism.
export function makeZip(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(0x0800, 6); l.writeUInt16LE(8, 8);
    l.writeUInt16LE(0, 10); l.writeUInt16LE(0x21, 12); l.writeUInt32LE(crc, 14);
    l.writeUInt32LE(comp.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(nameBuf.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE((3 << 8) | 20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10); c.writeUInt16LE(0, 12); c.writeUInt16LE(0x21, 14); c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nameBuf.length, 28);
    c.writeUInt32LE((0o100644 << 16) >>> 0, 38); c.writeUInt32LE(offset, 42);
    locals.push(l, nameBuf, comp);
    centrals.push(c, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

export async function main() {
  await buildCli();
  const errors = validate();
  if (errors.length) throw new Error('validation failed:\n' + errors.map((e) => ' - ' + e).join('\n'));

  const shipped = (f) => /^(SKILL\.md|README\.md|CHANGELOG\.md|LICENSE)$/.test(f) || /^(scripts|references)\//.test(f);
  const names = walk(SKILL_DIR).filter(shipped).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const entries = names.map((name) => ({ name, data: fs.readFileSync(path.join(SKILL_DIR, name)) }));
  const version = (fs.readFileSync(path.join(SKILL_DIR, 'CHANGELOG.md'), 'utf8').match(/^##\s*\[?(\d+\.\d+\.\d+)/m) || [])[1];

  fs.mkdirSync(OUT, { recursive: true });
  const zip = makeZip(entries);
  const zipPath = path.join(OUT, `${NAME}.zip`);
  fs.writeFileSync(zipPath, zip);
  fs.writeFileSync(`${zipPath}.sha256`, `${sha(zip)}  ${NAME}.zip\n`);
  const manifest = {
    name: NAME, version,
    files: entries.map((e) => ({ path: e.name, size: e.data.length, sha256: sha(e.data) })),
    totalSize: entries.reduce((n, e) => n + e.data.length, 0),
    zip: { size: zip.length, sha256: sha(zip) },
  };
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`packaged ${zipPath} (${zip.length} bytes) sha256=${sha(zip)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
