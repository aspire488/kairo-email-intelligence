import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { apiApp } from './apiRouter.ts';
import { securityHeaders, corsAllowlist } from './httpSecurity.ts';

// No dotenv, process.exit or listen here: this module is shared by server.ts and the Vercel function.
const distPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
const indexPath = path.join(distPath, 'index.html');

export function createServerApp() {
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
  return app;
}
