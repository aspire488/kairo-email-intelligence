import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DurableSessionStore } from '../src/server/durableSessionStore.ts';

const dirs: string[] = [];
function tempDb(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kairo-store-'));
  dirs.push(dir);
  return path.join(dir, 'kairo.db');
}
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const session = (deviceId: string, accessToken = 'ya29.synthetic-token') => ({
  deviceId,
  deviceName: 'Test device',
  platform: 'web' as const,
  email: 'a@example.com',
  accessToken,
  expiresAt: Date.now() + 60_000,
});

describe('DurableSessionStore', () => {
  it('survives a restart and never writes the token in plaintext', () => {
    const file = tempDb();
    const key = crypto.randomBytes(32);
    const first = new DurableSessionStore(file, key);
    first.registerDeviceSession('user-a', session('d1', 'ya29.secret-value'));
    first.applyIncrementalPush('user-a', { preferences: { theme: 'dark' } });
    first.close();

    const raw = fs.readFileSync(file);
    expect(raw.includes(Buffer.from('ya29.secret-value'))).toBe(false);

    const second = new DurableSessionStore(file, key);
    expect(second.getDeviceSession('user-a', 'd1')?.accessToken).toBe('ya29.secret-value');
    expect(second.getOrCreateSyncDoc('user-a').preferences).toEqual({ theme: 'dark' });
    second.close();
  });

  it('keeps tokens memory-only without a data key', () => {
    const file = tempDb();
    const first = new DurableSessionStore(file, null);
    first.registerDeviceSession('user-a', session('d1'));
    expect(first.getDeviceSession('user-a', 'd1')?.accessToken).toBe('ya29.synthetic-token');
    first.close();
    const second = new DurableSessionStore(file, null);
    expect(second.getDeviceSession('user-a', 'd1')).toBeNull();
    expect(second.listUserDevices('user-a')).toHaveLength(1); // metadata persists, token does not
    second.close();
  });

  it('rejects rows sealed with a different key', () => {
    const file = tempDb();
    const a = new DurableSessionStore(file, crypto.randomBytes(32));
    a.registerDeviceSession('user-a', session('d1'));
    a.close();
    const b = new DurableSessionStore(file, crypto.randomBytes(32));
    expect(b.getDeviceSession('user-a', 'd1')).toBeNull();
    b.close();
  });

  it('isolates users and never lists tokens', () => {
    const store = new DurableSessionStore(':memory:', crypto.randomBytes(32));
    store.registerDeviceSession('user-a', session('shared-id'));
    store.applyIncrementalPush('user-a', { classifications: { m1: { priority: 'P0' } } });
    expect(store.getDeviceSession('user-b', 'shared-id')).toBeNull();
    expect(store.listUserDevices('user-b')).toEqual([]);
    expect(store.getOrCreateSyncDoc('user-b').classifications).toEqual({});
    expect(JSON.stringify(store.listUserDevices('user-a'))).not.toContain('ya29');
    store.revokeAllUserSessions('user-b');
    expect(store.getDeviceSession('user-a', 'shared-id')).not.toBeNull();
  });

  it('makes audit replays idempotent and cursors strictly increasing', () => {
    const store = new DurableSessionStore(':memory:', null);
    const first = store.applyIncrementalPush('u', { auditLogs: [{ id: 'x1', action: 'archive' }] });
    const second = store.applyIncrementalPush('u', { auditLogs: [{ id: 'x1', action: 'archive' }] });
    expect(second.auditLogs).toHaveLength(1);
    expect(second.lastUpdated).toBeGreaterThan(first.lastUpdated);
  });

  it('stores user secrets encrypted, per user, and deletes them with the account', () => {
    const file = tempDb();
    const key = crypto.randomBytes(32);
    const store = new DurableSessionStore(file, key);
    store.setUserSecret('u1', 'gemini_api_key', 'AIzaSecretValue123');
    store.close();
    expect(fs.readFileSync(file).includes(Buffer.from('AIzaSecretValue123'))).toBe(false);
    const reopened = new DurableSessionStore(file, key);
    expect(reopened.getUserSecret('u1', 'gemini_api_key')).toBe('AIzaSecretValue123');
    expect(reopened.getUserSecret('u2', 'gemini_api_key')).toBeNull();
    reopened.deleteUserData('u1');
    expect(reopened.getUserSecret('u1', 'gemini_api_key')).toBeNull();
    reopened.close();
  });

  it('cleans up expired sessions and deletes all user data on request', () => {
    const store = new DurableSessionStore(':memory:', null);
    store.registerDeviceSession('u', { ...session('old'), expiresAt: Date.now() - 1 });
    store.registerDeviceSession('u', session('live'));
    store.cleanup();
    expect(store.listUserDevices('u').map((d) => d.deviceId)).toEqual(['live']);
    store.applyIncrementalPush('u', { preferences: { a: 1 } });
    store.deleteUserData('u');
    expect(store.listUserDevices('u')).toEqual([]);
    expect(store.getOrCreateSyncDoc('u').preferences).toEqual({});
  });
});
