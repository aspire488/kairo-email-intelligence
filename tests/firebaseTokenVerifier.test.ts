import crypto from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { verifyFirebaseIdToken } from '../src/server/firebaseTokenVerifier.ts';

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

interface TokenOptions {
  alg?: string;
  kid?: string;
  signingKey?: string;
  payload?: Record<string, unknown>;
}

function makeToken(options: TokenOptions = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: options.alg ?? 'RS256', kid: options.kid ?? KID, typ: 'JWT' };
  const payload = {
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: 'user-a',
    iat: now,
    auth_time: now,
    exp: now + 3600,
    email: 'user-a@example.com',
    email_verified: true,
    ...options.payload,
  };

  const encodedHeader = b64url(JSON.stringify(header));
  const encodedPayload = b64url(JSON.stringify(payload));
  const signature = crypto
    .sign('RSA-SHA256', Buffer.from(`${encodedHeader}.${encodedPayload}`), options.signingKey ?? privateKey)
    .toString('base64url');

  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

beforeAll(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: any) => {
      const url = String(input);
      if (url.includes('securetoken@system.gserviceaccount.com')) {
        return new Response(JSON.stringify({ [KID]: publicKey }), {
          status: 200,
          headers: { 'cache-control': 'public, max-age=3600' },
        });
      }
      throw new Error(`Unexpected network call in unit test: ${url}`);
    })
  );
});

describe('verifyFirebaseIdToken', () => {
  it('accepts a correctly signed token and returns the identity', async () => {
    const verified = await verifyFirebaseIdToken(makeToken());
    expect(verified.uid).toBe('user-a');
    expect(verified.email).toBe('user-a@example.com');
  });

  it('rejects a structurally malformed token', async () => {
    await expect(verifyFirebaseIdToken('not-a-jwt')).rejects.toThrow(/Malformed JWT/);
  });

  it('rejects an expired token', async () => {
    const token = makeToken({ payload: { exp: Math.floor(Date.now() / 1000) - 60 } });
    await expect(verifyFirebaseIdToken(token)).rejects.toThrow(/expired/i);
  });

  it('rejects a token minted for another audience', async () => {
    const token = makeToken({ payload: { aud: 'someone-else' } });
    await expect(verifyFirebaseIdToken(token)).rejects.toThrow(/audience/i);
  });

  it('rejects a token from a foreign issuer', async () => {
    const token = makeToken({ payload: { iss: 'https://securetoken.google.com/attacker' } });
    await expect(verifyFirebaseIdToken(token)).rejects.toThrow(/issuer/i);
  });

  it('rejects a tampered signature', async () => {
    const token = makeToken();
    const parts = token.split('.');
    const tampered = `${parts[0]}.${b64url(
      JSON.stringify({
        iss: `https://securetoken.google.com/${PROJECT}`,
        aud: PROJECT,
        sub: 'user-b',
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    )}.${parts[2]}`;
    await expect(verifyFirebaseIdToken(tampered)).rejects.toThrow(/signature/i);
  });

  it('rejects a signature made with a different private key', async () => {
    const { privateKey: otherKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    await expect(verifyFirebaseIdToken(makeToken({ signingKey: otherKey }))).rejects.toThrow(/signature/i);
  });

  it('refuses symmetric algorithms (alg confusion)', async () => {
    await expect(verifyFirebaseIdToken(makeToken({ alg: 'HS256' }))).rejects.toThrow(/algorithm/i);
  });

  it('rejects an unknown key id', async () => {
    await expect(verifyFirebaseIdToken(makeToken({ kid: 'unknown-kid' }))).rejects.toThrow(/kid/);
  });

  it('rejects a token whose email is not verified', async () => {
    const token = makeToken({ payload: { email_verified: false } });
    await expect(verifyFirebaseIdToken(token)).rejects.toThrow(/verified/i);
  });

  it('rejects a token without a subject', async () => {
    const token = makeToken({ payload: { sub: '' } });
    await expect(verifyFirebaseIdToken(token)).rejects.toThrow(/subject/i);
  });
});
