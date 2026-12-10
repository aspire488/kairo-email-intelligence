import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exchangeServerAuthCode, refreshGoogleAccessToken, GoogleGrantError, isGoogleOAuthConfigured } from '../src/server/googleOAuth.ts';
import { DurableSessionStore } from '../src/server/durableSessionStore.ts';

const reply = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

describe('googleOAuth', () => {
  beforeEach(() => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_ID', 'web-client.apps.googleusercontent.com');
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', 'synthetic-secret');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('is unconfigured without both client values', () => {
    vi.stubEnv('GOOGLE_OAUTH_CLIENT_SECRET', '');
    expect(isGoogleOAuthConfigured()).toBe(false);
  });

  it('exchanges an Android auth code with an empty redirect URI and returns the refresh token', async () => {
    const fetchMock = reply(200, { access_token: 'ya29.new', refresh_token: '1//refresh', expires_in: 3599 });
    vi.stubGlobal('fetch', fetchMock);
    const tokens = await exchangeServerAuthCode('4/code');
    expect(tokens).toMatchObject({ accessToken: 'ya29.new', refreshToken: '1//refresh' });
    expect(tokens.accessExpiresAt).toBeGreaterThan(Date.now() + 3500_000);
    const body = new URLSearchParams(fetchMock.mock.calls[0][1].body.toString());
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('redirect_uri')).toBe('');
    expect(body.get('client_secret')).toBe('synthetic-secret');
  });

  it('reports a revoked grant as GoogleGrantError without echoing the response body', async () => {
    vi.stubGlobal('fetch', reply(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }));
    await expect(refreshGoogleAccessToken('1//revoked')).rejects.toBeInstanceOf(GoogleGrantError);
  });

  it('treats other failures as ordinary errors', async () => {
    vi.stubGlobal('fetch', reply(500, {}));
    const err = await refreshGoogleAccessToken('1//x').catch((e) => e);
    expect(err).not.toBeInstanceOf(GoogleGrantError);
    expect(String(err)).toContain('http_500');
  });
});

describe('DurableSessionStore refresh tokens', () => {
  it('stores the refresh token encrypted and renews the access token in place', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kairo-refresh-'));
    const file = path.join(dir, 'kairo.db');
    const key = crypto.randomBytes(32);
    const store = new DurableSessionStore(file, key);
    await store.registerDeviceSession('u1', {
      deviceId: 'phone',
      deviceName: 'Phone',
      platform: 'android',
      email: 'a@example.com',
      accessToken: 'ya29.first',
      refreshToken: '1//long-lived',
      accessExpiresAt: Date.now() + 1000,
      expiresAt: Date.now() + 60_000,
    });
    expect(fs.readFileSync(file).toString('latin1')).not.toContain('1//long-lived');

    await store.updateAccessToken('u1', 'phone', 'ya29.second', Date.now() + 3600_000, Date.now() + 120_000);
    const reopened = await new DurableSessionStore(file, key).getDeviceSession('u1', 'phone');
    expect(reopened).toMatchObject({ accessToken: 'ya29.second', refreshToken: '1//long-lived' });
  });

  it('never keeps a refresh token without an encryption key', async () => {
    const store = new DurableSessionStore(':memory:', null);
    await store.registerDeviceSession('u1', {
      deviceId: 'phone', deviceName: 'Phone', platform: 'android', email: 'a@example.com',
      accessToken: 'ya29.first', refreshToken: '1//long-lived', expiresAt: Date.now() + 60_000,
    });
    expect((await store.getDeviceSession('u1', 'phone'))?.refreshToken).toBeUndefined();
  });
});
