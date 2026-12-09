import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface DeviceSession {
  deviceId: string;
  deviceName: string;
  platform: 'windows' | 'macos' | 'linux' | 'android' | 'ios' | 'web';
  accessToken: string;
  email: string;
  createdAt: number;
  lastSeen: number;
  expiresAt: number;
  pushToken?: string;
}

export interface UserStateSyncDocument {
  uid: string;
  classifications: Record<string, any>;
  preferences: Record<string, any>;
  chatConversations: any[];
  auditLogs: any[];
  lastUpdated: number;
}

const MAX_AUDIT_LOGS = 200;
// Sync documents untouched this long are removed by cleanup().
const SYNC_RETENTION_MS = 180 * 24 * 60 * 60 * 1000;

/**
 * Gmail access tokens are encrypted at rest with AES-256-GCM when KAIRO_DATA_KEY
 * (32 bytes, hex or base64) is set. Without a key they are never written to disk:
 * they live in process memory only and a restart forces the client to re-send them.
 */
function loadDataKey(): Buffer | null {
  const raw = (process.env.KAIRO_DATA_KEY || '').trim();
  if (!raw) return null;
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('KAIRO_DATA_KEY must decode to exactly 32 bytes');
  return key;
}

function encrypt(key: Buffer, plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join('.');
}

function decrypt(key: Buffer, sealed: string): string | null {
  const [version, iv, tag, body] = sealed.split('.');
  if (version !== 'v1' || !iv || !tag || !body) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return null; // wrong key or tampered row: treat as no session
  }
}

function resolveDbPath(): string {
  if (process.env.KAIRO_DB_PATH) return process.env.KAIRO_DB_PATH;
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return ':memory:';
  return path.resolve(process.cwd(), '.data', 'kairo.db');
}

interface SessionRow {
  device_id: string;
  device_name: string;
  platform: DeviceSession['platform'];
  email: string;
  token_sealed: string | null;
  push_token: string | null;
  created_at: number;
  last_seen: number;
  expires_at: number;
}

// ponytail: single-process SQLite. Horizontal scaling needs a shared database (Postgres/Firestore) behind this same class API.
export class DurableSessionStore {
  private db: DatabaseSync;
  private key: Buffer | null;
  /** Plaintext tokens kept in memory when no data key is configured. */
  private volatileTokens = new Map<string, string>();

  constructor(dbPath = resolveDbPath(), key: Buffer | null = loadDataKey()) {
    if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.key = key;
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS device_sessions (
        uid TEXT NOT NULL,
        device_id TEXT NOT NULL,
        device_name TEXT NOT NULL,
        platform TEXT NOT NULL,
        email TEXT NOT NULL,
        token_sealed TEXT,
        push_token TEXT,
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (uid, device_id)
      );
      CREATE TABLE IF NOT EXISTS user_secrets (
        uid TEXT NOT NULL,
        kind TEXT NOT NULL,
        sealed TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (uid, kind)
      );
      CREATE TABLE IF NOT EXISTS sync_docs (
        uid TEXT PRIMARY KEY,
        doc TEXT NOT NULL,
        last_updated INTEGER NOT NULL
      );
    `);
  }

  private tokenKey(uid: string, deviceId: string): string {
    return `${uid}\u0000${deviceId}`;
  }

  private toSession(uid: string, row: SessionRow): DeviceSession | null {
    const accessToken = this.key
      ? row.token_sealed && decrypt(this.key, row.token_sealed)
      : this.volatileTokens.get(this.tokenKey(uid, row.device_id));
    if (!accessToken) return null;
    return {
      deviceId: row.device_id,
      deviceName: row.device_name,
      platform: row.platform,
      email: row.email,
      accessToken,
      pushToken: row.push_token ?? undefined,
      createdAt: row.created_at,
      lastSeen: row.last_seen,
      expiresAt: row.expires_at,
    };
  }

  public registerDeviceSession(uid: string, session: Omit<DeviceSession, 'createdAt' | 'lastSeen'>): DeviceSession {
    const now = Date.now();
    const sealed = this.key ? encrypt(this.key, session.accessToken) : null;
    if (!this.key) this.volatileTokens.set(this.tokenKey(uid, session.deviceId), session.accessToken);
    this.db
      .prepare(
        `INSERT INTO device_sessions (uid, device_id, device_name, platform, email, token_sealed, push_token, created_at, last_seen, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(uid, device_id) DO UPDATE SET
           device_name = excluded.device_name, platform = excluded.platform, email = excluded.email,
           token_sealed = excluded.token_sealed, push_token = excluded.push_token,
           last_seen = excluded.last_seen, expires_at = excluded.expires_at`
      )
      .run(uid, session.deviceId, session.deviceName, session.platform, session.email, sealed, session.pushToken ?? null, now, now, session.expiresAt);
    const row = this.db.prepare('SELECT created_at FROM device_sessions WHERE uid = ? AND device_id = ?').get(uid, session.deviceId) as { created_at: number };
    return { ...session, createdAt: row.created_at, lastSeen: now };
  }

  public getDeviceSession(uid: string, deviceId: string): DeviceSession | null {
    const row = this.db.prepare('SELECT * FROM device_sessions WHERE uid = ? AND device_id = ?').get(uid, deviceId) as SessionRow | undefined;
    if (!row) return null;
    if (Date.now() > row.expires_at) {
      this.revokeDeviceSession(uid, deviceId);
      return null;
    }
    const now = Date.now();
    this.db.prepare('UPDATE device_sessions SET last_seen = ? WHERE uid = ? AND device_id = ?').run(now, uid, deviceId);
    const session = this.toSession(uid, { ...row, last_seen: now });
    return session;
  }

  public getAnyActiveSessionForUser(uid: string): DeviceSession | null {
    const rows = this.db
      .prepare('SELECT * FROM device_sessions WHERE uid = ? AND expires_at >= ? ORDER BY last_seen DESC')
      .all(uid, Date.now()) as unknown as SessionRow[];
    for (const row of rows) {
      const session = this.toSession(uid, row);
      if (session) return session;
    }
    return null;
  }

  /** Device metadata only: tokens never leave this class through listings. */
  public listUserDevices(uid: string): Array<Omit<DeviceSession, 'accessToken'>> {
    this.db.prepare('DELETE FROM device_sessions WHERE uid = ? AND expires_at < ?').run(uid, Date.now());
    const rows = this.db.prepare('SELECT * FROM device_sessions WHERE uid = ? ORDER BY last_seen DESC').all(uid) as unknown as SessionRow[];
    return rows.map((row) => ({
      deviceId: row.device_id,
      deviceName: row.device_name,
      platform: row.platform,
      email: row.email,
      pushToken: row.push_token ?? undefined,
      createdAt: row.created_at,
      lastSeen: row.last_seen,
      expiresAt: row.expires_at,
    }));
  }

  public revokeDeviceSession(uid: string, deviceId: string): boolean {
    this.volatileTokens.delete(this.tokenKey(uid, deviceId));
    const result = this.db.prepare('DELETE FROM device_sessions WHERE uid = ? AND device_id = ?').run(uid, deviceId);
    return Number(result.changes) > 0;
  }

  public revokeAllUserSessions(uid: string): void {
    for (const key of this.volatileTokens.keys()) {
      if (key.startsWith(`${uid}\u0000`)) this.volatileTokens.delete(key);
    }
    this.db.prepare('DELETE FROM device_sessions WHERE uid = ?').run(uid);
  }

  public getOrCreateSyncDoc(uid: string): UserStateSyncDocument {
    const row = this.db.prepare('SELECT doc FROM sync_docs WHERE uid = ?').get(uid) as { doc: string } | undefined;
    if (row) return JSON.parse(row.doc) as UserStateSyncDocument;
    const doc: UserStateSyncDocument = {
      uid,
      classifications: {},
      preferences: {},
      chatConversations: [],
      auditLogs: [],
      lastUpdated: Date.now(),
    };
    this.saveSyncDoc(doc);
    return doc;
  }

  private saveSyncDoc(doc: UserStateSyncDocument): void {
    this.db
      .prepare('INSERT INTO sync_docs (uid, doc, last_updated) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET doc = excluded.doc, last_updated = excluded.last_updated')
      .run(doc.uid, JSON.stringify(doc), doc.lastUpdated);
  }

  /**
   * Conflict policy: classifications and preferences merge per key (last writer wins
   * per key); chat history is replaced wholesale; audit entries are unioned by id so a
   * retried push is idempotent.
   */
  public applyIncrementalPush(uid: string, updates: Partial<UserStateSyncDocument>): UserStateSyncDocument {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const doc = this.getOrCreateSyncDoc(uid);
      if (updates.classifications) doc.classifications = { ...doc.classifications, ...updates.classifications };
      if (updates.preferences) doc.preferences = { ...doc.preferences, ...updates.preferences };
      if (Array.isArray(updates.chatConversations)) doc.chatConversations = updates.chatConversations;
      if (Array.isArray(updates.auditLogs)) {
        const seen = new Set<string>();
        doc.auditLogs = [...updates.auditLogs, ...doc.auditLogs]
          .filter((entry) => {
            const id = entry && typeof entry === 'object' && typeof entry.id === 'string' ? entry.id : null;
            if (!id) return true;
            if (seen.has(id)) return false;
            seen.add(id);
            return true;
          })
          .slice(0, MAX_AUDIT_LOGS);
      }
      // Strictly increasing so a client cursor never misses an update written in the same millisecond.
      doc.lastUpdated = Math.max(Date.now(), doc.lastUpdated + 1);
      this.saveSyncDoc(doc);
      this.db.exec('COMMIT');
      return doc;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /**
   * Per-user secrets (e.g. the user's own Gemini API key). Sealed with KAIRO_DATA_KEY;
   * without a key they are held in memory only, like Gmail tokens.
   */
  private volatileSecrets = new Map<string, string>();

  public setUserSecret(uid: string, kind: string, value: string): void {
    if (!this.key) {
      this.volatileSecrets.set(this.tokenKey(uid, kind), value);
      return;
    }
    this.db
      .prepare('INSERT INTO user_secrets (uid, kind, sealed, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(uid, kind) DO UPDATE SET sealed = excluded.sealed, updated_at = excluded.updated_at')
      .run(uid, kind, encrypt(this.key, value), Date.now());
  }

  public getUserSecret(uid: string, kind: string): string | null {
    if (!this.key) return this.volatileSecrets.get(this.tokenKey(uid, kind)) ?? null;
    const row = this.db.prepare('SELECT sealed FROM user_secrets WHERE uid = ? AND kind = ?').get(uid, kind) as { sealed: string } | undefined;
    return row ? decrypt(this.key, row.sealed) : null;
  }

  public deleteUserSecret(uid: string, kind: string): void {
    this.volatileSecrets.delete(this.tokenKey(uid, kind));
    this.db.prepare('DELETE FROM user_secrets WHERE uid = ? AND kind = ?').run(uid, kind);
  }

  /** Account deletion: removes every row belonging to the user. */
  public deleteUserData(uid: string): void {
    this.revokeAllUserSessions(uid);
    for (const key of this.volatileSecrets.keys()) {
      if (key.startsWith(`${uid}\u0000`)) this.volatileSecrets.delete(key);
    }
    this.db.prepare('DELETE FROM user_secrets WHERE uid = ?').run(uid);
    this.db.prepare('DELETE FROM sync_docs WHERE uid = ?').run(uid);
  }

  /** Retention: drops expired sessions and long-idle sync documents. */
  public cleanup(now = Date.now()): void {
    this.db.prepare('DELETE FROM device_sessions WHERE expires_at < ?').run(now);
    this.db.prepare('DELETE FROM sync_docs WHERE last_updated < ?').run(now - SYNC_RETENTION_MS);
  }

  public close(): void {
    this.db.close();
  }
}

export const durableSessionStore = new DurableSessionStore();
