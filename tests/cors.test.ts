import express from 'express';
import { describe, expect, it } from 'vitest';
import { corsAllowlist } from '../src/server/httpSecurity.ts';

async function preflight(origin: string) {
  const app = express();
  app.use(corsAllowlist('https://app.example.com'));
  app.get('/x', (_req, res) => res.json({ ok: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => server.once('listening', () => r()));
  const { port } = server.address() as { port: number };
  try {
    return await fetch(`http://127.0.0.1:${port}/x`, { method: 'OPTIONS', headers: { Origin: origin } });
  } finally {
    server.close();
  }
}

describe('CORS allowlist', () => {
  it('allows native shell origins and configured origins', async () => {
    for (const origin of ['tauri://localhost', 'capacitor://localhost', 'https://app.example.com']) {
      const res = await preflight(origin);
      expect(res.status).toBe(204);
      expect(res.headers.get('access-control-allow-origin')).toBe(origin);
      expect(res.headers.get('access-control-allow-credentials')).toBeNull();
    }
  });

  it('rejects unknown origins and never uses a wildcard', async () => {
    const res = await preflight('https://evil.example');
    expect(res.status).toBe(403);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});
