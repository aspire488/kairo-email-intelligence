import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient, type Client, type Transaction } from '@libsql/client';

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
  /** Google refresh token (native sign-in only): lets the server renew accessToken. */
  refreshToken?: string;
  /** When accessToken itself expires; expiresAt is the whole session's end. */
  accessExpiresAt?: number;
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

/** Turso when configured; otherwise a local file (or :memory: under test). */
function resolveDbTarget(): string {
  if (process.env.TURSO_DATABASE_URL) return process.env.TURSO_DATABASE_URL;
  if (process.env.KAIRO_DB_PATH) return process.env.KAIRO_DB_PATH;
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return ':memory:';
  return path.resolve(process.cwd(), '.data', 'kairo.db');
}

const REMOTE_URL = /^(libsql|https?|wss?):\/\//i;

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
  refresh_sealed: string | null;
  access_expires_at: number | null;
}

type Executor = Pick<Client, 'execute'> | Transaction;

// ponytail: Turso/libSQL is the shared store. Tokens/secrets without KAIRO_DATA_KEY stay per-process memory (lost on cold start).
export class DurableSessionStore {
  private db: Client;
  private key: Buffer | null;
  private ready: Promise<void> | null = null;
  private isFile: boolean;
  private target: string;
  /** Plaintext tokens kept in memory when no data key is configured. */
  private volatileTokens = new Map<string, string>();

  constructor(target = resolveDbTarget(), key: Buffer | null = loadDataKey()) {
    this.target = target;
    this.isFile = target !== ':memory:' && !REMOTE_URL.test(target);
    // libSQL opens a local file as soon as the client is created, so its folder must already exist.
    if (this.isFile && !target.startsWith('file:')) fs.mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
    const url = this.isFile ? (target.startsWith('file:') ? target : pathToFileURL(path.resolve(target)).href) : target;
    this.db = createClient({
      url,
      authToken: REMOTE_URL.test(target) ? process.env.TURSO_AUTH_TOKEN || undefined : undefined,
    });
    this.key = key;
  }

  /** Schema is created once per instance; concurrent first calls share the same promise. */
  private init(): Promise<void> {
    this.ready ??= (async () => {
      if (this.isFile) await this.db.execute('PRAGMA journal_mode = WAL');
      await this.db.executeMultiple(`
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
      // Columns added after the first release; ADD COLUMN fails harmlessly once they exist.
      for (const col of ['refresh_sealed TEXT', 'access_expires_at INTEGER']) {
        try {
          await this.db.execute(`ALTER TABLE device_sessions ADD COLUMN ${col}`);
        } catch (e) {
          if (!/duplicate column/i.test(String(e))) throw e;
        }
      }
    })();
    // A failed init (e.g. Turso briefly unreachable) must be retried by the next request.
    this.ready.catch(() => {
      this.ready = null;
    });
    return this.ready;
  }

  private async q(sql: string, args: Array<string | number | null> = [], ex?: Executor) {
    await this.init();
    return (ex ?? this.db).execute({ sql, args });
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
      refreshToken: (this.key && row.refresh_sealed && decrypt(this.key, row.refresh_sealed)) || undefined,
      accessExpiresAt: row.access_expires_at ?? undefined,
      createdAt: row.created_at,
      lastSeen: row.last_seen,
      expiresAt: row.expires_at,
    };
  }

  public async registerDeviceSession(uid: string, session: Omit<DeviceSession, 'createdAt' | 'lastSeen'>): Promise<DeviceSession> {
    const now = Date.now();
    const sealed = this.key ? encrypt(this.key, session.accessToken) : null;
    if (!this.key) this.volatileTokens.set(this.tokenKey(uid, session.deviceId), session.accessToken);
    // Refresh tokens are long-lived: only ever stored encrypted, never in plain memory.
    const refreshSealed = this.key && session.refreshToken ? encrypt(this.key, session.refreshToken) : null;
    await this.q(
      `INSERT INTO device_sessions (uid, device_id, device_name, platform, email, token_sealed, push_token, created_at, last_seen, expires_at, refresh_sealed, access_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(uid, device_id) DO UPDATE SET
         device_name = excluded.device_name, platform = excluded.platform, email = excluded.email,
         token_sealed = excluded.token_sealed, push_token = excluded.push_token,
         last_seen = excluded.last_seen, expires_at = excluded.expires_at,
         refresh_sealed = excluded.refresh_sealed, access_expires_at = excluded.access_expires_at`,
      [uid, session.deviceId, session.deviceName, session.platform, session.email, sealed, session.pushToken ?? null, now, now, session.expiresAt, refreshSealed, session.accessExpiresAt ?? null]
    );
    const res = await this.q('SELECT created_at FROM device_sessions WHERE uid = ? AND device_id = ?', [uid, session.deviceId]);
    return { ...session, createdAt: Number(res.rows[0].created_at), lastSeen: now };
  }

  public async getDeviceSession(uid: string, deviceId: string): Promise<DeviceSession | null> {
    const res = await this.q('SELECT * FROM device_sessions WHERE uid = ? AND device_id = ?', [uid, deviceId]);
    const row = res.rows[0] as unknown as SessionRow | undefined;
    if (!row) return null;
    if (Date.now() > Number(row.expires_at)) {
      await this.revokeDeviceSession(uid, deviceId);
      return null;
    }
    const now = Date.now();
    await this.q('UPDATE device_sessions SET last_seen = ? WHERE uid = ? AND device_id = ?', [now, uid, deviceId]);
    return this.toSession(uid, { ...row, last_seen: now });
  }

  /** Stores a renewed access token and slides the session's end forward. */
  public async updateAccessToken(uid: string, deviceId: string, accessToken: string, accessExpiresAt: number, expiresAt: number): Promise<void> {
    const sealed = this.key ? encrypt(this.key, accessToken) : null;
    if (!this.key) this.volatileTokens.set(this.tokenKey(uid, deviceId), accessToken);
    await this.q(
      'UPDATE device_sessions SET token_sealed = ?, access_expires_at = ?, expires_at = ? WHERE uid = ? AND device_id = ?',
      [sealed, accessExpiresAt, expiresAt, uid, deviceId]
    );
  }

  public async getAnyActiveSessionForUser(uid: string): Promise<DeviceSession | null> {
    const res = await this.q('SELECT * FROM device_sessions WHERE uid = ? AND expires_at >= ? ORDER BY last_seen DESC', [uid, Date.now()]);
    for (const row of res.rows as unknown as SessionRow[]) {
      const session = this.toSession(uid, row);
      if (session) return session;
    }
    return null;
  }

  /** Device metadata only: tokens never leave this class through listings. */
  public async listUserDevices(uid: string): Promise<Array<Omit<DeviceSession, 'accessToken'>>> {
    await this.q('DELETE FROM device_sessions WHERE uid = ? AND expires_at < ?', [uid, Date.now()]);
    const res = await this.q('SELECT * FROM device_sessions WHERE uid = ? ORDER BY last_seen DESC', [uid]);
    return (res.rows as unknown as SessionRow[]).map((row) => ({
      deviceId: row.device_id,
      deviceName: row.device_name,
      platform: row.platform,
      email: row.email,
      pushToken: row.push_token ?? undefined,
      createdAt: Number(row.created_at),
      lastSeen: Number(row.last_seen),
      expiresAt: Number(row.expires_at),
    }));
  }

  public async revokeDeviceSession(uid: string, deviceId: string): Promise<boolean> {
    this.volatileTokens.delete(this.tokenKey(uid, deviceId));
    const result = await this.q('DELETE FROM device_sessions WHERE uid = ? AND device_id = ?', [uid, deviceId]);
    return result.rowsAffected > 0;
  }

  public async revokeAllUserSessions(uid: string): Promise<void> {
    for (const key of this.volatileTokens.keys()) {
      if (key.startsWith(`${uid}\u0000`)) this.volatileTokens.delete(key);
    }
    await this.q('DELETE FROM device_sessions WHERE uid = ?', [uid]);
  }

  public async getOrCreateSyncDoc(uid: string, ex?: Executor): Promise<UserStateSyncDocument> {
    const res = await this.q('SELECT doc FROM sync_docs WHERE uid = ?', [uid], ex);
    if (res.rows[0]) return JSON.parse(String(res.rows[0].doc)) as UserStateSyncDocument;
    const doc: UserStateSyncDocument = {
      uid,
      classifications: {},
      preferences: {},
      chatConversations: [],
      auditLogs: [],
      lastUpdated: Date.now(),
    };
    await this.saveSyncDoc(doc, ex);
    return doc;
  }

  private async saveSyncDoc(doc: UserStateSyncDocument, ex?: Executor): Promise<void> {
    await this.q(
      'INSERT INTO sync_docs (uid, doc, last_updated) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET doc = excluded.doc, last_updated = excluded.last_updated',
      [doc.uid, JSON.stringify(doc), doc.lastUpdated],
      ex
    );
  }

  /**
   * Conflict policy: classifications and preferences merge per key (last writer wins
   * per key); chat history is replaced wholesale; audit entries are unioned by id so a
   * retried push is idempotent.
   */
  public async applyIncrementalPush(uid: string, updates: Partial<UserStateSyncDocument>): Promise<UserStateSyncDocument> {
    await this.init();
    const tx = await this.db.transaction('write');
    try {
      const doc = await this.getOrCreateSyncDoc(uid, tx);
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
      await this.saveSyncDoc(doc, tx);
      await tx.commit();
      return doc;
    } catch (err) {
      await tx.rollback();
      throw err;
    } finally {
      tx.close();
    }
  }

  /**
   * Per-user secrets (e.g. the user's own Gemini API key). Sealed with KAIRO_DATA_KEY;
   * without a key they are held in memory only, like Gmail tokens.
   */
  private volatileSecrets = new Map<string, string>();

  public async setUserSecret(uid: string, kind: string, value: string): Promise<void> {
    if (!this.key) {
      this.volatileSecrets.set(this.tokenKey(uid, kind), value);
      return;
    }
    await this.q(
      'INSERT INTO user_secrets (uid, kind, sealed, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(uid, kind) DO UPDATE SET sealed = excluded.sealed, updated_at = excluded.updated_at',
      [uid, kind, encrypt(this.key, value), Date.now()]
    );
  }

  public async getUserSecret(uid: string, kind: string): Promise<string | null> {
    if (!this.key) return this.volatileSecrets.get(this.tokenKey(uid, kind)) ?? null;
    const res = await this.q('SELECT sealed FROM user_secrets WHERE uid = ? AND kind = ?', [uid, kind]);
    return res.rows[0] ? decrypt(this.key, String(res.rows[0].sealed)) : null;
  }

  public async deleteUserSecret(uid: string, kind: string): Promise<void> {
    this.volatileSecrets.delete(this.tokenKey(uid, kind));
    await this.q('DELETE FROM user_secrets WHERE uid = ? AND kind = ?', [uid, kind]);
  }

  /** Account deletion: removes every row belonging to the user. */
  public async deleteUserData(uid: string): Promise<void> {
    await this.revokeAllUserSessions(uid);
    for (const key of this.volatileSecrets.keys()) {
      if (key.startsWith(`${uid}\u0000`)) this.volatileSecrets.delete(key);
    }
    await this.q('DELETE FROM user_secrets WHERE uid = ?', [uid]);
    await this.q('DELETE FROM sync_docs WHERE uid = ?', [uid]);
  }

  /** Retention: drops expired sessions and long-idle sync documents. */
  public async cleanup(now = Date.now()): Promise<void> {
    await this.q('DELETE FROM device_sessions WHERE expires_at < ?', [now]);
    await this.q('DELETE FROM sync_docs WHERE last_updated < ?', [now - SYNC_RETENTION_MS]);
  }

  public close(): void {
    this.db.close();
  }
}

export const durableSessionStore = new DurableSessionStore();
