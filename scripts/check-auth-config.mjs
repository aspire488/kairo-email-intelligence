#!/usr/bin/env node
// Validates the KAIRO auth/AI configuration before building or deploying.
// Reports what is missing without ever printing a secret value.
import fs from 'node:fs';
import path from 'node:path';

const PLACEHOLDER = /^(replace-with|your-|your_|changeme|todo|example)/i;

function parseEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const rawLine of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const env = { ...parseEnvFile(path.resolve('.env')), ...process.env };

const required = [
  { key: 'VITE_FIREBASE_API_KEY', purpose: 'Firebase web API key (public identifier)' },
  { key: 'VITE_FIREBASE_AUTH_DOMAIN', purpose: 'Firebase auth domain, e.g. <project>.firebaseapp.com' },
  { key: 'VITE_FIREBASE_PROJECT_ID', purpose: 'Firebase project id' },
  { key: 'VITE_FIREBASE_APP_ID', purpose: 'Firebase web app id' },
  { key: 'FIREBASE_PROJECT_ID', purpose: 'Project id the server validates ID tokens against' },
  { key: 'GEMINI_API_KEY', purpose: 'Server-only Gemini key for AI features' },
];

const authKeys = new Set(['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID', 'FIREBASE_PROJECT_ID']);
const rows = [];
let authMissing = 0;
let aiMissing = 0;

for (const item of required) {
  const raw = (env[item.key] || '').trim();
  let state;
  if (!raw) state = 'MISSING';
  else if (PLACEHOLDER.test(raw)) state = 'PLACEHOLDER';
  else state = 'OK';

  if (state !== 'OK') {
    if (item.key === 'GEMINI_API_KEY') aiMissing += 1;
    else authMissing += 1;
  }
  rows.push({ key: item.key, state, purpose: item.purpose });
}

const width = Math.max(...rows.map((r) => r.key.length));
console.log('\nKAIRO configuration preflight\n');
for (const row of rows) {
  console.log(`  ${row.key.padEnd(width)}  ${row.state.padEnd(11)}  ${row.purpose}`);
}

// Structural sanity checks: a value of the wrong shape passes "present" but can
// never work, so it is worth failing before a build or deploy.
const shapes = [
  ['VITE_FIREBASE_API_KEY', /^AIza[0-9A-Za-z_-]{35}$/, 'should look like an AIza… Firebase web API key'],
  ['VITE_FIREBASE_AUTH_DOMAIN', /^[a-z0-9-]+\.(firebaseapp\.com|web\.app)$/i, 'should be <project>.firebaseapp.com'],
  ['VITE_FIREBASE_APP_ID', /^1:\d+:(web|android|ios):[0-9a-f]+$/i, 'should look like 1:<number>:web:<hash>'],
  ['FIREBASE_PROJECT_ID', /^[a-z0-9][a-z0-9-]{4,28}[a-z0-9]$/, 'should be a Firebase project id'],
];
const malformed = [];
for (const [key, pattern, hint] of shapes) {
  const value = (env[key] || '').trim();
  if (!value || PLACEHOLDER.test(value)) continue;
  if (!pattern.test(value)) {
    malformed.push(`  WARNING: ${key} ${hint}.`);
    authMissing += 1;
  }
}
if (malformed.length > 0) console.log(`\n${malformed.join('\n')}`);

const projectId = (env.FIREBASE_PROJECT_ID || '').trim();
const viteProjectId = (env.VITE_FIREBASE_PROJECT_ID || '').trim();
if (
  projectId &&
  viteProjectId &&
  !PLACEHOLDER.test(projectId) &&
  !PLACEHOLDER.test(viteProjectId) &&
  projectId !== viteProjectId
) {
  console.log(
    `\n  WARNING: FIREBASE_PROJECT_ID (${projectId}) does not match VITE_FIREBASE_PROJECT_ID (${viteProjectId}).`
  );
  authMissing += 1;
}

if (!fs.existsSync(path.resolve('.env'))) {
  console.log('\n  NOTE: no .env file found. Copy .env.example to .env and fill it in.');
}

if (authMissing > 0) {
  console.log(
    '\n  Sign-in is NOT configured. The app builds and runs, but the Google sign-in button stays disabled.\n'
  );
}
if (aiMissing > 0) {
  console.log('  AI is NOT configured. AI routes will answer 503 instead of fabricating results.\n');
}
if (authMissing === 0) {
  console.log('  Sign-in configuration accepted. Remember to rebuild the web, Android, and desktop artifacts.\n');
}
if (authMissing === 0 && aiMissing > 0) {
  console.log('  Gemini is optional and does not block sign-in.\n');
}

// Only Firebase configuration is a hard requirement for this preflight: a missing
// Gemini key degrades AI features but must not fail an auth check.
process.exit(authMissing === 0 ? 0 : 1);
