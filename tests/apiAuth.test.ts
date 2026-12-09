import crypto from 'node:crypto';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Captured before fetch is replaced by the certificate stub below.
const realFetch = globalThis.fetch;

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const KID = 'test-kid';
const PROJECT = 'test-project';

function b64url(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

function validIdToken(uid = 'user-a'): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', kid: KID, typ: 'JWT' }));
  const payload = b64url(
    JSON.stringify({
      iss: `https://securetoken.google.com/${PROJECT}`,
      aud: PROJECT,
      sub: uid,
      iat: now,
      auth_time: now,
      exp: now + 3600,
      email: `${uid}@example.com`,
      email_verified: true,
    })
  );
  const signature = crypto
    .sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), privateKey)
    .toString('base64url');
  return `${header}.${payload}.${signature}`;
}

let server: Server;
let base: string;
let token: string;

async function call(path: string, init: RequestInit = {}) {
  return realFetch(`${base}${path}`, init);
}

function jsonBody(value: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  };
}

beforeAll(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: any, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('securetoken@system.gserviceaccount.com')) {
        return new Response(JSON.stringify({ [KID]: publicKey }), {
          status: 200,
          headers: { 'cache-control': 'public, max-age=3600' },
        });
      }
      if (url.startsWith('https://oauth2.googleapis.com/tokeninfo')) {
        // Synthetic tokeninfo: "ya29.owner-<uid>" belongs to <uid>@example.com.
        const accessToken = new URLSearchParams(String(init?.body ?? '')).get('access_token') ?? '';
        const owner = accessToken.match(/^ya29\.owner-(.+)$/)?.[1];
        if (!owner) return new Response('{"error":"invalid_token"}', { status: 400 });
        return new Response(
          JSON.stringify({ email: `${owner}@example.com`, scope: 'openid https://www.googleapis.com/auth/gmail.modify' }),
          { status: 200 }
        );
      }
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        // Synthetic Gemini key check: only this exact test key is "valid".
        const key = new Headers(init?.headers).get('x-goog-api-key');
        return new Response('{}', { status: key === 'AIzaTestValidKey_000000000000' ? 200 : 400 });
      }
      throw new Error(`Unexpected outbound fetch during tests: ${url}`);
    })
  );

  const { apiApp } = await import('../src/server/apiRouter.ts');
  server = apiApp.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Server did not bind to a port');
  base = `http://127.0.0.1:${address.port}`;
  token = validIdToken();
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  vi.unstubAllGlobals();
});

describe('public endpoints', () => {
  it('exposes a health check without leaking configuration values', async () => {
    const res = await call('/api/health');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.authConfigured).toBe(true);
    expect(body.aiConfigured).toBe(false);
    expect(JSON.stringify(body)).not.toMatch(/apiKey|secret|token/i);
    expect(res.headers.get('x-powered-by')).toBeNull();
  });

  it('returns JSON 404 for unknown API routes instead of the SPA shell', async () => {
    const res = await call('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('not_found');
  });

  it('sets no-store on API responses', async () => {
    const res = await call('/api/health');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});

describe('protected AI routes reject unauthenticated callers', () => {
  const payloads: Array<[string, unknown]> = [
    ['/api/ai/classify', { emails: [{ id: '1', from: 'a@b.com', subject: 's', snippet: 'x', date: 'now' }] }],
    ['/api/ai/briefing', { processedEmails: [{ subject: 's', from: 'a@b.com', category: 'IMPORTANT', priority: 1, action_required: false }] }],
    ['/api/ai/draft-reply', { emailSubject: 'Hi', latestMessage: 'Hello' }],
    ['/api/ai/smart-search', { query: 'unread invoices' }],
    ['/api/ai/chat', { messages: [{ role: 'user', content: 'what matters?' }], emails: [] }],
  ];

  it.each(payloads)('%s requires a bearer token', async (path, payload) => {
    const res = await call(path, jsonBody(payload));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('unauthenticated');
  });

  it('rejects the removed simulated test-token bypass', async () => {
    const res = await call('/api/ai/classify', {
      ...jsonBody({ emails: [{ id: '1', from: 'a@b.com', subject: 's', snippet: 'x', date: 'now' }] }),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test_simulated_admin' },
    });
    expect(res.status).toBe(401);
  });

  it('rejects a malformed authorization header', async () => {
    const res = await call('/api/ai/chat', {
      ...jsonBody({ messages: [{ role: 'user', content: 'hi' }], emails: [] }),
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic abc' },
    });
    expect(res.status).toBe(401);
  });

  it('rejects a forged token', async () => {
    const res = await call('/api/ai/chat', {
      ...jsonBody({ messages: [{ role: 'user', content: 'hi' }], emails: [] }),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${validIdToken()}x` },
    });
    expect(res.status).toBe(401);
  });
});

describe('protected session and device routes', () => {
  it('requires authentication to list devices', async () => {
    const res = await call('/api/devices');
    expect(res.status).toBe(401);
  });

  it('requires authentication to register a session', async () => {
    const res = await call('/api/auth/session', jsonBody({ accessToken: 'ya29.fake' }));
    expect(res.status).toBe(401);
  });

  it('requires authentication to pull sync state', async () => {
    const res = await call('/api/sync/pull');
    expect(res.status).toBe(401);
  });

  it('requires authentication to revoke a device', async () => {
    const res = await call('/api/devices/abc', { method: 'DELETE' });
    expect(res.status).toBe(401);
  });
});

describe('authenticated behaviour', () => {
  it('accepts a valid token and fails closed when Gemini is not configured', async () => {
    const res = await call('/api/ai/classify', {
      ...jsonBody({ emails: [{ id: '1', from: 'a@b.com', subject: 'Hello', snippet: 'x', date: 'now' }] }),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(503);
    const body = await res.json();
    // Must not return fabricated classifications.
    expect(body.error).toBe('ai_not_configured');
    expect(body.results).toBeUndefined();
  });

  it('rejects prototype-pollution keys in sync pushes', async () => {
    // Sent as raw JSON: an object literal `__proto__` key would set the
    // prototype instead of producing an own property to serialize.
    const res = await call('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: '{"classifications":{"__proto__":{"polluted":true}}}',
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_request');
  });

  it('rejects oversized batch classification requests', async () => {
    const emails = Array.from({ length: 41 }, (_, i) => ({
      id: String(i),
      from: 'a@b.com',
      subject: 's',
      snippet: 'x',
      date: 'now',
    }));
    const res = await call('/api/ai/classify', {
      ...jsonBody({ emails }),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(413);
  });

  it('rejects request bodies above the size limit', async () => {
    const res = await call('/api/sync/push', {
      ...jsonBody({ preferences: { blob: 'a'.repeat(600_000) } }),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(413);
  });
});

describe('session ownership and isolation', () => {
  const authed = (t: string, extra: Record<string, string> = {}) => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${t}`,
    ...extra,
  });

  it('refuses a Gmail token that belongs to another account', async () => {
    const res = await call('/api/auth/session', {
      method: 'POST',
      headers: authed(token),
      body: JSON.stringify({ accessToken: 'ya29.owner-user-b', deviceId: 'dev-1' }),
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('token_mismatch');
  });

  it('refuses an invalid Gmail token', async () => {
    const res = await call('/api/auth/session', {
      method: 'POST',
      headers: authed(token),
      body: JSON.stringify({ accessToken: 'ya29.garbage', deviceId: 'dev-1' }),
    });
    expect(res.status).toBe(401);
  });

  it('stores an owned token and hides it from other users', async () => {
    const save = await call('/api/auth/session', {
      method: 'POST',
      headers: authed(token),
      body: JSON.stringify({ accessToken: 'ya29.owner-user-a', deviceId: 'dev-1' }),
    });
    expect(save.status).toBe(200);

    const own = await call('/api/auth/session?deviceId=dev-1', { headers: authed(token) });
    expect((await own.json()).accessToken).toBe('ya29.owner-user-a');

    const other = validIdToken('user-b');
    const theirs = await call('/api/auth/session?deviceId=dev-1', { headers: authed(other) });
    expect(theirs.status).toBe(404);
    const devices = await call('/api/devices', { headers: authed(other) });
    expect((await devices.json()).devices).toEqual([]);
    const revoke = await call('/api/devices/dev-1', { method: 'DELETE', headers: authed(other) });
    expect((await revoke.json()).status).toBe('not_found');

    const listed = await call('/api/devices', { headers: authed(token) });
    expect(JSON.stringify(await listed.json())).not.toContain('ya29');
  });

  it('deletes all server-held data for the caller only', async () => {
    await call('/api/sync/push', {
      method: 'POST',
      headers: authed(token),
      body: JSON.stringify({ preferences: { keep: 'me' } }),
    });
    const res = await call('/api/account/data', { method: 'DELETE', headers: authed(validIdToken('user-b')) });
    expect(res.status).toBe(200);
    const pull = await call('/api/sync/pull', { headers: authed(token) });
    expect((await pull.json()).syncDoc.preferences).toEqual({ keep: 'me' });
  });

  it('rejects malformed email items on AI routes before any model call', async () => {
    const res = await call('/api/ai/classify', {
      method: 'POST',
      headers: authed(token),
      body: JSON.stringify({ emails: ['not-an-object'] }),
    });
    expect(res.status).toBe(400);
  });
});

describe('bring-your-own Gemini key', () => {
  const headers = (t: string) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${t}` });

  it('requires authentication', async () => {
    expect((await call('/api/ai/key')).status).toBe(401);
  });

  it('rejects a key Google does not accept', async () => {
    const res = await call('/api/ai/key', { method: 'PUT', headers: headers(token), body: JSON.stringify({ apiKey: 'AIzaWrongKey_00000000000000' }) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_ai_key');
  });

  it('saves a valid key per user and never returns it', async () => {
    const save = await call('/api/ai/key', { method: 'PUT', headers: headers(token), body: JSON.stringify({ apiKey: 'AIzaTestValidKey_000000000000' }) });
    expect(save.status).toBe(200);
    const mine = await call('/api/ai/key', { headers: headers(token) });
    const body = await mine.json();
    expect(body.userKey).toBe(true);
    expect(JSON.stringify(body)).not.toContain('AIzaTestValidKey');
    const theirs = await (await call('/api/ai/key', { headers: headers(validIdToken('user-c')) })).json();
    expect(theirs.userKey).toBe(false);
    const removed = await call('/api/ai/key', { method: 'DELETE', headers: headers(token) });
    expect((await removed.json()).userKey).toBe(false);
  });
});

describe('rate limiting', () => {
  it('throttles repeated session attempts from one client', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 61; i += 1) {
      const res = await call('/api/auth/session', jsonBody({ accessToken: 'ya29.fake' }));
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
    expect(statuses[statuses.length - 1]).toBe(429);
  });
});
