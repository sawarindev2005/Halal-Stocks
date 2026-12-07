import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_ALERT_COOLDOWN_MINUTES,
  type AlertCondition,
  type AlertRule,
  type CreateAlertInput,
  type UpdateAlertInput,
} from '@shared/types';

export const DEFAULT_ALERTS_DB_PATH = fileURLToPath(
  new URL('../../data/alerts.sqlite', import.meta.url),
);

export interface TriggerRecord {
  at: Date;
  price: number;
  marketTime: string | null;
}

/** A rule to store. `userId` is the owner; leave it out only in tests of the storage itself. */
export type NewAlert = CreateAlertInput & { userId?: number | null };

export interface AlertListFilter {
  /** Only this user's rules */
  userId?: number;
  symbol?: string;
  activeOnly?: boolean;
}

/**
 * Storage for alert rules. Async so it can be backed by a network database (MySQL, see
 * mysqlAlertRepository.ts) as well as the built-in SQLite file.
 * Ownership is checked by the routes (get → compare userId); the repository stores it.
 */
export interface AlertRepository {
  list(filter?: AlertListFilter): Promise<AlertRule[]>;
  get(id: number): Promise<AlertRule | undefined>;
  /** All rules, or only one user's */
  count(filter?: { userId?: number }): Promise<number>;
  create(input: NewAlert, now?: Date): Promise<AlertRule>;
  /** Resolves to undefined when the rule does not exist. */
  update(id: number, patch: UpdateAlertInput): Promise<AlertRule | undefined>;
  /** Resolves to false when the rule does not exist. */
  delete(id: number): Promise<boolean>;
  /** Removes every rule of a user (account deletion). Resolves to the number removed. */
  deleteByUser(userId: number): Promise<number>;
  /** Gives rules without an owner (made before accounts existed) to `userId`. */
  claimUnowned(userId: number): Promise<number>;
  markTriggered(id: number, record: TriggerRecord): Promise<void>;
  close(): Promise<void>;
}

/**
 * Changing what the rule watches, or switching it back on, starts it fresh:
 * otherwise an old cooldown could silently swallow the first alert.
 */
export function needsTriggerReset(current: AlertRule, next: AlertRule): boolean {
  return (
    next.condition !== current.condition ||
    next.threshold !== current.threshold ||
    (next.active && !current.active)
  );
}

/** Column layout shared by the SQLite and MySQL tables. */
export interface AlertRow {
  id: number;
  user_id: number | null;
  symbol: string;
  condition: string;
  threshold: number;
  cooldown_minutes: number;
  active: number;
  created_at: string;
  last_triggered_at: string | null;
  last_triggered_price: number | null;
  last_market_time: string | null;
}

/** WHERE clause shared by both implementations (`condition` is not used, so no quoting needed). */
export function listWhere({ userId, symbol, activeOnly = false }: AlertListFilter = {}) {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (userId !== undefined) {
    where.push('user_id = ?');
    params.push(userId);
  }
  if (symbol) {
    where.push('symbol = ?');
    params.push(symbol);
  }
  if (activeOnly) where.push('active = 1');
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

// Version 2 added alerts.user_id (accounts).
const SCHEMA_VERSION = 2;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS alerts (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id              INTEGER,
    symbol               TEXT    NOT NULL,
    condition            TEXT    NOT NULL
                         CHECK (condition IN ('price_above', 'price_below', 'change_up', 'change_down')),
    threshold            REAL    NOT NULL,
    cooldown_minutes     INTEGER NOT NULL,
    active               INTEGER NOT NULL DEFAULT 1,
    created_at           TEXT    NOT NULL,
    last_triggered_at    TEXT,
    last_triggered_price REAL,
    last_market_time     TEXT
  );
  CREATE INDEX IF NOT EXISTS alerts_symbol ON alerts (symbol);
`;

export function toRule(row: AlertRow): AlertRule {
  return {
    id: row.id,
    userId: row.user_id ?? null,
    symbol: row.symbol,
    condition: row.condition as AlertCondition,
    threshold: row.threshold,
    cooldownMinutes: row.cooldown_minutes,
    active: row.active === 1,
    createdAt: row.created_at,
    lastTriggeredAt: row.last_triggered_at,
    lastTriggeredPrice: row.last_triggered_price,
    lastTriggeredMarketTime: row.last_market_time,
  };
}

/**
 * Alert rules stored with Node's built-in SQLite (`node:sqlite`, no native build step).
 * Pass ':memory:' for tests.
 */
export class SqliteAlertRepository implements AlertRepository {
  private readonly db: DatabaseSync;

  constructor(path: string = DEFAULT_ALERTS_DB_PATH) {
    this.db = new DatabaseSync(path);
    this.db.exec(SCHEMA);
    this.migrate();
  }

  /** Files created before accounts existed have no user_id column yet. */
  private migrate() {
    const columns = this.db.prepare('PRAGMA table_info(alerts)').all() as { name: string }[];
    if (!columns.some((c) => c.name === 'user_id')) {
      this.db.exec('ALTER TABLE alerts ADD COLUMN user_id INTEGER');
    }
    this.db.exec('CREATE INDEX IF NOT EXISTS alerts_user ON alerts (user_id)');
    this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }

  async list(filter: AlertListFilter = {}) {
    const { sql, params } = listWhere(filter);
    return (
      this.db
        .prepare(`SELECT * FROM alerts ${sql} ORDER BY id`)
        .all(...params) as unknown as AlertRow[]
    ).map(toRule);
  }

  async get(id: number) {
    const row = this.db.prepare('SELECT * FROM alerts WHERE id = ?').get(id) as unknown as
      AlertRow | undefined;
    return row ? toRule(row) : undefined;
  }

  async count({ userId }: { userId?: number } = {}) {
    const { sql, params } = listWhere({ userId });
    const row = this.db.prepare(`SELECT COUNT(*) AS n FROM alerts ${sql}`).get(...params) as {
      n: number;
    };
    return row.n;
  }

  async create(input: NewAlert, now: Date = new Date()) {
    const result = this.db
      .prepare(
        `INSERT INTO alerts (user_id, symbol, condition, threshold, cooldown_minutes, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(
        input.userId ?? null,
        input.symbol,
        input.condition,
        input.threshold,
        input.cooldownMinutes ?? DEFAULT_ALERT_COOLDOWN_MINUTES,
        now.toISOString(),
      );
    return (await this.get(Number(result.lastInsertRowid)))!;
  }

  async update(id: number, patch: UpdateAlertInput) {
    const current = await this.get(id);
    if (!current) return undefined;
    const next = { ...current, ...patch };
    const reset = needsTriggerReset(current, next);

    this.db
      .prepare(
        `UPDATE alerts SET condition = ?, threshold = ?, cooldown_minutes = ?, active = ?
         ${reset ? ', last_triggered_at = NULL, last_triggered_price = NULL, last_market_time = NULL' : ''}
         WHERE id = ?`,
      )
      .run(next.condition, next.threshold, next.cooldownMinutes, next.active ? 1 : 0, id);
    return this.get(id);
  }

  async delete(id: number) {
    return this.db.prepare('DELETE FROM alerts WHERE id = ?').run(id).changes > 0;
  }

  async deleteByUser(userId: number) {
    return Number(this.db.prepare('DELETE FROM alerts WHERE user_id = ?').run(userId).changes);
  }

  async claimUnowned(userId: number) {
    return Number(
      this.db.prepare('UPDATE alerts SET user_id = ? WHERE user_id IS NULL').run(userId).changes,
    );
  }

  async markTriggered(id: number, { at, price, marketTime }: TriggerRecord) {
    this.db
      .prepare(
        `UPDATE alerts SET last_triggered_at = ?, last_triggered_price = ?, last_market_time = ?
         WHERE id = ?`,
      )
      .run(at.toISOString(), price, marketTime, id);
  }

  async close() {
    this.db.close();
  }
}
