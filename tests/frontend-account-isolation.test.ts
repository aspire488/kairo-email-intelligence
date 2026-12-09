import { beforeEach, describe, expect, it } from 'vitest';

// Minimal in-memory localStorage for the node test environment.
class MemoryStorage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return Array.from(this.m.keys())[i] ?? null; }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
(globalThis as any).localStorage = new MemoryStorage();

const storage = await import('../src/lib/storage.ts');
const sync = await import('../src/lib/syncService.ts');

const email = (id: string) => ({
  id, threadId: 't' + id, labelIds: [], snippet: 's', internalDate: '1', subject: 'Secret ' + id,
  from: 'a@b.co', fromName: 'A', fromAddress: 'a@b.co', to: 'me@x.co', date: 'now', bodyText: 'body',
  isUnread: true, isStarred: false, hasAttachments: false,
});

describe('per-user storage isolation', () => {
  beforeEach(() => { localStorage.clear(); storage.setStorageUser(null); });

  it('keeps each uid\'s data separate and writes nothing with no user', () => {
    storage.saveChatConversations([{ id: 'c' } as any]);
    expect(localStorage.length).toBe(0);

    storage.setStorageUser('userA');
    storage.saveChatConversations([{ id: 'chatA' } as any]);
    sync.cacheEmailsForOffline([email('1')] as any);
    storage.saveClassificationCache({ '1': { category: 'OSS' } as any });

    storage.setStorageUser('userB');
    expect(storage.loadChatConversations()).toEqual([]);
    expect(sync.loadOfflineCachedEmails()).toBeNull();
    expect(storage.loadClassificationCache()).toEqual({});
  });

  it('logout of user A clears A\'s mail, chat and classifications; B sees none', () => {
    storage.setStorageUser('userA');
    storage.saveChatConversations([{ id: 'chatA' } as any]);
    sync.cacheEmailsForOffline([email('1')] as any);
    storage.saveClassificationCache({ '1': { category: 'OSS' } as any });
    expect(sync.loadOfflineCachedEmails()?.emails).toHaveLength(1);

    storage.clearUserData('userA');
    storage.setStorageUser('userB');
    expect(storage.loadChatConversations()).toEqual([]);
    expect(sync.loadOfflineCachedEmails()).toBeNull();

    storage.setStorageUser('userA');
    expect(storage.loadChatConversations()).toEqual([]);
    expect(sync.loadOfflineCachedEmails()).toBeNull();
    expect(storage.loadClassificationCache()).toEqual({});
  });

  it('does not share mutable default preferences between users', () => {
    storage.setStorageUser('userA');
    const a = storage.loadUserPreferences();
    a.senderCategoryOverrides['x@y.co'] = 'OSS';
    storage.setStorageUser('userB');
    expect(storage.loadUserPreferences().senderCategoryOverrides).toEqual({});
  });

  it('drops offline copies older than the 7 day cap', () => {
    storage.setStorageUser('userA');
    sync.cacheEmailsForOffline([email('1')] as any);
    const saved = sync.loadOfflineCachedEmails()!.savedAt;
    expect(sync.loadOfflineCachedEmails(saved + sync.OFFLINE_CACHE_MAX_AGE_MS - 1)).not.toBeNull();
    expect(sync.loadOfflineCachedEmails(saved + sync.OFFLINE_CACHE_MAX_AGE_MS + 1)).toBeNull();
  });

  it('purges legacy global keys once', () => {
    localStorage.setItem('kairo_offline_emails_cache', '[]');
    localStorage.setItem('kairo_chat_conversations_v1', '[]');
    storage.purgeLegacyGlobalKeys();
    expect(localStorage.getItem('kairo_offline_emails_cache')).toBeNull();
    expect(localStorage.getItem('kairo_chat_conversations_v1')).toBeNull();
  });
});
