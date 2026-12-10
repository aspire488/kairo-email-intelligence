import { EmailMessage } from '../types/index.ts';
import { OFFLINE_EMAILS_KEY, SYNC_STATE_KEY, userKey } from './storage.ts';

export interface PendingSyncOperation {
  id: string;
  type: 'MARK_READ' | 'APPLY_LABEL' | 'CORRECT_CLASSIFICATION' | 'ARCHIVE_PREVIEW';
  payload: Record<string, any>;
  queuedAt: number;
}

export interface ClientSyncState {
  isOnline: boolean;
  lastSyncedTimestamp: number | null;
  pendingQueue: PendingSyncOperation[];
  syncCursor: string | null;
}

/** Offline copies older than this are discarded rather than shown as if current. */
export const OFFLINE_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function loadSyncState(): ClientSyncState {
  try {
    const key = userKey(SYNC_STATE_KEY);
    const raw = key ? localStorage.getItem(key) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...parsed,
        isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      };
    }
  } catch {
    // Ignore
  }
  return {
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    lastSyncedTimestamp: null,
    pendingQueue: [],
    syncCursor: null,
  };
}

export function saveSyncState(state: ClientSyncState): void {
  try {
    const key = userKey(SYNC_STATE_KEY);
    if (key) localStorage.setItem(key, JSON.stringify(state));
  } catch (e) {
    console.warn('Failed to save sync state:', e);
  }
}

export function cacheEmailsForOffline(emails: EmailMessage[]): void {
  try {
    const key = userKey(OFFLINE_EMAILS_KEY);
    if (!key) return;
    // A whole sync's worth (bodies truncated), so the next sync only downloads new mail.
    const sample: EmailMessage[] = emails.slice(0, 150).map((e) => ({
      id: e.id,
      threadId: e.threadId,
      labelIds: e.labelIds,
      internalDate: e.internalDate,
      from: e.from,
      fromName: e.fromName,
      fromAddress: e.fromAddress,
      to: e.to,
      subject: e.subject,
      snippet: e.snippet,
      date: e.date,
      bodyText: e.bodyText.slice(0, 2000),
      classification: e.classification,
      isUnread: e.isUnread,
      isStarred: e.isStarred,
      hasAttachments: e.hasAttachments,
      headers: e.headers,
    }));
    localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), emails: sample }));
  } catch {
    // Storage quota limits
  }
}

export interface OfflineEmailCache {
  emails: EmailMessage[];
  savedAt: number;
}

/** Cached copy for the active user, or null when absent, malformed or older than the retention cap. */
export function loadOfflineCachedEmails(now: number = Date.now()): OfflineEmailCache | null {
  try {
    const key = userKey(OFFLINE_EMAILS_KEY);
    const raw = key ? localStorage.getItem(key) : null;
    if (!raw || !key) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.emails) || typeof parsed.savedAt !== 'number') return null;
    if (now - parsed.savedAt > OFFLINE_CACHE_MAX_AGE_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return parsed as OfflineEmailCache;
  } catch {
    return null;
  }
}
