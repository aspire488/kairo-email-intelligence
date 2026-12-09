import { createServerApp } from './createServerApp.ts';
import { durableSessionStore } from './durableSessionStore.ts';

// Vercel injects env vars, so no dotenv. Static files and the SPA fallback are handled by vercel.json.
// Retention runs once per cold start (no timers in serverless).
durableSessionStore.cleanup().catch((err) => console.error('[kairo] cleanup failed', err?.message));

export default createServerApp();
