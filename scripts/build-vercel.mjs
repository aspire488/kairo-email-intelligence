// Builds KAIRO in Vercel's Build Output API v3 format (.vercel/output):
// static frontend from dist/, plus one bundled Node function for /api.
// The libsql web client (plain HTTPS) replaces the native one, so the bundle has no native binaries.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const out = path.join('.vercel', 'output');
const fn = path.join(out, 'functions', 'api.func');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(fn, { recursive: true });
fs.cpSync('dist', path.join(out, 'static'), { recursive: true });

await build({
  entryPoints: ['src/server/vercelEntry.ts'],
  outfile: path.join(fn, 'index.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  alias: { '@libsql/client': '@libsql/client/web' },
  // CommonJS dependencies inside an ESM bundle still call require().
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});

fs.writeFileSync(path.join(fn, '.vc-config.json'), JSON.stringify({
  runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60,
}, null, 2));
fs.writeFileSync(path.join(out, 'config.json'), JSON.stringify({
  version: 3,
  routes: [
    { src: '^/api(?:/.*)?$', dest: '/api' },
    { handle: 'filesystem' },
    { src: '^/(.*)$', dest: '/index.html' },
  ],
}, null, 2));
console.log('vercel output ready:', fs.statSync(path.join(fn, 'index.mjs')).size, 'bytes');
