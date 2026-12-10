import express, { NextFunction, Request, Response } from 'express';
import {
  AiNotConfiguredError,
  AiUpstreamError,
  classifyEmailsWithGemini,
  generateDailyBriefing,
  draftReplyWithGemini,
  parseNaturalLanguageSearch,
  processKairoChat,
  isGeminiConfigured,
  runWithGeminiKey,
  validateGeminiKey,
} from './geminiService.ts';
import { verifyFirebaseIdToken, VerifiedFirebaseToken, isFirebaseAuthConfigured } from './firebaseTokenVerifier.ts';
import { durableSessionStore } from './durableSessionStore.ts';
import { createRateLimiter, clientIp, noStore } from './httpSecurity.ts';
import { exchangeServerAuthCode, refreshGoogleAccessToken, isGoogleOAuthConfigured, GoogleGrantError } from './googleOAuth.ts';

export const apiRouter = express.Router();
export const apiApp = express();

apiApp.disable('x-powered-by');

// Session TTL: 59 minutes (matching Google OAuth access token lifetime)
const SESSION_TTL_MS = 59 * 60 * 1000;
// With a refresh token the session outlives the hour-long access token; each renewal slides it.
const REFRESH_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RENEW_MARGIN_MS = 5 * 60 * 1000;

// Request bodies carry at most a few dozen email excerpts. 10mb invited abuse.
const BODY_LIMIT = '512kb';
const MAX_EMAILS_PER_REQUEST = 40;
const MAX_MESSAGES_PER_CHAT = 40;
const MAX_STRING_FIELD = 20_000;
const MAX_DEVICES_PER_USER = 20;
const GMAIL_SCOPE_PREFIX = 'https://www.googleapis.com/auth/gmail.';

type AuthedRequest = Request & { kairoAuth?: VerifiedFirebaseToken };

class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

apiApp.use(express.json({ limit: BODY_LIMIT }));
apiApp.use('/api', noStore, apiRouter);

function sendError(res: Response, err: unknown, fallbackCode = 'request_failed'): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  if (err instanceof AiNotConfiguredError) {
    res.status(503).json({ error: 'ai_not_configured', message: err.message });
    return;
  }
  if (err instanceof AiUpstreamError) {
    res.status(502).json({ error: 'ai_upstream_error', message: err.message });
    return;
  }
  // Only authentication failures default to 401; anything else is a server fault
  // and must not be reported as "unauthenticated" to the client.
  const status = fallbackCode === 'unauthenticated' ? 401 : 500;
  res.status(status).json({ error: fallbackCode, message: 'Request could not be completed.' });
}

function requireString(value: unknown, field: string, maxLength = MAX_STRING_FIELD): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ApiError(400, 'invalid_request', `${field} is required`);
  }
  if (value.length > maxLength) {
    throw new ApiError(413, 'payload_too_large', `${field} exceeds the maximum allowed length`);
  }
  return value;
}

function optionalString(value: unknown, field: string, maxLength = MAX_STRING_FIELD): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') {
    throw new ApiError(400, 'invalid_request', `${field} must be a string`);
  }
  if (value.length > maxLength) {
    throw new ApiError(413, 'payload_too_large', `${field} exceeds the maximum allowed length`);
  }
  return value;
}

function requireArray(value: unknown, field: string, maxLength: number): unknown[] {
  if (!Array.isArray(value)) {
    throw new ApiError(400, 'invalid_request', `${field} array is required`);
  }
  if (value.length === 0) {
    throw new ApiError(400, 'invalid_request', `${field} array must not be empty`);
  }
  if (value.length > maxLength) {
    throw new ApiError(413, 'payload_too_large', `${field} exceeds the maximum of ${maxLength} items`);
  }
  return value;
}

/** Reject prototype-pollution style keys before merging client objects server-side. */
function isSafeRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return !Object.keys(value as Record<string, unknown>).some((key) =>
    ['__proto__', 'constructor', 'prototype'].includes(key)
  );
}

/** Per-item shape check for email excerpts sent to AI routes (contents stay untrusted). */
function requireEmailExcerpts(value: unknown, field: string, maxItems: number): Record<string, unknown>[] {
  const items = requireArray(value, field, maxItems);
  for (const item of items) {
    if (!isSafeRecord(item)) throw new ApiError(400, 'invalid_request', `Each ${field} item must be an object`);
    if (typeof item.id !== 'string' || item.id.length === 0 || item.id.length > 256) {
      throw new ApiError(400, 'invalid_request', `Each ${field} item needs a string id`);
    }
    for (const [key, v] of Object.entries(item)) {
      if (typeof v === 'string' && v.length > MAX_STRING_FIELD) {
        throw new ApiError(413, 'payload_too_large', `${field}.${key} exceeds the maximum allowed length`);
      }
    }
  }
  return items as Record<string, unknown>[];
}

/**
 * Confirms with Google that a Gmail access token is live, carries a Gmail scope and
 * was issued to the same account as the verified Firebase identity. Without this a
 * caller could park an arbitrary token under their uid.
 */
async function verifyGmailAccessTokenOwner(accessToken: string, expectedEmail: string | undefined): Promise<void> {
  if (!expectedEmail) throw new ApiError(403, 'token_mismatch', 'Firebase identity has no verified email.');
  let info: { email?: string; scope?: string; expires_in?: string | number };
  try {
    const res = await fetch('https://oauth2.googleapis.com/tokeninfo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: accessToken }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new ApiError(401, 'invalid_gmail_token', 'Gmail access token is invalid or expired.');
    info = await res.json();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(502, 'google_unreachable', 'Could not verify the Gmail access token.');
  }
  if (!info.email || info.email.toLowerCase() !== expectedEmail.toLowerCase()) {
    throw new ApiError(403, 'token_mismatch', 'Gmail token belongs to a different account.');
  }
  if (!String(info.scope || '').split(' ').some((s) => s.startsWith(GMAIL_SCOPE_PREFIX))) {
    throw new ApiError(403, 'insufficient_scope', 'Gmail token does not grant Gmail access.');
  }
}

function readDeviceId(req: Request): string | undefined {
  const raw =
    (typeof req.query.deviceId === 'string' && req.query.deviceId) ||
    (typeof req.headers['x-device-id'] === 'string' ? (req.headers['x-device-id'] as string) : undefined) ||
    (typeof req.body?.deviceId === 'string' ? (req.body.deviceId as string) : undefined);

  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(trimmed)) {
    throw new ApiError(400, 'invalid_request', 'deviceId is malformed');
  }
  return trimmed;
}

// Helper to authenticate caller via Firebase ID Token
async function authenticateRequest(req: Request): Promise<VerifiedFirebaseToken> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'unauthenticated', 'Missing or malformed Authorization header.');
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    throw new ApiError(401, 'unauthenticated', 'Empty Bearer token provided.');
  }
  if (!isFirebaseAuthConfigured()) {
    throw new ApiError(503, 'auth_not_configured', 'Server authentication is not configured.');
  }

  try {
    return await verifyFirebaseIdToken(idToken);
  } catch {
    // Never echo token parsing details back to the caller.
    throw new ApiError(401, 'unauthenticated', 'Authentication failed.');
  }
}

/** Attaches a verified identity to the request or rejects with 401. */
async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    (req as AuthedRequest).kairoAuth = await authenticateRequest(req);
    next();
  } catch (err) {
    sendError(res, err, 'unauthenticated');
  }
}

function authedUid(req: Request): string {
  return (req as AuthedRequest).kairoAuth?.uid || clientIp(req);
}

const aiLimiter = createRateLimiter({ name: 'ai', windowMs: 60_000, max: 30, key: authedUid });
const authLimiter = createRateLimiter({ name: 'auth', windowMs: 60_000, max: 60 });
const syncLimiter = createRateLimiter({ name: 'sync', windowMs: 60_000, max: 120, key: authedUid });
const healthLimiter = createRateLimiter({ name: 'health', windowMs: 60_000, max: 300 });

// Health check (public, no secrets)
apiRouter.get('/health', healthLimiter, (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    product: 'KAIRO Email Intelligence',
    version: process.env.npm_package_version || '1.0.0',
    aiConfigured: isGeminiConfigured(),
    authConfigured: isFirebaseAuthConfigured(),
    timestamp: new Date().toISOString(),
  });
});

// Save or update active session (requires verified Firebase ID token)
apiRouter.post('/auth/session', authLimiter, async (req: Request, res: Response) => {
  try {
    const verified = await authenticateRequest(req);
    let accessToken = requireString(req.body?.accessToken, 'accessToken', 4096);
    const serverAuthCode = optionalString(req.body?.serverAuthCode, 'serverAuthCode', 2048);
    const deviceId = readDeviceId(req) || 'primary-device';
    const deviceName = optionalString(req.body?.deviceName, 'deviceName', 128) || 'Primary Device';
    const platform = optionalString(req.body?.platform, 'platform', 32) || 'web';

    if (!['windows', 'macos', 'linux', 'android', 'ios', 'web'].includes(platform)) {
      throw new ApiError(400, 'invalid_request', 'Unsupported platform value');
    }

    const existing = await durableSessionStore.listUserDevices(verified.uid);
    if (existing.length >= MAX_DEVICES_PER_USER && !existing.some((d) => d.deviceId === deviceId)) {
      throw new ApiError(409, 'device_limit', `At most ${MAX_DEVICES_PER_USER} devices can be signed in. Revoke one first.`);
    }

    // Native sign-in sends a one-time code; trading it for a refresh token keeps the device signed in.
    let refreshToken: string | undefined;
    let accessExpiresAt = Date.now() + SESSION_TTL_MS;
    if (serverAuthCode && isGoogleOAuthConfigured()) {
      try {
        const tokens = await exchangeServerAuthCode(serverAuthCode);
        accessToken = tokens.accessToken;
        refreshToken = tokens.refreshToken;
        accessExpiresAt = tokens.accessExpiresAt;
      } catch (e) {
        // Sign-in still works for this hour with the client's own token.
        console.warn('Server auth code exchange failed:', e instanceof Error ? e.message : 'unknown');
      }
    }

    await verifyGmailAccessTokenOwner(accessToken, verified.email);

    await durableSessionStore.registerDeviceSession(verified.uid, {
      deviceId,
      deviceName,
      platform: platform as any,
      email: verified.email || '',
      accessToken,
      refreshToken,
      accessExpiresAt,
      expiresAt: Date.now() + (refreshToken ? REFRESH_SESSION_TTL_MS : SESSION_TTL_MS),
    });

    res.json({ status: 'ok', uid: verified.uid, deviceId });
  } catch (err) {
    sendError(res, err, 'unauthenticated');
  }
});

// Retrieve active session for this specific device
apiRouter.get('/auth/session', authLimiter, requireAuth, async (req: Request, res: Response) => {
  try {
    const verified = (req as AuthedRequest).kairoAuth!;
    const deviceId = readDeviceId(req);
    if (!deviceId) {
      throw new ApiError(400, 'invalid_request', 'deviceId is required to retrieve a session');
    }

    const session = await durableSessionStore.getDeviceSession(verified.uid, deviceId);
    if (!session) {
      res.status(404).json({ authenticated: false, error: 'no_session', message: 'No active session found for this device' });
      return;
    }

    if (Date.now() > session.expiresAt) {
      await durableSessionStore.revokeDeviceSession(verified.uid, session.deviceId);
      res.status(401).json({ authenticated: false, error: 'session_expired', message: 'Session expired. Re-authentication required' });
      return;
    }

    if (session.refreshToken && (session.accessExpiresAt ?? 0) - Date.now() < RENEW_MARGIN_MS) {
      try {
        const tokens = await refreshGoogleAccessToken(session.refreshToken);
        const expiresAt = Date.now() + REFRESH_SESSION_TTL_MS;
        await durableSessionStore.updateAccessToken(verified.uid, session.deviceId, tokens.accessToken, tokens.accessExpiresAt, expiresAt);
        session.accessToken = tokens.accessToken;
        session.expiresAt = expiresAt;
      } catch (e) {
        if (e instanceof GoogleGrantError) {
          // The user revoked KAIRO's access in their Google account: this device must sign in again.
          await durableSessionStore.revokeDeviceSession(verified.uid, session.deviceId);
          res.status(401).json({ authenticated: false, error: 'session_expired', message: 'Gmail access was revoked. Sign in again.' });
          return;
        }
        throw new ApiError(503, 'refresh_unavailable', 'Could not renew Gmail access. Try again shortly.');
      }
    }

    res.json({
      authenticated: true,
      uid: verified.uid,
      email: session.email,
      deviceId: session.deviceId,
      platform: session.platform,
      accessToken: session.accessToken,
      expiresInSeconds: Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000)),
    });
  } catch (err) {
    sendError(res, err, 'unauthenticated');
  }
});

// Clear active session upon logout (specific device, or all with ?all=true)
apiRouter.delete('/auth/session', authLimiter, async (req: Request, res: Response) => {
  try {
    const verified = await authenticateRequest(req);
    const deviceId = readDeviceId(req);
    const revokeAll = req.query.all === 'true';

    if (revokeAll) {
      await durableSessionStore.revokeAllUserSessions(verified.uid);
    } else if (deviceId) {
      await durableSessionStore.revokeDeviceSession(verified.uid, deviceId);
    } else {
      throw new ApiError(400, 'invalid_request', 'deviceId is required (or pass all=true)');
    }

    res.json({ status: 'ok' });
  } catch (err) {
    sendError(res, err, 'unauthenticated');
  }
});

// Delete everything the server holds for this account (sessions + sync state).
apiRouter.delete('/account/data', authLimiter, requireAuth, async (req: Request, res: Response) => {
  try {
    await durableSessionStore.deleteUserData((req as AuthedRequest).kairoAuth!.uid);
    res.json({ status: 'ok' });
  } catch (err) {
    sendError(res, err, 'request_failed');
  }
});

// List active user devices
apiRouter.get('/devices', requireAuth, async (req: Request, res: Response) => {
  try {
    const verified = (req as AuthedRequest).kairoAuth!;
    res.json({ devices: await durableSessionStore.listUserDevices(verified.uid) });
  } catch (err) {
    sendError(res, err, 'unauthenticated');
  }
});

// Revoke a specific device session
apiRouter.delete('/devices/:deviceId', requireAuth, async (req: Request, res: Response) => {
  try {
    const verified = (req as AuthedRequest).kairoAuth!;
    const deviceId = req.params.deviceId;
    if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(deviceId)) {
      throw new ApiError(400, 'invalid_request', 'deviceId is malformed');
    }
    const success = await durableSessionStore.revokeDeviceSession(verified.uid, deviceId);
    res.json({ status: success ? 'ok' : 'not_found' });
  } catch (err) {
    sendError(res, err, 'unauthenticated');
  }
});

// Cross-device sync: push state updates
apiRouter.post('/sync/push', syncLimiter, requireAuth, async (req: Request, res: Response) => {
  try {
    const verified = (req as AuthedRequest).kairoAuth!;
    const { classifications, preferences, chatConversations, auditLogs } = req.body || {};

    if (classifications !== undefined && !isSafeRecord(classifications)) {
      throw new ApiError(400, 'invalid_request', 'classifications must be a plain object');
    }
    if (preferences !== undefined && !isSafeRecord(preferences)) {
      throw new ApiError(400, 'invalid_request', 'preferences must be a plain object');
    }
    if (classifications && Object.keys(classifications).length > 2000) {
      throw new ApiError(413, 'payload_too_large', 'Too many classification entries');
    }
    if (chatConversations !== undefined) {
      if (!Array.isArray(chatConversations) || chatConversations.length > 50) {
        throw new ApiError(413, 'payload_too_large', 'chatConversations must be an array of at most 50 items');
      }
    }
    if (auditLogs !== undefined) {
      if (!Array.isArray(auditLogs) || auditLogs.length > 200) {
        throw new ApiError(413, 'payload_too_large', 'auditLogs must be an array of at most 200 items');
      }
    }

    const doc = await durableSessionStore.applyIncrementalPush(verified.uid, {
      classifications,
      preferences,
      chatConversations,
      auditLogs,
    });
    res.json({ status: 'ok', lastUpdated: doc.lastUpdated });
  } catch (err) {
    sendError(res, err, 'unauthenticated');
  }
});

// Cross-device sync: pull state updates
apiRouter.get('/sync/pull', syncLimiter, requireAuth, async (req: Request, res: Response) => {
  try {
    const verified = (req as AuthedRequest).kairoAuth!;
    const cursor = parseInt(req.query.cursor as string, 10) || 0;
    const doc = await durableSessionStore.getOrCreateSyncDoc(verified.uid);

    if (doc.lastUpdated > cursor) {
      res.json({ hasUpdates: true, lastUpdated: doc.lastUpdated, syncDoc: doc });
    } else {
      res.json({ hasUpdates: false, lastUpdated: doc.lastUpdated });
    }
  } catch (err) {
    sendError(res, err, 'unauthenticated');
  }
});

// ---- AI routes: authentication and rate limiting are mandatory ----

const GEMINI_SECRET = 'gemini_api_key';

/** Runs the AI handler with the caller's own Gemini key when they saved one. */
async function userAiKey(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const uid = (req as AuthedRequest).kairoAuth!.uid;
    const userKey = (await durableSessionStore.getUserSecret(uid, GEMINI_SECRET)) ?? undefined;
    void runWithGeminiKey(userKey, async () => next());
  } catch (err) {
    sendError(res, err, 'request_failed');
  }
}

// AI setup status. Never returns the key itself.
apiRouter.get('/ai/key', requireAuth, async (req: Request, res: Response) => {
  try {
    const uid = (req as AuthedRequest).kairoAuth!.uid;
    const userKey = Boolean(await durableSessionStore.getUserSecret(uid, GEMINI_SECRET));
    res.json({ userKey, serverKey: isGeminiConfigured(), available: userKey || isGeminiConfigured() });
  } catch (err) {
    sendError(res, err, 'request_failed');
  }
});

// Save the caller's own Gemini key after confirming with Google that it works.
apiRouter.put('/ai/key', authLimiter, requireAuth, async (req: Request, res: Response) => {
  try {
    const raw = requireString(req.body?.apiKey, 'apiKey', 400);
    // Accept a pasted `GEMINI_API_KEY=...` line or quoted key: keep only the Google key itself.
    const apiKey = raw.match(/AIza[0-9A-Za-z_-]{35}/)?.[0] ?? raw.trim();
    if (!(await validateGeminiKey(apiKey))) {
      throw new ApiError(400, 'invalid_ai_key', 'Google did not accept this key. Check that you copied the whole key from Google AI Studio.');
    }
    await durableSessionStore.setUserSecret((req as AuthedRequest).kairoAuth!.uid, GEMINI_SECRET, apiKey);
    res.json({ status: 'ok', userKey: true, available: true });
  } catch (err) {
    sendError(res, err, 'request_failed');
  }
});

apiRouter.delete('/ai/key', authLimiter, requireAuth, async (req: Request, res: Response) => {
  try {
    await durableSessionStore.deleteUserSecret((req as AuthedRequest).kairoAuth!.uid, GEMINI_SECRET);
    res.json({ status: 'ok', userKey: false, available: isGeminiConfigured() });
  } catch (err) {
    sendError(res, err, 'request_failed');
  }
});

// Classify batch of emails
apiRouter.post('/ai/classify', requireAuth, aiLimiter, userAiKey, async (req: Request, res: Response) => {
  try {
    const emails = requireEmailExcerpts(req.body?.emails, 'emails', MAX_EMAILS_PER_REQUEST);
    const results = await classifyEmailsWithGemini(emails as any);
    res.json({ results });
  } catch (err) {
    if (err instanceof ApiError || err instanceof AiNotConfiguredError || err instanceof AiUpstreamError) {
      sendError(res, err);
      return;
    }
    console.error('[ai/classify] unexpected failure');
    res.status(500).json({ error: 'internal_error', message: 'Classification failed.' });
  }
});

// Generate executive daily briefing
apiRouter.post('/ai/briefing', requireAuth, aiLimiter, userAiKey, async (req: Request, res: Response) => {
  try {
    const verified = (req as AuthedRequest).kairoAuth!;
    const processedEmails = requireEmailExcerpts(req.body?.processedEmails, 'processedEmails', 60);
    // The briefing is generated for the authenticated identity, never for a
    // client-supplied address.
    const briefing = await generateDailyBriefing({
      userEmail: verified.email || undefined,
      processedEmails: processedEmails as any,
    });
    res.json({ briefing });
  } catch (err) {
    if (err instanceof ApiError || err instanceof AiNotConfiguredError || err instanceof AiUpstreamError) {
      sendError(res, err);
      return;
    }
    console.error('[ai/briefing] unexpected failure');
    res.status(500).json({ error: 'internal_error', message: 'Briefing generation failed.' });
  }
});

// Draft a reply
apiRouter.post('/ai/draft-reply', requireAuth, aiLimiter, userAiKey, async (req: Request, res: Response) => {
  try {
    const emailSubject = requireString(req.body?.emailSubject, 'emailSubject', 1_000);
    const latestMessage = requireString(req.body?.latestMessage, 'latestMessage', 20_000);
    const draftData = await draftReplyWithGemini({
      emailSubject,
      sender: optionalString(req.body?.sender, 'sender', 320) || 'Unknown',
      threadSummary: optionalString(req.body?.threadSummary, 'threadSummary', 8_000) || '',
      latestMessage,
      userInstruction: optionalString(req.body?.userInstruction, 'userInstruction', 4_000),
      tone: optionalString(req.body?.tone, 'tone', 20) as any,
    });
    res.json(draftData);
  } catch (err) {
    if (err instanceof ApiError || err instanceof AiNotConfiguredError || err instanceof AiUpstreamError) {
      sendError(res, err);
      return;
    }
    console.error('[ai/draft-reply] unexpected failure');
    res.status(500).json({ error: 'internal_error', message: 'Draft generation failed.' });
  }
});

// Parse natural language search
apiRouter.post('/ai/smart-search', requireAuth, aiLimiter, userAiKey, async (req: Request, res: Response) => {
  try {
    const query = requireString(req.body?.query, 'query', 1_000);
    const searchParams = await parseNaturalLanguageSearch(query);
    res.json(searchParams);
  } catch (err) {
    if (err instanceof ApiError || err instanceof AiNotConfiguredError || err instanceof AiUpstreamError) {
      sendError(res, err);
      return;
    }
    console.error('[ai/smart-search] unexpected failure');
    res.status(500).json({ error: 'internal_error', message: 'Search parsing failed.' });
  }
});

// Chat with KAIRO
apiRouter.post('/ai/chat', requireAuth, aiLimiter, userAiKey, async (req: Request, res: Response) => {
  try {
    const verified = (req as AuthedRequest).kairoAuth!;
    const messages = requireArray(req.body?.messages, 'messages', MAX_MESSAGES_PER_CHAT);
    const emails = Array.isArray(req.body?.emails) && req.body.emails.length > 0
      ? (requireEmailExcerpts(req.body.emails, 'emails', MAX_EMAILS_PER_REQUEST) as any[])
      : [];
    if (req.body?.preferences !== undefined && !isSafeRecord(req.body.preferences)) {
      throw new ApiError(400, 'invalid_request', 'preferences must be a plain object');
    }

    const result = await processKairoChat({
      messages: messages as any,
      emails,
      userEmail: verified.email || undefined,
      preferences: req.body?.preferences,
    });
    res.json(result);
  } catch (err) {
    if (err instanceof ApiError || err instanceof AiNotConfiguredError || err instanceof AiUpstreamError) {
      sendError(res, err);
      return;
    }
    console.error('[ai/chat] unexpected failure');
    res.status(500).json({ error: 'internal_error', message: 'Chat request failed.' });
  }
});

// Unknown API routes must not fall through to the SPA shell.
apiRouter.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'not_found', message: 'Unknown API endpoint.' });
});

// Central error handler (body-parser limit errors, unexpected throws).
apiApp.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err?.type === 'entity.too.large') {
    res.status(413).json({ error: 'payload_too_large', message: 'Request body is too large.' });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'invalid_json', message: 'Request body is not valid JSON.' });
    return;
  }
  console.error('[api] unhandled error');
  res.status(500).json({ error: 'internal_error', message: 'Unexpected server error.' });
});
