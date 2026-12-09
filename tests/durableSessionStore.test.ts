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
  // libsql can keep the file handle until GC on Windows; leftover temp dirs are harmless.
  for (const dir of dirs.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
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
  it('creates a missing database folder (fresh CI checkout has no .data/)', async () => {
    const dir = path.join(os.tmpdir(), `kairo-nodir-${crypto.randomUUID()}`, 'nested');
    const store = new DurableSessionStore(path.join(dir, 'kairo.db'), null);
    expect(await store.listUserDevices('nobody')).toEqual([]);
    expect(fs.existsSync(dir)).toBe(true);
  });

  it('survives a restart and never writes the token in plaintext', async () => {
    const file = tempDb();
    const key = crypto.randomBytes(32);
    const first = new DurableSessionStore(file, key);
    await first.registerDeviceSession('user-a', session('d1', 'ya29.secret-value'));
    await first.applyIncrementalPush('user-a', { preferences: { theme: 'dark' } });
    first.close();

    const raw = fs.readFileSync(file);
    expect(raw.includes(Buffer.from('ya29.secret-value'))).toBe(false);

    const second = new DurableSessionStore(file, key);
    expect((await second.getDeviceSession('user-a', 'd1'))?.accessToken).toBe('ya29.secret-value');
    expect((await second.getOrCreateSyncDoc('user-a')).preferences).toEqual({ theme: 'dark' });
    second.close();
  });

  it('keeps tokens memory-only without a data key', async () => {
    const file = tempDb();
    const first = new DurableSessionStore(file, null);
    await first.registerDeviceSession('user-a', session('d1'));
    expect((await first.getDeviceSession('user-a', 'd1'))?.accessToken).toBe('ya29.synthetic-token');
    first.close();
    const second = new DurableSessionStore(file, null);
    expect(await second.getDeviceSession('user-a', 'd1')).toBeNull();
    expect(await second.listUserDevices('user-a')).toHaveLength(1); // metadata persists, token does not
    second.close();
  });

  it('rejects rows sealed with a different key', async () => {
    const file = tempDb();
    const a = new DurableSessionStore(file, crypto.randomBytes(32));
    await a.registerDeviceSession('user-a', session('d1'));
    a.close();
    const b = new DurableSessionStore(file, crypto.randomBytes(32));
    expect(await b.getDeviceSession('user-a', 'd1')).toBeNull();
    b.close();
  });

  it('isolates users and never lists tokens', async () => {
    const store = new DurableSessionStore(':memory:', crypto.randomBytes(32));
    await store.registerDeviceSession('user-a', session('shared-id'));
    await store.applyIncrementalPush('user-a', { classifications: { m1: { priority: 'P0' } } });
    expect(await store.getDeviceSession('user-b', 'shared-id')).toBeNull();
    expect(await store.listUserDevices('user-b')).toEqual([]);
    expect((await store.getOrCreateSyncDoc('user-b')).classifications).toEqual({});
    expect(JSON.stringify(await store.listUserDevices('user-a'))).not.toContain('ya29');
    await store.revokeAllUserSessions('user-b');
    expect(await store.getDeviceSession('user-a', 'shared-id')).not.toBeNull();
  });

  it('makes audit replays idempotent and cursors strictly increasing', async () => {
    const store = new DurableSessionStore(':memory:', null);
    const first = await store.applyIncrementalPush('u', { auditLogs: [{ id: 'x1', action: 'archive' }] });
    const second = await store.applyIncrementalPush('u', { auditLogs: [{ id: 'x1', action: 'archive' }] });
    expect(second.auditLogs).toHaveLength(1);
    expect(second.lastUpdated).toBeGreaterThan(first.lastUpdated);
  });

  it('stores user secrets encrypted, per user, and deletes them with the account', async () => {
    const file = tempDb();
    const key = crypto.randomBytes(32);
    const store = new DurableSessionStore(file, key);
    await store.setUserSecret('u1', 'gemini_api_key', 'AIzaSecretValue123');
    store.close();
    expect(fs.readFileSync(file).includes(Buffer.from('AIzaSecretValue123'))).toBe(false);
    const reopened = new DurableSessionStore(file, key);
    expect(await reopened.getUserSecret('u1', 'gemini_api_key')).toBe('AIzaSecretValue123');
    expect(await reopened.getUserSecret('u2', 'gemini_api_key')).toBeNull();
    await reopened.deleteUserData('u1');
    expect(await reopened.getUserSecret('u1', 'gemini_api_key')).toBeNull();
    reopened.close();
  });

  it('cleans up expired sessions and deletes all user data on request', async () => {
    const store = new DurableSessionStore(':memory:', null);
    await store.registerDeviceSession('u', { ...session('old'), expiresAt: Date.now() - 1 });
    await store.registerDeviceSession('u', session('live'));
    await store.cleanup();
    expect((await store.listUserDevices('u')).map((d) => d.deviceId)).toEqual(['live']);
    await store.applyIncrementalPush('u', { preferences: { a: 1 } });
    await store.deleteUserData('u');
    expect(await store.listUserDevices('u')).toEqual([]);
    expect((await store.getOrCreateSyncDoc('u')).preferences).toEqual({});
  });
});
