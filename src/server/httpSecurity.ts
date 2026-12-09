import type { NextFunction, Request, Response } from 'express';

/**
 * Content Security Policy for the served web application.
 * Only applied in production builds; the Vite dev server injects inline
 * scripts for HMR and would be broken by a strict policy.
 */
const PRODUCTION_CSP = [
  "default-src 'self'",
  // Google sign-in loads apis.google.com/js/api.js from the calling page; blocking
  // it fails the popup flow with auth/internal-error before Google is ever reached.
  "script-src 'self' https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: https://*.googleusercontent.com",
  "connect-src 'self' https://accounts.google.com https://apis.google.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://gmail.googleapis.com",
  "frame-src 'self' https://accounts.google.com https://*.firebaseapp.com",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Headers every response carries in production; also applied to Vercel's static files (scripts/build-vercel.mjs). */
export const PRODUCTION_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Must allow popups: `same-origin` severs window.opener, and the Firebase
  // sign-in popup completes by posting its result back through it.
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Content-Security-Policy': PRODUCTION_CSP,
};

export function securityHeaders() {
  return (req: Request, res: Response, next: NextFunction): void => {
    for (const [name, value] of Object.entries(PRODUCTION_SECURITY_HEADERS)) {
      // The Vite dev server injects inline scripts for HMR, so the CSP is production-only.
      if (name !== 'Content-Security-Policy' || process.env.NODE_ENV === 'production') res.setHeader(name, value);
    }

    // HSTS is only meaningful (and only safe) over HTTPS.
    const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
    if (process.env.NODE_ENV === 'production' && (req.secure || forwardedProto === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    next();
  };
}

/** API responses carry user data and must never be cached by intermediaries. */
export function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

// req.ip honours the app's `trust proxy` setting; reading X-Forwarded-For directly
// would let any client pick its own rate-limit key.
export function clientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  /** Bucket namespace so independent limits do not share counters. */
  name: string;
  key?: (req: Request) => string;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Small fixed-window limiter. Deliberately in-process: it protects a single
 * instance against accidental or abusive bursts. Multi-instance deployments
 * should put a shared limiter in front of the service.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, Bucket>();
  let lastSweep = Date.now();

  const sweep = (now: number) => {
    if (now - lastSweep < options.windowMs) return;
    lastSweep = now;
    for (const [key, bucket] of buckets.entries()) {
      if (now >= bucket.resetAt) buckets.delete(key);
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    sweep(now);

    const key = `${options.name}:${options.key ? options.key(req) : clientIp(req)}`;
    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;

    const remaining = Math.max(0, options.max - bucket.count);
    res.setHeader('RateLimit-Limit', String(options.max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil((bucket.resetAt - now) / 1000)));

    if (bucket.count > options.max) {
      const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: 'rate_limited',
        message: 'Too many requests. Please retry later.',
      });
      return;
    }

    next();
  };
}

/**
 * Native shells (Tauri desktop, Capacitor mobile) call the API from their own origins.
 * Only those origins, plus any listed in KAIRO_ALLOWED_ORIGINS, are allowed. Auth is a
 * bearer header, never a cookie, so credentials are not enabled and CSRF does not apply.
 */
const NATIVE_ORIGINS = ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost', 'capacitor://localhost', 'https://localhost', 'http://localhost'];

export function corsAllowlist(extra = process.env.KAIRO_ALLOWED_ORIGINS || '') {
  const allowed = new Set([...NATIVE_ORIGINS, ...extra.split(',').map((o) => o.trim()).filter(Boolean)]);
  return (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.headers.origin;
    if (origin && allowed.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Device-Id');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      res.status(origin && allowed.has(origin) ? 204 : 403).end();
      return;
    }
    next();
  };
}