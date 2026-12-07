import { vi } from 'vitest';
import { hashToken, newToken, SESSION_COOKIE } from '../src/auth/session.js';
import type { DiscordProfile, UserRepository } from '../src/auth/userRepository.js';
import type { DiscordBot } from '../src/discord/bot.js';
import type { DiscordOAuth } from '../src/discord/oauth.js';

export function profile(id: string, name = `user${id}`): DiscordProfile {
  return { id, username: name, globalName: null, avatar: null };
}

/** Creates (or refreshes) the account and returns a Cookie header for a live session. */
export async function login(users: UserRepository, who: DiscordProfile) {
  const { user } = await users.upsertFromDiscord(who);
  const token = newToken();
  await users.createSession(user.id, hashToken(token), new Date(Date.now() + 60 * 60_000));
  return { user, cookie: `${SESSION_COOKIE}=${token}` };
}

export function fakeOAuth(who: DiscordProfile = profile('100')) {
  return {
    authorizeUrl: vi.fn((state: string) => `https://discord.test/authorize?state=${state}`),
    profileFromCode: vi.fn(async (_code: string) => who),
  } satisfies DiscordOAuth;
}

export function fakeBot(overrides: Partial<DiscordBot> = {}) {
  return {
    sendDm: vi.fn(async () => {}),
    isMember: vi.fn(async () => true as boolean | undefined),
    ...overrides,
  } satisfies DiscordBot;
}
