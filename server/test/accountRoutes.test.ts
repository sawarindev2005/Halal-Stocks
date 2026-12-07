import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertChecker } from '../src/alerts/alertChecker.js';
import { SqliteAlertRepository } from '../src/alerts/alertRepository.js';
import { SqliteUserRepository } from '../src/auth/userRepository.js';
import { createApp, type AccountDeps } from '../src/app.js';
import { DmError, type DiscordBot } from '../src/discord/bot.js';
import type { DiscordOAuth } from '../src/discord/oauth.js';
import type { PriceService } from '../src/services/priceService.js';
import type { ShariahRepository } from '../src/services/shariahService.js';
import { fakeBot, fakeOAuth, login, profile } from './authHelpers.js';

const ORIGIN = 'http://localhost:5173';
const shariah: ShariahRepository = { list: async () => [], get: async () => undefined };
const prices: PriceService = { getQuotes: vi.fn(), getHistory: vi.fn() };
const checker: AlertChecker = { runOnce: vi.fn(), lastCheck: () => null };

let alerts: SqliteAlertRepository;
let users: SqliteUserRepository;

beforeEach(() => {
  alerts = new SqliteAlertRepository(':memory:');
  users = new SqliteUserRepository(':memory:');
});
afterEach(async () => {
  await alerts.close();
  await users.close();
});

function app(
  overrides: Partial<Omit<AccountDeps, 'oauth' | 'bot'>> & {
    oauth?: DiscordOAuth | null;
    bot?: DiscordBot | null;
  } = {},
) {
  return createApp({
    clientOrigin: ORIGIN,
    shariah,
    prices,
    accounts: {
      users,
      oauth: fakeOAuth(),
      bot: null,
      fallbackAvailable: false,
      inviteUrl: null,
      ...overrides,
    },
    alerts: { repo: alerts, checker, deliveryConfigured: true },
  });
}

/** Cookies a response sets, as name → value. */
function cookiesOf(res: request.Response): Record<string, string> {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return Object.fromEntries(
    (raw ?? []).map((c) => {
      const [pair] = c.split(';');
      const eq = pair!.indexOf('=');
      return [pair!.slice(0, eq), decodeURIComponent(pair!.slice(eq + 1))];
    }),
  );
}

/** Runs the whole login: /discord → (Discord) → /callback. Returns the callback response. */
async function doLogin(server: ReturnType<typeof app>, next = '') {
  const start = await request(server).get(`/api/auth/discord${next ? `?next=${next}` : ''}`);
  const state = new URL(start.headers.location!).searchParams.get('state')!;
  const stateCookie = `ssw_oauth=${encodeURIComponent(cookiesOf(start).ssw_oauth!)}`;
  return request(server)
    .get(`/api/auth/discord/callback?code=abc&state=${state}`)
    .set('Cookie', stateCookie);
}

describe('Login with Discord', () => {
  it('redirects to Discord with a state that is also stored in a cookie', async () => {
    const res = await request(app()).get('/api/auth/discord');
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^https:\/\/discord\.test\/authorize\?state=/);
    const state = new URL(res.headers.location!).searchParams.get('state');
    expect(cookiesOf(res).ssw_oauth).toBe(`${state} `);
    expect(res.headers['set-cookie']![0]).toMatch(/HttpOnly; SameSite=Lax/);
  });

  it('creates the account, starts a session and sends a new user to settings', async () => {
    const server = app();
    const res = await doLogin(server);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`${ORIGIN}/settings?welcome=1`);
    const session = cookiesOf(res).ssw_session;
    expect(session).toBeTruthy();

    const me = await request(server).get('/api/me').set('Cookie', `ssw_session=${session}`);
    expect(me.body.user).toMatchObject({ username: 'user100', dmStatus: 'unknown' });
  });

  it('sends a returning user to the page they came from', async () => {
    const server = app();
    await doLogin(server);
    const res = await doLogin(server, encodeURIComponent('/stock/NVDA'));
    expect(res.headers.location).toBe(`${ORIGIN}/stock/NVDA`);
  });

  it('ignores a `next` that leaves the site', async () => {
    const server = app();
    await doLogin(server);
    const res = await doLogin(server, encodeURIComponent('//evil.test'));
    expect(res.headers.location).toBe(`${ORIGIN}/`);
  });

  it('gives alerts from before accounts to the first account only', async () => {
    await alerts.create({ symbol: 'NVDA', condition: 'price_below', threshold: 1 });
    const server = app();
    await doLogin(server);
    const [rule] = await alerts.list({});
    expect(rule!.userId).toBe(1);

    await alerts.create({ symbol: 'AAPL', condition: 'price_below', threshold: 1 });
    await doLogin(app({ oauth: fakeOAuth(profile('200')) }));
    expect((await alerts.list({ userId: 2 })).length).toBe(0);
  });

  it('rejects a callback whose state does not match', async () => {
    const res = await request(app())
      .get('/api/auth/discord/callback?code=abc&state=forged')
      .set('Cookie', 'ssw_oauth=real%20');
    expect(res.headers.location).toBe(`${ORIGIN}/login?error=state`);
    expect(cookiesOf(res).ssw_session).toBeUndefined();
  });

  it('reports a cancelled consent and a Discord failure', async () => {
    const cancelled = await request(app()).get('/api/auth/discord/callback?error=access_denied');
    expect(cancelled.headers.location).toBe(`${ORIGIN}/login?error=cancelled`);

    const oauth = fakeOAuth();
    oauth.profileFromCode.mockRejectedValue(new Error('invalid_grant'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await doLogin(app({ oauth }));
    expect(failed.headers.location).toBe(`${ORIGIN}/login?error=discord`);
  });

  it('sends people back to the login page when login is not configured', async () => {
    const res = await request(app({ oauth: null })).get('/api/auth/discord');
    expect(res.headers.location).toBe(`${ORIGIN}/login?error=unavailable`);
  });

  it('marks the user as not in the server when the bot cannot find them', async () => {
    const bot = fakeBot({ isMember: vi.fn(async () => false) });
    const res = await doLogin(app({ bot }));
    const session = cookiesOf(res).ssw_session;
    const me = await request(app({ bot })).get('/api/me').set('Cookie', `ssw_session=${session}`);
    expect(me.body.user.dmStatus).toBe('not_in_server');
  });

  it('logs out by deleting the session', async () => {
    const { cookie } = await login(users, profile('100'));
    expect((await request(app()).post('/api/auth/logout').set('Cookie', cookie)).status).toBe(204);
    const me = await request(app()).get('/api/me').set('Cookie', cookie);
    expect(me.body.user).toBeNull();
  });
});

describe('/api/me', () => {
  it('answers logged-out visitors with user: null and what the server supports', async () => {
    const res = await request(
      app({ bot: fakeBot(), fallbackAvailable: true, inviteUrl: 'https://discord.gg/x' }),
    ).get('/api/me');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: null,
      auth: {
        loginAvailable: true,
        botConfigured: true,
        fallbackAvailable: true,
        inviteUrl: 'https://discord.gg/x',
      },
    });
  });

  it('returns the profile with its alert count', async () => {
    const { user, cookie } = await login(users, {
      id: '100',
      username: 'somchai',
      globalName: 'Somchai',
      avatar: 'abc',
    });
    await alerts.create({
      symbol: 'NVDA',
      condition: 'price_below',
      threshold: 1,
      userId: user.id,
    });
    const res = await request(app()).get('/api/me').set('Cookie', cookie);
    expect(res.body.user).toMatchObject({
      id: user.id,
      username: 'somchai',
      displayName: 'Somchai',
      avatarUrl: 'https://cdn.discordapp.com/avatars/100/abc.png?size=64',
      dmFallback: false,
      alertCount: 1,
    });
  });

  it('updates the fallback setting and validates the body', async () => {
    const { cookie } = await login(users, profile('100'));
    const res = await request(app())
      .patch('/api/me')
      .set('Cookie', cookie)
      .send({ dmFallback: true });
    expect(res.body.user.dmFallback).toBe(true);
    const bad = await request(app()).patch('/api/me').set('Cookie', cookie).send({ admin: true });
    expect(bad.status).toBe(400);
    expect((await request(app()).patch('/api/me').send({ dmFallback: true })).status).toBe(401);
  });

  describe('POST /api/me/dm-test', () => {
    it('records ok when the DM arrives', async () => {
      const bot = fakeBot();
      const { user, cookie } = await login(users, profile('100'));
      const res = await request(app({ bot })).post('/api/me/dm-test').set('Cookie', cookie);
      expect(res.body).toMatchObject({ ok: true, dmStatus: 'ok' });
      expect(bot.sendDm).toHaveBeenCalledWith('100', expect.any(Object));
      expect((await users.get(user.id))!.dmStatus).toBe('ok');
    });

    it('records why the DM did not arrive', async () => {
      const bot = fakeBot({
        sendDm: vi.fn().mockRejectedValue(new DmError('closed', 'dm_closed')),
      });
      const { user, cookie } = await login(users, profile('100'));
      const res = await request(app({ bot })).post('/api/me/dm-test').set('Cookie', cookie);
      expect(res.body).toMatchObject({ ok: false, dmStatus: 'dm_closed' });
      expect((await users.get(user.id))!.dmStatus).toBe('dm_closed');
    });

    it('answers 502 for other Discord failures and 409 without a bot', async () => {
      const { cookie } = await login(users, profile('100'));
      const bot = fakeBot({ sendDm: vi.fn().mockRejectedValue(new DmError('boom', 'error')) });
      const failed = await request(app({ bot })).post('/api/me/dm-test').set('Cookie', cookie);
      expect(failed.status).toBe(502);
      const none = await request(app()).post('/api/me/dm-test').set('Cookie', cookie);
      expect(none.status).toBe(409);
      expect(none.body.error.code).toBe('BOT_NOT_CONFIGURED');
    });
  });

  it("deletes the account with its alerts and sessions, but not other people's", async () => {
    const a = await login(users, profile('100'));
    const b = await login(users, profile('200'));
    await alerts.create({
      symbol: 'NVDA',
      condition: 'price_below',
      threshold: 1,
      userId: a.user.id,
    });
    await alerts.create({
      symbol: 'NVDA',
      condition: 'price_below',
      threshold: 1,
      userId: b.user.id,
    });

    expect((await request(app()).delete('/api/me').set('Cookie', a.cookie)).status).toBe(204);

    expect(await users.get(a.user.id)).toBeUndefined();
    expect((await request(app()).get('/api/me').set('Cookie', a.cookie)).body.user).toBeNull();
    expect(await alerts.count({ userId: a.user.id })).toBe(0);
    expect(await alerts.count({ userId: b.user.id })).toBe(1);
  });
});
