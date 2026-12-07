import { DatabaseSync } from 'node:sqlite';
import { DM_STATUSES, type DmStatus } from '@shared/types';

/** An account. Everyone logs in with Discord, so `discordId` is the identity. */
export interface User {
  id: number;
  discordId: string;
  username: string;
  displayName: string;
  /** Discord avatar hash, or null for the default avatar */
  avatar: string | null;
  dmFallback: boolean;
  dmStatus: DmStatus;
  dmCheckedAt: string | null;
  createdAt: string;
}

/** What Discord tells us about the person logging in (scope `identify`). */
export interface DiscordProfile {
  id: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
}

export interface UserPatch {
  dmFallback?: boolean;
  dmStatus?: DmStatus;
  dmCheckedAt?: string | null;
}

/**
 * Accounts and login sessions. Sessions are looked up by the SHA-256 of the cookie token,
 * so a leaked database does not hand out working cookies.
 */
export interface UserRepository {
  /** Creates the account on first login, refreshes name/avatar afterwards. */
  upsertFromDiscord(profile: DiscordProfile, now?: Date): Promise<{ user: User; created: boolean }>;
  get(id: number): Promise<User | undefined>;
  count(): Promise<number>;
  update(id: number, patch: UserPatch): Promise<User | undefined>;
  /** Deletes the account and its sessions (the caller removes its alerts). */
  delete(id: number): Promise<boolean>;

  createSession(userId: number, tokenHash: string, expiresAt: Date, now?: Date): Promise<void>;
  /** The session's user, or undefined when unknown or expired. */
  findSession(tokenHash: string, now?: Date): Promise<User | undefined>;
  deleteSession(tokenHash: string): Promise<void>;
  pruneSessions(now?: Date): Promise<number>;
  close(): Promise<void>;
}

/** Column layout shared by the SQLite and MySQL tables. */
export interface UserRow {
  id: number;
  discord_id: string;
  username: string;
  display_name: string;
  avatar: string | null;
  dm_fallback: number;
  dm_status: string;
  dm_checked_at: string | null;
  created_at: string;
}

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    discordId: row.discord_id,
    username: row.username,
    displayName: row.display_name,
    avatar: row.avatar,
    dmFallback: row.dm_fallback === 1,
    dmStatus: (DM_STATUSES as readonly string[]).includes(row.dm_status)
      ? (row.dm_status as DmStatus)
      : 'unknown',
    dmCheckedAt: row.dm_checked_at,
    createdAt: row.created_at,
  };
}

export const displayNameOf = (p: DiscordProfile) => p.globalName?.trim() || p.username;

/** SET clause + params for a patch; both implementations use it. */
export function patchSet(patch: UserPatch) {
  const set: string[] = [];
  const params: (string | number | null)[] = [];
  if (patch.dmFallback !== undefined) {
    set.push('dm_fallback = ?');
    params.push(patch.dmFallback ? 1 : 0);
  }
  if (patch.dmStatus !== undefined) {
    set.push('dm_status = ?');
    params.push(patch.dmStatus);
  }
  if (patch.dmCheckedAt !== undefined) {
    set.push('dm_checked_at = ?');
    params.push(patch.dmCheckedAt);
  }
  return { set, params };
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_id    TEXT    NOT NULL UNIQUE,
    username      TEXT    NOT NULL,
    display_name  TEXT    NOT NULL,
    avatar        TEXT,
    dm_fallback   INTEGER NOT NULL DEFAULT 0,
    dm_status     TEXT    NOT NULL DEFAULT 'unknown',
    dm_checked_at TEXT,
    created_at    TEXT    NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT    PRIMARY KEY,
    user_id    INTEGER NOT NULL,
    created_at TEXT    NOT NULL,
    expires_at TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
`;

/**
 * Accounts in SQLite. In the default setup this is the same file as the alerts
 * (server/data/alerts.sqlite); pass ':memory:' for tests.
 */
export class SqliteUserRepository implements UserRepository {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
  }

  async upsertFromDiscord(profile: DiscordProfile, now: Date = new Date()) {
    const existing = this.db
      .prepare('SELECT id FROM users WHERE discord_id = ?')
      .get(profile.id) as { id: number } | undefined;
    if (existing) {
      this.db
        .prepare('UPDATE users SET username = ?, display_name = ?, avatar = ? WHERE id = ?')
        .run(profile.username, displayNameOf(profile), profile.avatar, existing.id);
      return { user: (await this.get(existing.id))!, created: false };
    }
    const result = this.db
      .prepare(
        `INSERT INTO users (discord_id, username, display_name, avatar, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(profile.id, profile.username, displayNameOf(profile), profile.avatar, now.toISOString());
    return { user: (await this.get(Number(result.lastInsertRowid)))!, created: true };
  }

  async get(id: number) {
    const row = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as
      UserRow | undefined;
    return row ? toUser(row) : undefined;
  }

  async count() {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  }

  async update(id: number, patch: UserPatch) {
    const { set, params } = patchSet(patch);
    if (set.length) {
      this.db.prepare(`UPDATE users SET ${set.join(', ')} WHERE id = ?`).run(...params, id);
    }
    return this.get(id);
  }

  async delete(id: number) {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    return this.db.prepare('DELETE FROM users WHERE id = ?').run(id).changes > 0;
  }

  async createSession(userId: number, tokenHash: string, expiresAt: Date, now: Date = new Date()) {
    this.db
      .prepare(
        'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      )
      .run(tokenHash, userId, now.toISOString(), expiresAt.toISOString());
  }

  async findSession(tokenHash: string, now: Date = new Date()) {
    const row = this.db
      .prepare(
        `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`,
      )
      .get(tokenHash, now.toISOString()) as unknown as UserRow | undefined;
    return row ? toUser(row) : undefined;
  }

  async deleteSession(tokenHash: string) {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  async pruneSessions(now: Date = new Date()) {
    return Number(
      this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString()).changes,
    );
  }

  async close() {
    this.db.close();
  }
}
