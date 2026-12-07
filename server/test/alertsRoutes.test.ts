import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertCheckSummary, Stock } from '@shared/types';
import type { AlertChecker } from '../src/alerts/alertChecker.js';
import { SqliteAlertRepository } from '../src/alerts/alertRepository.js';
import { SqliteUserRepository } from '../src/auth/userRepository.js';
import { createApp } from '../src/app.js';
import type { PriceService } from '../src/services/priceService.js';
import type { ShariahRepository } from '../src/services/shariahService.js';
import { login, profile } from './authHelpers.js';

const STOCKS: Stock[] = [
  {
    symbol: 'NVDA',
    name: 'NVIDIA',
    market: 'US',
    sector: 'Technology',
    screenedBy: 'Test',
    updatedAt: '2026-01-01',
  },
];

const shariah: ShariahRepository = {
  list: async () => STOCKS,
  get: async (symbol) => STOCKS.find((s) => s.symbol === symbol),
};

const prices: PriceService = { getQuotes: vi.fn(), getHistory: vi.fn() };

const SUMMARY: AlertCheckSummary = {
  startedAt: '2026-10-19T15:00:00.000Z',
  finishedAt: '2026-10-19T15:00:01.000Z',
  checked: 1,
  triggered: 1,
  skippedReason: null,
  errors: [],
};

let repo: SqliteAlertRepository;
let users: SqliteUserRepository;
let checker: AlertChecker & { runOnce: ReturnType<typeof vi.fn> };
let me: { id: number; cookie: string };
let other: { id: number; cookie: string };

function app({ delivery = true } = {}) {
  return createApp({
    clientOrigin: 'http://localhost:5173',
    shariah,
    prices,
    accounts: { users, oauth: null, bot: null, fallbackAvailable: false, inviteUrl: null },
    alerts: {
      repo,
      checker,
      deliveryConfigured: delivery,
      schedule: {
        expression: '*/5 * * * *',
        nextRun: () => new Date('2026-10-19T15:05:00.000Z'),
      },
    },
  });
}

beforeEach(async () => {
  repo = new SqliteAlertRepository(':memory:');
  users = new SqliteUserRepository(':memory:');
  checker = { runOnce: vi.fn(async () => SUMMARY), lastCheck: () => null };
  const a = await login(users, profile('100'));
  const b = await login(users, profile('200'));
  me = { id: a.user.id, cookie: a.cookie };
  other = { id: b.user.id, cookie: b.cookie };
});
afterEach(async () => {
  await repo.close();
  await users.close();
});

/** Requests as the logged-in user `me`. */
const as = (who = me) => ({
  get: (url: string) => request(app()).get(url).set('Cookie', who.cookie),
  post: (url: string) => request(app()).post(url).set('Cookie', who.cookie),
  patch: (url: string) => request(app()).patch(url).set('Cookie', who.cookie),
  delete: (url: string) => request(app()).delete(url).set('Cookie', who.cookie),
});

const create = (body: object) => as().post('/api/alerts').send(body);

describe('login required', () => {
  it.each([
    ['get', '/api/alerts'],
    ['post', '/api/alerts'],
    ['get', '/api/alerts/status'],
    ['post', '/api/alerts/check'],
    ['patch', '/api/alerts/1'],
    ['delete', '/api/alerts/1'],
  ] as const)('%s %s answers 401 without a session', async (method, url) => {
    const res = await request(app())[method](url);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('treats an unknown session cookie as logged out', async () => {
    const res = await request(app()).get('/api/alerts').set('Cookie', 'ssw_session=nope');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/alerts', () => {
  it('creates a rule owned by the user, with the default cooldown', async () => {
    const res = await create({ symbol: 'nvda', condition: 'price_below', threshold: 200 });
    expect(res.status).toBe(201);
    expect(res.body.alert).toMatchObject({
      id: 1,
      userId: me.id,
      symbol: 'NVDA',
      condition: 'price_below',
      threshold: 200,
      cooldownMinutes: 1440,
      active: true,
    });
  });

  it('rejects a symbol that is not in the Shariah list', async () => {
    const res = await create({ symbol: 'TSLA', condition: 'price_below', threshold: 200 });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('UNKNOWN_SYMBOL');
  });

  it.each([
    [{ symbol: 'NVDA', condition: 'price_below', threshold: 0 }, 'threshold'],
    [{ symbol: 'NVDA', condition: 'price_below', threshold: '200' }, 'threshold'],
    [{ symbol: 'NVDA', condition: 'cross_ma', threshold: 200 }, 'condition'],
    [{ symbol: 'NVDA', condition: 'change_down', threshold: 150 }, 'threshold'],
    [
      { symbol: 'NVDA', condition: 'price_below', threshold: 1, cooldownMinutes: 0 },
      'cooldownMinutes',
    ],
  ])('validates %o', async (body, path) => {
    const res = await create(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toContain(path);
  });

  it('rejects unknown fields, including userId', async () => {
    const res = await create({ symbol: 'NVDA', condition: 'price_below', threshold: 1, userId: 2 });
    expect(res.status).toBe(400);
  });

  it('answers malformed JSON with a readable 400', async () => {
    const res = await as()
      .post('/api/alerts')
      .set('Content-Type', 'application/json')
      .send('{"symbol":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

describe('GET /api/alerts', () => {
  it("lists only the user's rules, optionally for one symbol", async () => {
    await repo.create({ symbol: 'NVDA', condition: 'price_below', threshold: 200, userId: me.id });
    await repo.create({ symbol: 'AAPL', condition: 'price_above', threshold: 300, userId: me.id });
    await repo.create({ symbol: 'NVDA', condition: 'price_above', threshold: 1, userId: other.id });

    expect((await as().get('/api/alerts')).body.alerts).toHaveLength(2);
    const res = await as().get('/api/alerts?symbol=nvda');
    expect(res.body.alerts.map((a: { symbol: string }) => a.symbol)).toEqual(['NVDA']);
    expect((await as(other).get('/api/alerts')).body.alerts).toHaveLength(1);
  });
});

describe('PATCH /api/alerts/:id', () => {
  const mine = () =>
    repo.create({ symbol: 'NVDA', condition: 'price_below', threshold: 200, userId: me.id });

  it('updates a rule', async () => {
    const { id } = await mine();
    const res = await as().patch(`/api/alerts/${id}`).send({ active: false });
    expect(res.status).toBe(200);
    expect(res.body.alert.active).toBe(false);
  });

  it("answers 404 for someone else's rule and leaves it alone", async () => {
    const { id } = await mine();
    const res = await as(other).patch(`/api/alerts/${id}`).send({ active: false });
    expect(res.status).toBe(404);
    expect((await repo.get(id))!.active).toBe(true);
  });

  it('checks the merged rule (threshold over 100% on a change_down rule)', async () => {
    const { id } = await repo.create({
      symbol: 'NVDA',
      condition: 'change_down',
      threshold: 5,
      userId: me.id,
    });
    const res = await as().patch(`/api/alerts/${id}`).send({ threshold: 120 });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('threshold');
  });

  it('requires at least one field', async () => {
    const { id } = await mine();
    expect((await as().patch(`/api/alerts/${id}`).send({})).status).toBe(400);
  });

  it('returns 404 for a missing rule and 400 for a bad id', async () => {
    const missing = await as().patch('/api/alerts/99').send({ active: false });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('ALERT_NOT_FOUND');
    expect((await as().patch('/api/alerts/abc').send({ active: false })).status).toBe(400);
  });
});

describe('DELETE /api/alerts/:id', () => {
  it('deletes a rule, then 404s', async () => {
    const { id } = await repo.create({
      symbol: 'NVDA',
      condition: 'price_below',
      threshold: 200,
      userId: me.id,
    });
    expect((await as(other).delete(`/api/alerts/${id}`)).status).toBe(404);
    expect((await as().delete(`/api/alerts/${id}`)).status).toBe(204);
    expect((await as().delete(`/api/alerts/${id}`)).status).toBe(404);
  });
});

describe('GET /api/alerts/status', () => {
  it('reports delivery, schedule and only the errors for own rules', async () => {
    const own = await repo.create({
      symbol: 'NVDA',
      condition: 'price_below',
      threshold: 200,
      userId: me.id,
    });
    checker.lastCheck = () => ({
      ...SUMMARY,
      errors: [
        { symbol: 'NVDA', alertId: own.id, message: 'DM closed' },
        { symbol: 'NVDA', alertId: 999, message: 'someone else' },
        { symbol: 'NVDA', message: 'quote failed' },
        { symbol: 'MSFT', message: 'quote failed' },
      ],
    });

    const res = await as().get('/api/alerts/status');
    expect(res.body).toEqual({
      deliveryConfigured: true,
      schedule: '*/5 * * * *',
      nextCheckAt: '2026-10-19T15:05:00.000Z',
      lastCheckAt: SUMMARY.finishedAt,
      lastErrors: [
        { symbol: 'NVDA', alertId: own.id, message: 'DM closed' },
        { symbol: 'NVDA', message: 'quote failed' },
      ],
    });
  });

  it('reports when delivery is not configured', async () => {
    const res = await request(app({ delivery: false }))
      .get('/api/alerts/status')
      .set('Cookie', me.cookie);
    expect(res.body.deliveryConfigured).toBe(false);
    expect(res.body.lastCheckAt).toBeNull();
  });
});

describe('POST /api/alerts/check', () => {
  it("runs the checker for the user's rules and returns its summary", async () => {
    const res = await as().post('/api/alerts/check');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(SUMMARY);
    expect(checker.runOnce).toHaveBeenCalledWith({ userId: me.id });
  });

  it('returns 409 when Discord delivery is not configured', async () => {
    const res = await request(app({ delivery: false }))
      .post('/api/alerts/check')
      .set('Cookie', me.cookie);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DELIVERY_NOT_CONFIGURED');
  });
});
