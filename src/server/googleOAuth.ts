/**
 * Server-side Google OAuth for native sign-in. The Android app hands the server a one-time
 * auth code; the server trades it (with the web client's secret) for a refresh token, so
 * Gmail access can be renewed without asking the user to sign in again every hour.
 */
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

export interface GoogleTokens {
  accessToken: string;
  refreshToken?: string;
  /** Absolute time (ms) the access token stops working. */
  accessExpiresAt: number;
}

/** Google said the grant is gone (revoked, expired, or the code was already used). */
export class GoogleGrantError extends Error {}

function clientCredentials(): { id: string; secret: string } | null {
  const id = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const secret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  return id && secret ? { id, secret } : null;
}

export function isGoogleOAuthConfigured(): boolean {
  return clientCredentials() !== null;
}

async function tokenRequest(params: Record<string, string>): Promise<GoogleTokens> {
  const creds = clientCredentials();
  if (!creds) throw new Error('Google OAuth client is not configured');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: creds.id, client_secret: creds.secret, ...params }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || typeof data.access_token !== 'string') {
    // Only Google's error code is surfaced: the body can echo request values.
    const code = typeof data.error === 'string' ? data.error : `http_${res.status}`;
    if (code === 'invalid_grant') throw new GoogleGrantError(code);
    throw new Error(`Google token request failed: ${code}`);
  }
  const expiresIn = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
    accessExpiresAt: Date.now() + expiresIn * 1000,
  };
}

/** Android server auth codes are exchanged with an empty redirect URI. */
export function exchangeServerAuthCode(code: string): Promise<GoogleTokens> {
  return tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: '' });
}

export function refreshGoogleAccessToken(refreshToken: string): Promise<GoogleTokens> {
  return tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
}
