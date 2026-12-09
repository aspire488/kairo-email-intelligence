// Validates the agensi-skill/ package before it is zipped. Exit 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SKILL_DIR = path.join(ROOT, 'agensi-skill');
const MAX_BYTES = 50 * 1024 * 1024;
const REQUIRED = [
  'SKILL.md', 'README.md', 'CHANGELOG.md', 'LICENSE', 'scripts/kairo.mjs',
  'references/priority-model.md', 'references/gmail-query-syntax.md', 'references/security.md',
];
// Value-shaped patterns so docs that merely mention "refresh_token" do not trip the scan.
const SECRET_PATTERNS = [
  [/AIza[0-9A-Za-z_-]{30,}/, 'Google API key'],
  [/ya29\.[0-9A-Za-z_-]{20,}/, 'Google access token'],
  [/1\/\/[0-9A-Za-z_-]{40,}/, 'Google refresh token'],
  [/"?refresh_token"?\s*[:=]\s*"[^"\s]{12,}"/, 'refresh_token value'],
  [/-----BEGIN [A-Z ]*-----/, 'PEM block'],
  [/GOCSPX-[0-9A-Za-z_-]{20,}/, 'Google client secret'],
];

export function walk(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, base));
    else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

export function parseFrontmatter(text) {
  const m = text.replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) return null;
  const fm = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.*)$/);
    if (!kv) return null; // only flat key: value pairs are supported
    fm[kv[1]] = kv[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return fm;
}

export function validate(dir = SKILL_DIR) {
  const errors = [];
  if (!fs.existsSync(dir)) return [`missing directory ${dir}`];
  const files = walk(dir);
  for (const r of REQUIRED) if (!files.includes(r)) errors.push(`missing required file: ${r}`);

  if (files.includes('SKILL.md')) {
    const fm = parseFrontmatter(fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8'));
    if (!fm) errors.push('SKILL.md: frontmatter missing or not flat key: value YAML');
    else {
      if (!/^[a-z0-9-]{1,64}$/.test(fm.name ?? '')) errors.push('SKILL.md: name must match ^[a-z0-9-]{1,64}$');
      if (!fm.description) errors.push('SKILL.md: description missing');
      else if (fm.description.length > 1024) errors.push('SKILL.md: description exceeds 1024 chars');
    }
  }

  let total = 0;
  for (const f of files) {
    const abs = path.join(dir, f);
    total += fs.statSync(abs).size;
    const base = path.basename(f);
    if (f.split('/').includes('node_modules')) errors.push(`node_modules content: ${f}`);
    if (/^\.env/.test(base) || /\.(pem|key)$/.test(base) || base === 'token.json') errors.push(`sensitive file: ${f}`);
    const text = fs.readFileSync(abs, 'latin1');
    for (const [re, label] of SECRET_PATTERNS) if (re.test(text)) errors.push(`${label} pattern in ${f}`);
  }
  if (total >= MAX_BYTES) errors.push(`total size ${total} exceeds 50MB`);
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = validate();
  if (errors.length) {
    console.error('agensi validation FAILED:\n' + errors.map((e) => ' - ' + e).join('\n'));
    process.exit(1);
  }
  console.log('agensi validation OK');
}
