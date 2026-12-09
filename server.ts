import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { apiApp } from './src/server/apiRouter.ts';
import { securityHeaders, corsAllowlist } from './src/server/httpSecurity.ts';
import { durableSessionStore } from './src/server/durableSessionStore.ts';
import { isGeminiConfigured } from './src/server/geminiService.ts';
import { isFirebaseAuthConfigured } from './src/server/firebaseTokenVerifier.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '0.0.0.0';

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`[kairo] Invalid PORT value: ${process.env.PORT}`);
  process.exit(1);
}

const distPath = path.resolve(__dirname, 'dist');
const indexPath = path.join(distPath, 'index.html');
const isProduction = process.env.NODE_ENV === 'production';

if (!fs.existsSync(indexPath)) {
  const message = `Frontend build not found at ${indexPath}. Run "npm run build" first.`;
  if (isProduction) {
    console.error(`[kairo] ${message}`);
    process.exit(1);
  }
  console.warn(`[kairo] ${message} API routes will still be served.`);
}

if (!isGeminiConfigured()) {
  console.warn('[kairo] GEMINI_API_KEY is not set. AI routes will respond 503 until it is configured.');
}
if (!isFirebaseAuthConfigured()) {
  console.warn('[kairo] FIREBASE_PROJECT_ID is not set. Authenticated routes will respond 503 until it is configured.');
}

const app = express();
app.disable('x-powered-by');

// Trust the first proxy hop so req.secure / req.ip are meaningful behind a load balancer.
app.set('trust proxy', 1);

app.use(securityHeaders());

// API access log: method, route, status and duration only. Query strings, bodies,
// headers and identifiers are deliberately excluded so tokens cannot leak here.
app.use((req, res, next) => {
  // originalUrl keeps the full mount path and is not rewritten by sub-routers.
  const routePath = req.originalUrl.split('?')[0];
  if (!routePath.startsWith('/api/')) {
    next();
    return;
  }
  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    console.log(`[api] ${req.method} ${routePath} ${res.statusCode} ${durationMs.toFixed(0)}ms`);
  });
  next();
});

app.use('/api', corsAllowlist());

// API (routers mount themselves under /api and provide their own body parsing)
app.use(apiApp);

// Retention: purge expired device sessions and idle sync documents hourly.
durableSessionStore.cleanup();
setInterval(() => durableSessionStore.cleanup(), 60 * 60 * 1000).unref();

// Static assets: content-hashed filenames are safe to cache aggressively.
app.use(
  '/assets',
  express.static(path.join(distPath, 'assets'), {
    immutable: true,
    maxAge: '1y',
    fallthrough: true,
  })
);

app.use(
  express.static(distPath, {
    index: false,
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  })
);

// SPA fallback for client-side routes only.
app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'not_found', message: 'Unknown API endpoint.' });
    return;
  }
  if (!fs.existsSync(indexPath)) {
    res.status(503).json({ error: 'frontend_unavailable', message: 'Frontend build is missing.' });
    return;
  }
  res.sendFile(indexPath);
});

/**
 * A hostname like "localhost" resolves to ::1 first on this platform, so binding
 * it alone leaves http://127.0.0.1:PORT hanging instead of failing fast. When the
 * configured host is a loopback name, listen on both loopback addresses.
 */
const isLoopbackHost = /^(localhost|::1|127\.0\.0\.1)$/i.test(HOST);
const listenAddresses = isLoopbackHost ? ['127.0.0.1', '::1'] : [HOST];

const servers = listenAddresses.map((address) => {
  const instance = app.listen(PORT, address, () => {
    console.log(
      `[kairo] server listening on http://${address}:${PORT} (${isProduction ? 'production' : 'development'})`
    );
  });
  instance.on('error', (err: NodeJS.ErrnoException) => {
    // A machine without IPv6 cannot bind ::1; one working listener is enough.
    if (isLoopbackHost && err.code === 'EADDRNOTAVAIL') return;
    console.error('[kairo] server failed to listen', err.code || err.message);
    process.exit(1);
  });
  return instance;
});

function shutdown(signal: string) {
  console.log(`[kairo] received ${signal}, shutting down`);
  const forceExit = setTimeout(() => {
    console.error('[kairo] forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  let pending = servers.length;
  let failed = false;
  for (const instance of servers) {
    instance.close((err) => {
      if (pending === 1) durableSessionStore.close();
      if (err) failed = true;
      pending -= 1;
      if (pending > 0) return;
      clearTimeout(forceExit);
      if (failed) {
        console.error('[kairo] error during shutdown');
        process.exit(1);
      }
      process.exit(0);
    });
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[kairo] unhandled promise rejection', reason instanceof Error ? reason.message : 'unknown');
});
