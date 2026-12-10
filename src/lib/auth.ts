import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  type Auth,
  type User,
} from 'firebase/auth';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { currentPlatform } from './platform.ts';
import { resolveApiUrl } from './apiBase.ts';

// Firebase browser configuration is injected at build time instead of committed
// as a live project config. These values are public client identifiers, not
// server secrets; restrict the API key to Firebase APIs and approved origins.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

const requiredFirebaseConfig: Array<keyof typeof firebaseConfig> = [
  'apiKey',
  'authDomain',
  'projectId',
  'appId',
];

/**
 * Template values from .env.example must never be mistaken for real
 * configuration: a half-configured build must stay disabled and say so.
 */
const PLACEHOLDER_PATTERN = /^(replace-with|your-|your_|changeme|todo|example)/i;

const isUsableConfigValue = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && !PLACEHOLDER_PATTERN.test(value.trim());

const missingFirebaseConfig = requiredFirebaseConfig.filter(
  (key) => !isUsableConfigValue(firebaseConfig[key])
);

/**
 * When Firebase is not configured the application still runs, but only in the
 * clearly-labelled sandbox. Sign-in is disabled rather than faked.
 */
export const isAuthConfigured = missingFirebaseConfig.length === 0;

// gmail.modify is the single scope KAIRO needs: it covers reading, archiving
// (label changes), creating labels, drafts and messages.send. It is a restricted
// scope, so do not widen it; gmail.labels would be redundant.
export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.modify'];

const provider = new GoogleAuthProvider();
GMAIL_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

let firebaseApp: FirebaseApp | null = null;
let authInstance: Auth | null = null;

function requireAuthInstance(): Auth {
  if (!isAuthConfigured) {
    throw new Error(
      `Sign-in is unavailable: missing Firebase configuration (${missingFirebaseConfig.join(
        ', '
      )}). Set the VITE_FIREBASE_* variables at build time.`
    );
  }
  if (!authInstance) {
    firebaseApp = initializeApp(firebaseConfig);
    authInstance = getAuth(firebaseApp);
  }
  return authInstance;
}

// Memory-only access token caching (never persisted to localStorage).
let isSigningIn = false;
let cachedAccessToken: string | null = null;

const DEVICE_ID_KEY = 'kairo_device_id_v1';

/**
 * Stable per-installation identifier. It is not a credential: it only scopes a
 * server session record to the device that created it.
 */
export function getDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return 'primary-device';
  }
}

export function getDeviceName(): string {
  return `${currentPlatform.os} ${currentPlatform.platform}`.slice(0, 64);
}

/** Firebase ID token for authenticating server API calls. */
export const getIdToken = async (): Promise<string | null> => {
  const currentUser = authInstance?.currentUser;
  if (!currentUser) return null;
  try {
    return await currentUser.getIdToken();
  } catch {
    return null;
  }
};

/** The server's current Gmail token for this device (renewed server-side when it can); null when there is none. Throws when unreachable. */
async function fetchServerSessionToken(user: User): Promise<string | null> {
  const idToken = await user.getIdToken();
  const res = await fetch(
    `${resolveApiUrl('/api/auth/session')}?deviceId=${encodeURIComponent(getDeviceId())}`,
    { headers: { Authorization: `Bearer ${idToken}`, 'x-device-id': getDeviceId() } }
  );
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.authenticated || typeof data?.accessToken !== 'string' || !data.accessToken) return null;
  cachedAccessToken = data.accessToken;
  return data.accessToken;
}

/** Fresh Gmail token after the current one expired, or null when the user must sign in again. */
export async function renewAccessToken(): Promise<string | null> {
  const user = authInstance?.currentUser;
  if (!user) return null;
  try {
    return await fetchServerSessionToken(user);
  } catch {
    return null;
  }
}

async function registerServerSession(accessToken: string, serverAuthCode?: string): Promise<void> {
  const idToken = await getIdToken();
  if (!idToken) return;
  try {
    await fetch(resolveApiUrl('/api/auth/session'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        'x-device-id': getDeviceId(),
      },
      body: JSON.stringify({
        accessToken,
        serverAuthCode,
        deviceId: getDeviceId(),
        deviceName: getDeviceName(),
        platform: currentPlatform.platform,
      }),
    });
  } catch (e) {
    console.warn('Server session registration skipped:', e instanceof Error ? e.message : 'unreachable');
  }
}

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null, reason: 'network' | 'no-session') => void
) => {
  if (!isAuthConfigured) {
    cachedAccessToken = null;
    if (onAuthFailure) onAuthFailure(null, 'no-session');
    return () => {};
  }

  const auth = requireAuthInstance();

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
        return;
      }

      // Attempt recovery from the server-side session bridge using a verified ID token.
      let reason: 'network' | 'no-session' = 'no-session';
      try {
        const restored = await fetchServerSessionToken(user);
        if (restored) {
          if (onAuthSuccess) onAuthSuccess(user, restored);
          return;
        }
      } catch (e) {
        reason = 'network';
        console.warn('Session recovery check failed:', e instanceof Error ? e.message : 'unreachable');
      }

      if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure(user, reason);
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure(null, 'no-session');
    }
  });
};

/**
 * Maps a Firebase error code to an actionable, non-sensitive message. Raw SDK
 * messages are never shown: they can echo identifiers and tell the user nothing.
 */
export function describeAuthError(error: unknown): string {
  const code = typeof (error as { code?: unknown })?.code === 'string' ? (error as { code: string }).code : '';
  switch (code) {
    case 'auth/configuration-not-found':
    case 'auth/operation-not-allowed':
      return 'Sign-in is disabled in this Firebase project. Enable Authentication, then enable the Google provider in the Firebase console.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for sign-in. Add it under Authentication → Settings → Authorized domains.';
    case 'auth/popup-blocked':
      return 'The browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was cancelled before it finished. Try again when ready.';
    case 'auth/network-request-failed':
      return 'Could not reach Google. Check your connection and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'This address already signs in with a different provider. Use that method instead.';
    case 'auth/internal-error':
      return 'Google sign-in could not start. A blocked third-party script is the usual cause.';
    default:
      return 'Sign-in failed. Please try again.';
  }
}

export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  const auth = requireAuthInstance();
  try {
    isSigningIn = true;

    if (currentPlatform.isNativeMobile) {
      // Google refuses sign-in inside embedded WebViews, so Android signs in natively.
      // The classic Google Sign-In path (not Credential Manager) is the one that can
      // grant the Gmail scope and return an OAuth access token.
      const native = await FirebaseAuthentication.signInWithGoogle({
        scopes: GMAIL_SCOPES,
        useCredentialManager: false,
      });
      const idToken = native.credential?.idToken;
      const accessToken = native.credential?.accessToken;
      if (!idToken || !accessToken) throw new Error('Google did not grant Gmail access');
      // Set before Firebase signs in: its auth listener fires immediately and reads this.
      cachedAccessToken = accessToken;
      const result = await signInWithCredential(auth, GoogleAuthProvider.credential(idToken, accessToken));
      await registerServerSession(accessToken, native.credential?.serverAuthCode);
      return { user: result.user, accessToken };
    }

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to get access token from Google Auth');
    }

    cachedAccessToken = credential.accessToken;
    await registerServerSession(cachedAccessToken);

    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    // Log the error code only: never tokens or account identifiers.
    console.error('Sign in error:', error?.code || 'unknown');
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => cachedAccessToken;

export const logout = async () => {
  try {
    const idToken = await getIdToken();
    if (idToken) {
      await fetch(
        `${resolveApiUrl('/api/auth/session')}?deviceId=${encodeURIComponent(getDeviceId())}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}`, 'x-device-id': getDeviceId() },
        }
      );
    }
  } catch (e) {
    console.warn('Server session cleanup skipped:', e instanceof Error ? e.message : 'unreachable');
  }
  await requireAuthInstance().signOut();
  // Forget the native Google account too, so the next sign-in can pick a different one.
  if (currentPlatform.isNativeMobile) await FirebaseAuthentication.signOut().catch(() => {});
  cachedAccessToken = null;
};
