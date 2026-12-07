import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlertRule } from '@shared/types';
import { createAlertDelivery } from '../src/alerts/delivery.js';
import type { DiscordMessage, Notifier } from '../src/alerts/discordNotifier.js';
import { safeNext } from '../src/auth/session.js';
import { SqliteUserRepository } from '../src/auth/userRepository.js';
import { DiscordApiError, type DiscordHttp } from '../src/discord/api.js';
import { createDiscordBot, DmError } from '../src/discord/bot.js';
import { fakeBot, profile } from './authHelpers.js';

const NOW = new Date('2026-10-19T15:00:00.000Z');
const MESSAGE: DiscordMessage = { embeds: [{ title: 'NVDA ราคาต่ำกว่า 200.00' }] };

function rule(userId: number | null): AlertRule {
  return {
    id: 1,
    userId,
    symbol: 'NVDA',
    condition: 'price_below',
    threshold: 200,
    cooldownMinutes: 60,
    active: true,
    createdAt: NOW.toISOString(),
    lastTriggeredAt: null,
    lastTriggeredPrice: null,
    lastTriggeredMarketTime: null,
  };
}

const fakeChannel = () => ({ send: vi.fn(async (_m: DiscordMessage) => {}) }) satisfies Notifier;

describe('createAlertDelivery', () => {
  let users: SqliteUserRepository;
  let ownerId: number;
  beforeEach(async () => {
    users = new SqliteUserRepository(':memory:');
    ownerId = (await users.upsertFromDiscord(profile('100', 'somchai'))).user.id;
  });
  afterEach(() => users.close());

  it('is null when there is neither a bot nor a channel', () => {
    expect(createAlertDelivery({ users, bot: null, channel: null })).toBeNull();
  });

  it("DMs the rule's owner and records that DMs work", async () => {
    const bot = fakeBot();
    const delivery = createAlertDelivery({ users, bot, channel: null, now: () => NOW })!;
    await delivery.deliver(rule(ownerId), MESSAGE);
    expect(bot.sendDm).toHaveBeenCalledWith('100', MESSAGE);
    expect(await users.get(ownerId)).toMatchObject({
      dmStatus: 'ok',
      dmCheckedAt: NOW.toISOString(),
    });
  });

  it('records a closed DM and throws when the owner did not opt into the channel', async () => {
    const bot = fakeBot({ sendDm: vi.fn().mockRejectedValue(new DmError('x', 'dm_closed')) });
    const channel = fakeChannel();
    const delivery = createAlertDelivery({ users, bot, channel })!;
    await expect(delivery.deliver(rule(ownerId), MESSAGE)).rejects.toThrow(DmError);
    expect(channel.send).not.toHaveBeenCalled();
    expect((await users.get(ownerId))!.dmStatus).toBe('dm_closed');
  });

  it('falls back to the shared channel with a mention when the owner opted in', async () => {
    await users.update(ownerId, { dmFallback: true });
    const bot = fakeBot({ sendDm: vi.fn().mockRejectedValue(new DmError('x', 'not_in_server')) });
    const channel = fakeChannel();
    await createAlertDelivery({ users, bot, channel })!.deliver(rule(ownerId), MESSAGE);
    expect(channel.send).toHaveBeenCalledWith({
      ...MESSAGE,
      content: '<@100> แจ้งเตือนของ somchai',
      allowed_mentions: { users: ['100'] },
    });
    expect((await users.get(ownerId))!.dmStatus).toBe('not_in_server');
  });

  it('keeps the DM status on errors that say nothing about the user', async () => {
    await users.update(ownerId, { dmStatus: 'ok' });
    const bot = fakeBot({ sendDm: vi.fn().mockRejectedValue(new DmError('timeout', 'error')) });
    await expect(
      createAlertDelivery({ users, bot, channel: null })!.deliver(rule(ownerId), MESSAGE),
    ).rejects.toThrow('timeout');
    expect((await users.get(ownerId))!.dmStatus).toBe('ok');
  });

  it('posts to the channel when there is no bot, and for rules without an owner', async () => {
    const channel = fakeChannel();
    const delivery = createAlertDelivery({ users, bot: null, channel })!;
    await delivery.deliver(rule(ownerId), MESSAGE);
    await delivery.deliver(rule(null), MESSAGE);
    expect(channel.send.mock.calls[0]![0].content).toBe('<@100> แจ้งเตือนของ somchai');
    expect(channel.send.mock.calls[1]![0]).toEqual(MESSAGE);
  });

  it('cannot deliver an ownerless rule without a channel', async () => {
    const delivery = createAlertDelivery({ users, bot: fakeBot(), channel: null })!;
    await expect(delivery.deliver(rule(null), MESSAGE)).rejects.toThrow(/no owner/);
  });
});

describe('createDiscordBot', () => {
  function fakeHttp(handler: (path: string) => unknown) {
    return {
      request: vi.fn(async (path: string) => handler(path)),
    } as unknown as DiscordHttp & { request: ReturnType<typeof vi.fn> };
  }

  it('opens the DM channel once and posts without pinging anyone', async () => {
    const http = fakeHttp((path) => (path === '/users/@me/channels' ? { id: '555' } : {}));
    const bot = createDiscordBot({ token: 't' }, http);
    await bot.sendDm('100', MESSAGE);
    await bot.sendDm('100', MESSAGE);
    const paths = http.request.mock.calls.map((c) => c[0]);
    expect(paths).toEqual([
      '/users/@me/channels',
      '/channels/555/messages',
      '/channels/555/messages',
    ]);
    expect(http.request.mock.calls[1]![1]).toMatchObject({
      authorization: 'Bot t',
      json: { allowed_mentions: { parse: [] } },
    });
  });

  it.each([
    [{ status: 404, code: 10007 }, 'not_in_server'],
    [{ status: 200, code: 0 }, 'dm_closed'],
  ])('maps "cannot DM" to a reason (member lookup %o → %s)', async (member, expected) => {
    const http = fakeHttp((path) => {
      if (path === '/users/@me/channels') return { id: '555' };
      if (path.startsWith('/guilds/')) {
        if (member.code) throw new DiscordApiError('Unknown Member', member.status, member.code);
        return {};
      }
      throw new DiscordApiError('Cannot send messages to this user', 403, 50007);
    });
    const bot = createDiscordBot({ token: 't', guildId: '9' }, http);
    await expect(bot.sendDm('100', MESSAGE)).rejects.toMatchObject({ status: expected });
  });

  it('reports other failures as a plain error', async () => {
    const http = fakeHttp(() => {
      throw new DiscordApiError('Service unavailable', 503);
    });
    const bot = createDiscordBot({ token: 't' }, http);
    await expect(bot.sendDm('100', MESSAGE)).rejects.toMatchObject({
      status: 'error',
      message: 'Service unavailable',
    });
  });

  it('cannot check membership without a server id', async () => {
    const http = fakeHttp(() => ({}));
    expect(await createDiscordBot({ token: 't' }, http).isMember('100')).toBeUndefined();
    expect(http.request).not.toHaveBeenCalled();
  });
});

describe('SqliteUserRepository', () => {
  let users: SqliteUserRepository;
  beforeEach(() => {
    users = new SqliteUserRepository(':memory:');
  });
  afterEach(() => users.close());

  it('creates once, then refreshes name and avatar', async () => {
    const first = await users.upsertFromDiscord(profile('100', 'old'));
    const again = await users.upsertFromDiscord({
      id: '100',
      username: 'new',
      globalName: 'New Name',
      avatar: 'abc',
    });
    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    expect(again.user).toMatchObject({
      id: first.user.id,
      username: 'new',
      displayName: 'New Name',
      avatar: 'abc',
    });
    expect(await users.count()).toBe(1);
  });

  it('finds live sessions only, and prunes expired ones', async () => {
    const { user } = await users.upsertFromDiscord(profile('100'));
    await users.createSession(user.id, 'live', new Date(NOW.getTime() + 1000), NOW);
    await users.createSession(user.id, 'old', new Date(NOW.getTime() - 1000), NOW);

    expect((await users.findSession('live', NOW))!.id).toBe(user.id);
    expect(await users.findSession('old', NOW)).toBeUndefined();
    expect(await users.pruneSessions(NOW)).toBe(1);

    await users.deleteSession('live');
    expect(await users.findSession('live', NOW)).toBeUndefined();
  });
});

describe('safeNext', () => {
  it.each([
    ['/stock/NVDA', '/stock/NVDA'],
    ['/', '/'],
    ['//evil.test', undefined],
    ['/\\evil.test', undefined],
    ['https://evil.test', undefined],
    ['/api/me', undefined],
    [42, undefined],
  ])('%s → %s', (raw, expected) => {
    expect(safeNext(raw)).toBe(expected);
  });
});
