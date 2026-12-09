import crypto from 'crypto';

/**
 * Firebase project that mints the ID tokens we validate. This is an identifier,
 * not a secret: the server never needs a Firebase API key.
 */
const RAW_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
const PLACEHOLDER_PATTERN = /^(replace-with|your-|your_|changeme|todo|example)/i;

/** Template values from .env.example are not configuration. */
const PROJECT_ID = PLACEHOLDER_PATTERN.test(RAW_PROJECT_ID) ? '' : RAW_PROJECT_ID;

export function isFirebaseAuthConfigured(): boolean {
  return PROJECT_ID.length > 0;
}
const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CachedCerts {
  certs: Record<string, string>;
  expiresAt: number;
}

let certsCache: CachedCerts | null = null;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  if (!forceRefresh && certsCache && Date.now() < certsCache.expiresAt) {
    return certsCache.certs;
  }

  try {
    const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) {
      throw new Error(`Failed to fetch Google public certs: ${res.statusText}`);
    }

    // Parse Cache-Control header if present
    const cacheControl = res.headers.get('cache-control');
    let maxAge = 3600; // default 1 hour
    if (cacheControl) {
      const match = cacheControl.match(/max-age=(\d+)/);
      if (match) {
        maxAge = parseInt(match[1], 10);
      }
    }

    const certs = await res.json();
    certsCache = {
      certs,
      expiresAt: Date.now() + maxAge * 1000,
    };
    return certs;
  } catch (err) {
    if (certsCache) {
      return certsCache.certs;
    }
    throw err;
  }
}

export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  name?: string;
}

/**
 * Independently verifies a Firebase ID token using Google's public x509 certs.
 * Validates cryptographic signature, issuer, audience, and expiration.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  if (!idToken || typeof idToken !== 'string') {
    throw new Error('Missing or invalid ID token format');
  }

  if (!isFirebaseAuthConfigured()) {
    throw new Error('Server authentication is not configured (FIREBASE_PROJECT_ID is unset)');
  }

  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT structure');
  }

  const [headerB64, payloadB64, signatureB64] = parts;

  let header: { alg: string; kid: string };
  let payload: {
    iss: string;
    aud: string;
    sub: string;
    exp: number;
    iat: number;
    auth_time: number;
    email?: string;
    name?: string;
  };

  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    throw new Error('Failed to parse JWT header or payload');
  }

  if (header.alg !== 'RS256') {
    throw new Error(`Unsupported JWT algorithm: ${header.alg}`);
  }

  if (!header.kid) {
    throw new Error('JWT header missing kid');
  }

  // Google rotates keys; an unknown kid gets one forced refresh before rejecting.
  let cert = (await getGooglePublicCerts())[header.kid];
  if (!cert) cert = (await getGooglePublicCerts(true))[header.kid];
  if (!cert) {
    throw new Error('No matching public key found for kid');
  }

  // Verify cryptographic signature
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const signature = Buffer.from(signatureB64, 'base64url');
  const isValidSig = verifier.verify(cert, signature);

  if (!isValidSig) {
    throw new Error('Cryptographic signature verification failed');
  }

  // Validate Claims
  const nowSec = Math.floor(Date.now() / 1000);

  // Small allowance for clock skew between Google and this server.
  const SKEW_SEC = 60;
  if (typeof payload.exp !== 'number' || payload.exp < nowSec) {
    throw new Error('Firebase ID token is expired');
  }

  const expectedIssuer = `https://securetoken.google.com/${PROJECT_ID}`;
  if (payload.iss !== expectedIssuer) {
    throw new Error(`Invalid issuer. Expected: ${expectedIssuer}, got: ${payload.iss}`);
  }

  if (payload.aud !== PROJECT_ID) {
    throw new Error(`Invalid audience. Expected: ${PROJECT_ID}, got: ${payload.aud}`);
  }

  if (typeof payload.iat !== 'number' || payload.iat > nowSec + SKEW_SEC) {
    throw new Error('ID token issued-at time is invalid');
  }

  if (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + SKEW_SEC) {
    throw new Error('ID token auth_time is invalid');
  }

  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid subject (uid) in ID token');
  }

  if ((payload as { email_verified?: boolean }).email_verified === false) {
    throw new Error('ID token email address is not verified');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    name: payload.name,
  };
}
