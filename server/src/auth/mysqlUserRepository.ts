import type { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import {
  displayNameOf,
  patchSet,
  toUser,
  type DiscordProfile,
  type UserPatch,
  type UserRepository,
  type UserRow,
} from './userRepository.js';

// ตารางเดียวกับฝั่ง SQLite — เวลาเก็บเป็นข้อความ ISO
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id            INT          NOT NULL AUTO_INCREMENT PRIMARY KEY,
    discord_id    VARCHAR(32)  NOT NULL UNIQUE,
    username      VARCHAR(100) NOT NULL,
    display_name  VARCHAR(100) NOT NULL,
    avatar        VARCHAR(100) NULL,
    dm_fallback   TINYINT(1)   NOT NULL DEFAULT 0,
    dm_status     VARCHAR(20)  NOT NULL DEFAULT 'unknown',
    dm_checked_at VARCHAR(32)  NULL,
    created_at    VARCHAR(32)  NOT NULL
  ) CHARACTER SET utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64)    NOT NULL PRIMARY KEY,
    user_id    INT         NOT NULL,
    created_at VARCHAR(32) NOT NULL,
    expires_at VARCHAR(32) NOT NULL,
    INDEX sessions_user (user_id)
  ) CHARACTER SET utf8mb4`,
];

type Row = UserRow & RowDataPacket;

/** บัญชีผู้ใช้และ session ใน MySQL — interface เดียวกับ SqliteUserRepository */
export class MysqlUserRepository implements UserRepository {
  private constructor(private readonly pool: Pool) {}

  static async create(pool: Pool): Promise<MysqlUserRepository> {
    for (const sql of SCHEMA) await pool.query(sql);
    return new MysqlUserRepository(pool);
  }

  async upsertFromDiscord(profile: DiscordProfile, now: Date = new Date()) {
    const [found] = await this.pool.query<RowDataPacket[]>(
      'SELECT id FROM users WHERE discord_id = ?',
      [profile.id],
    );
    const existingId = found[0]?.id as number | undefined;
    if (existingId !== undefined) {
      await this.pool.query(
        'UPDATE users SET username = ?, display_name = ?, avatar = ? WHERE id = ?',
        [profile.username, displayNameOf(profile), profile.avatar, existingId],
      );
      return { user: (await this.get(existingId))!, created: false };
    }
    const [result] = await this.pool.query<ResultSetHeader>(
      `INSERT INTO users (discord_id, username, display_name, avatar, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [profile.id, profile.username, displayNameOf(profile), profile.avatar, now.toISOString()],
    );
    return { user: (await this.get(result.insertId))!, created: true };
  }

  async get(id: number) {
    const [rows] = await this.pool.query<Row[]>('SELECT * FROM users WHERE id = ?', [id]);
    return rows[0] ? toUser(rows[0]) : undefined;
  }

  async count() {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT COUNT(*) AS n FROM users');
    return Number(rows[0]?.n ?? 0);
  }

  async update(id: number, patch: UserPatch) {
    const { set, params } = patchSet(patch);
    if (set.length) {
      await this.pool.query(`UPDATE users SET ${set.join(', ')} WHERE id = ?`, [...params, id]);
    }
    return this.get(id);
  }

  async delete(id: number) {
    await this.pool.query('DELETE FROM sessions WHERE user_id = ?', [id]);
    const [result] = await this.pool.query<ResultSetHeader>('DELETE FROM users WHERE id = ?', [id]);
    return result.affectedRows > 0;
  }

  async createSession(userId: number, tokenHash: string, expiresAt: Date, now: Date = new Date()) {
    await this.pool.query(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
      [tokenHash, userId, now.toISOString(), expiresAt.toISOString()],
    );
  }

  async findSession(tokenHash: string, now: Date = new Date()) {
    const [rows] = await this.pool.query<Row[]>(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
      [tokenHash, now.toISOString()],
    );
    return rows[0] ? toUser(rows[0]) : undefined;
  }

  async deleteSession(tokenHash: string) {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
  }

  async pruneSessions(now: Date = new Date()) {
    const [result] = await this.pool.query<ResultSetHeader>(
      'DELETE FROM sessions WHERE expires_at <= ?',
      [now.toISOString()],
    );
    return result.affectedRows;
  }

  /** pool ใช้ร่วมกับส่วนอื่น จึงปิดที่ db/index.ts */
  async close() {}
}
