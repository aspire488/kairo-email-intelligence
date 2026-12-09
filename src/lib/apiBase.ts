import { currentPlatform } from './platform.ts';

/**
 * API origin for builds that do not serve the frontend and API from the same
 * origin. The Capacitor Android build loads its assets from the local WebView,
 * so relative "/api" requests would go nowhere: native builds MUST set
 * VITE_API_BASE_URL at build time.
 */
const RAW_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').trim();

export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '');

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (API_BASE_URL) return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  // Native mobile shells and the Tauri desktop app do not serve the API from
  // their own origin, so a relative path cannot work there.
  if (currentPlatform.platform !== 'web') {
    throw new Error(
      'KAIRO is not configured to reach a server from this installed build. Set VITE_API_BASE_URL before building.'
    );
  }
  return path;
}
