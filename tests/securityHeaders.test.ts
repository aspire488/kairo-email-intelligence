import type { Server } from 'node:http';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { securityHeaders } from '../src/server/httpSecurity.ts';

// Regression guard: a CSP that blocks apis.google.com silently breaks Google
// sign-in in production builds only (the dev server applies no CSP at all).
let server: Server;
let base: string;
const previousNodeEnv = process.env.NODE_ENV;

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  const app = express();
  app.use(securityHeaders());
  app.get('/', (_req, res) => res.send('ok'));
  server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Server did not bind to a port');
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = previousNodeEnv;
});

async function headers(): Promise<Headers> {
  const res = await fetch(`${base}/`);
  return res.headers;
}

describe('production security headers', () => {
  it('allows the Google Identity script that the sign-in popup loads', async () => {
    const csp = (await headers()).get('content-security-policy') || '';
    expect(csp).toMatch(/script-src[^;]*https:\/\/apis\.google\.com/);
  });

  it('allows the Firebase auth handler frame and Google token endpoints', async () => {
    const csp = (await headers()).get('content-security-policy') || '';
    expect(csp).toMatch(/frame-src[^;]*https:\/\/\*\.firebaseapp\.com/);
    expect(csp).toMatch(/frame-src[^;]*https:\/\/accounts\.google\.com/);
    expect(csp).toMatch(/connect-src[^;]*https:\/\/identitytoolkit\.googleapis\.com/);
    expect(csp).toMatch(/connect-src[^;]*https:\/\/securetoken\.googleapis\.com/);
  });

  it('keeps popup sign-in working while still isolating the opener', async () => {
    expect((await headers()).get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');
  });

  it('denies framing and MIME sniffing and scopes the referrer', async () => {
    const h = await headers();
    expect(h.get('x-frame-options')).toBe('DENY');
    expect(h.get('x-content-type-options')).toBe('nosniff');
    expect(h.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(h.get('permissions-policy')).toContain('camera=()');
  });

  it('only emits HSTS over TLS', async () => {
    expect((await headers()).get('strict-transport-security')).toBeNull();
    const res = await fetch(`${base}/`, { headers: { 'x-forwarded-proto': 'https' } });
    expect(res.headers.get('strict-transport-security')).toContain('max-age=31536000');
  });
});
