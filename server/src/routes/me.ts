import { Router } from 'express';
import type { DmTestResponse, Me, MeResponse } from '@shared/types';
import type { AlertRepository } from '../alerts/alertRepository.js';
import { buildDmTestMessage } from '../alerts/discordNotifier.js';
import { clearCookie, currentUser, requireUser, SESSION_COOKIE, userOf } from '../auth/session.js';
import type { User, UserRepository } from '../auth/userRepository.js';
import { DmError, type DiscordBot } from '../discord/bot.js';
import { avatarUrl } from '../discord/oauth.js';
import { HttpError } from '../lib/errors.js';
import { updateMeSchema } from '../schemas.js';

export interface MeDeps {
  users: UserRepository;
  alerts: AlertRepository;
  bot: DiscordBot | null;
  loginAvailable: boolean;
  fallbackAvailable: boolean;
  inviteUrl: string | null;
  clientOrigin: string;
  now?: () => Date;
}

async function toMe(user: User, alerts: AlertRepository): Promise<Me> {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: avatarUrl(user.discordId, user.avatar),
    createdAt: user.createdAt,
    dmFallback: user.dmFallback,
    dmStatus: user.dmStatus,
    dmCheckedAt: user.dmCheckedAt,
    alertCount: await alerts.count({ userId: user.id }),
  };
}

/** The logged-in account: profile, DM settings, test DM, account deletion. */
export function meRouter({
  users,
  alerts,
  bot,
  loginAvailable,
  fallbackAvailable,
  inviteUrl,
  clientOrigin,
  now = () => new Date(),
}: MeDeps): Router {
  const router = Router();
  const auth = { loginAvailable, botConfigured: bot !== null, fallbackAvailable, inviteUrl };

  /** Answers 200 with `user: null` when logged out, so the app can render either way. */
  router.get('/', async (_req, res) => {
    const user = currentUser(res);
    const body: MeResponse = { user: user ? await toMe(user, alerts) : null, auth };
    res.json(body);
  });

  router.patch('/', requireUser, async (req, res) => {
    const patch = updateMeSchema.parse(req.body);
    const user = (await users.update(userOf(res).id, patch))!;
    const body: MeResponse = { user: await toMe(user, alerts), auth };
    res.json(body);
  });

  /** Sends a test DM and records whether it arrived. */
  router.post('/dm-test', requireUser, async (_req, res) => {
    if (!bot) {
      throw new HttpError(409, 'BOT_NOT_CONFIGURED', 'DISCORD_BOT_TOKEN is not set on the server');
    }
    const user = userOf(res);
    const checkedAt = now().toISOString();
    try {
      await bot.sendDm(user.discordId, buildDmTestMessage(now()));
      await users.update(user.id, { dmStatus: 'ok', dmCheckedAt: checkedAt });
      const body: DmTestResponse = { ok: true, dmStatus: 'ok', dmCheckedAt: checkedAt };
      res.json(body);
    } catch (err) {
      if (err instanceof DmError && err.status !== 'error') {
        await users.update(user.id, { dmStatus: err.status, dmCheckedAt: checkedAt });
        const body: DmTestResponse = { ok: false, dmStatus: err.status, dmCheckedAt: checkedAt };
        return res.json(body);
      }
      throw new HttpError(
        502,
        'DISCORD_ERROR',
        err instanceof Error ? err.message : 'Could not reach Discord',
      );
    }
  });

  /** Deletes the account, its alerts and sessions. */
  router.delete('/', requireUser, async (_req, res) => {
    const user = userOf(res);
    await alerts.deleteByUser(user.id);
    await users.delete(user.id);
    clearCookie(res, SESSION_COOKIE, clientOrigin.startsWith('https://'));
    res.status(204).end();
  });

  return router;
}
