import {
  AuditLogEntry,
  EmailClassification,
  UserPreferences,
  ChatConversation,
  ThemeMode,
} from '../types/index.ts';

const PREFS_KEY = 'kairo_user_preferences_v1';
const AUDIT_LOG_KEY = 'kairo_audit_log_v1';
const CLASSIFICATION_CACHE_KEY = 'kairo_classifications_cache_v1';
const ONBOARDING_COMPLETED_KEY = 'kairo_onboarding_completed_v1';
const CHAT_CONVERSATIONS_KEY = 'kairo_chat_conversations_v1';
const THEME_KEY = 'kairo_theme_mode_v1'; // device-wide, not account data
const NS_MIGRATED_KEY = 'kairo_ns_migrated_v1';

/**
 * Account isolation: every per-user record lives under `<base>:<firebase uid>`.
 * With no active user nothing is read or written, so one account's mail,
 * chat history or classifications can never surface in another account.
 */
let activeUid: string | null = null;

export function setStorageUser(uid: string | null): void {
  activeUid = uid;
}

export function getStorageUser(): string | null {
  return activeUid;
}

export function userKey(base: string, uid: string | null = activeUid): string | null {
  return uid ? `${base}:${uid}` : null;
}

function readUser(base: string): string | null {
  const key = userKey(base);
  return key ? localStorage.getItem(key) : null;
}

function writeUser(base: string, value: string): void {
  const key = userKey(base);
  if (key) localStorage.setItem(key, value);
}

export const OFFLINE_EMAILS_KEY = 'kairo_offline_emails_cache';
export const SYNC_STATE_KEY = 'kairo_sync_state';

/** Per-user records wiped on sign-out / account switch. Preferences, audit log and onboarding stay. */
const CLEARED_ON_LOGOUT = [CLASSIFICATION_CACHE_KEY, CHAT_CONVERSATIONS_KEY, OFFLINE_EMAILS_KEY, SYNC_STATE_KEY];

export function clearUserData(uid: string | null): void {
  if (!uid) return;
  try {
    CLEARED_ON_LOGOUT.forEach((base) => localStorage.removeItem(`${base}:${uid}`));
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

/** One-time removal of the pre-namespacing global keys, which cannot be attributed to an account. */
export function purgeLegacyGlobalKeys(): void {
  try {
    if (localStorage.getItem(NS_MIGRATED_KEY)) return;
    [PREFS_KEY, AUDIT_LOG_KEY, CLASSIFICATION_CACHE_KEY, ONBOARDING_COMPLETED_KEY, CHAT_CONVERSATIONS_KEY, OFFLINE_EMAILS_KEY, SYNC_STATE_KEY].forEach(
      (k) => localStorage.removeItem(k)
    );
    localStorage.setItem(NS_MIGRATED_KEY, '1');
  } catch {
    // Ignore: retried on next start.
  }
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  dryRunMode: true, // Always start in dry-run mode as mandated by Section 8!
  autoArchiveNoise: false,
  autoLabelCritical: true,
  autoLabelOSS: true,
  requireApprovalForArchiving: true,
  alwaysPrioritizeSenders: [],
  neverArchiveSenders: [],
  senderCategoryOverrides: {},
};

const freshDefaults = (): UserPreferences => ({
  ...DEFAULT_PREFERENCES,
  alwaysPrioritizeSenders: [],
  neverArchiveSenders: [],
  senderCategoryOverrides: {},
});

export function loadUserPreferences(): UserPreferences {
  try {
    const raw = readUser(PREFS_KEY);
    if (!raw) return freshDefaults();
    return { ...freshDefaults(), ...JSON.parse(raw) };
  } catch {
    return freshDefaults();
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  try {
    writeUser(PREFS_KEY, JSON.stringify(prefs));
  } catch (err) {
    console.error('Failed to save preferences:', err);
  }
}

export function loadAuditLog(): AuditLogEntry[] {
  try {
    const raw = readUser(AUDIT_LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function recordAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): AuditLogEntry {
  const fullEntry: AuditLogEntry = {
    ...entry,
    id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: new Date().toISOString(),
  };

  try {
    const current = loadAuditLog();
    const updated = [fullEntry, ...current].slice(0, 500); // keep last 500
    writeUser(AUDIT_LOG_KEY, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to record audit log:', err);
  }

  return fullEntry;
}

export function loadClassificationCache(): Record<string, EmailClassification> {
  try {
    const raw = readUser(CLASSIFICATION_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveClassificationCache(cache: Record<string, EmailClassification>): void {
  try {
    writeUser(CLASSIFICATION_CACHE_KEY, JSON.stringify(cache));
  } catch (err) {
    console.error('Failed to save classification cache:', err);
  }
}

export function isOnboardingCompleted(): boolean {
  return readUser(ONBOARDING_COMPLETED_KEY) === 'true';
}

export function setOnboardingCompleted(completed: boolean): void {
  writeUser(ONBOARDING_COMPLETED_KEY, completed ? 'true' : 'false');
}

export function loadChatConversations(): ChatConversation[] {
  try {
    const raw = readUser(CHAT_CONVERSATIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveChatConversations(conversations: ChatConversation[]): void {
  try {
    writeUser(CHAT_CONVERSATIONS_KEY, JSON.stringify(conversations));
  } catch (err) {
    console.error('Failed to save chat conversations:', err);
  }
}

export function loadTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch (err) {
    console.error('Failed to save theme:', err);
  }
}

export function clearAuditLog(): void {
  const key = userKey(AUDIT_LOG_KEY);
  if (key) localStorage.removeItem(key);
}
