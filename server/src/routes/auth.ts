import { Router } from 'express';
import type { AlertRepository } from '../alerts/alertRepository.js';
import {
  clearCookie,
  hashToken,
  newToken,
  readCookie,
  safeNext,
  SESSION_COOKIE,
  setCookie,
  startSession,
} from '../auth/session.js';
import type { UserRepository } from '../auth/userRepository.js';
import type { DiscordBot } from '../discord/bot.js';
import type { DiscordOAuth } from '../discord/oauth.js';

const STATE_COOKIE = 'ssw_oauth';
const STATE_TTL_MS = 10 * 60 * 1000;

export interface AuthDeps {
  users: UserRepository;
  alerts: AlertRepository;
  /** null when DISCORD_CLIENT_ID / DISCORD_CLIENT_SECRET are not set */
  oauth: DiscordOAuth | null;
  bot: DiscordBot | null;
  /** Where the web app lives; every redirect goes back there */
  clientOrigin: string;
  now?: () => Date;
}

/**
 * Login with Discord:
 *   GET /api/auth/discord?next=/stock/NVDA → Discord's consent page
 *   GET /api/auth/discord/callback         → session cookie, back to the app
 *   POST /api/auth/logout
 */
export function authRouter({
  users,
  alerts,
  oauth,
  bot,
  clientOrigin,
  now = () => new Date(),
}: AuthDeps): Router {
  const router = Router();
  const secure = clientOrigin.startsWith('https://');
  const toApp = (path: string) => `${clientOrigin}${path}`;
  const loginError = (code: string) => toApp(`/login?error=${code}`);

  router.get('/discord', (req, res) => {
    if (!oauth) return res.redirect(loginError('unavailable'));
    // The state ties the callback to this browser (CSRF); `next` rides along in the same cookie.
    const state = newToken();
    const next = safeNext(req.query.next) ?? '';
    setCookie(res, STATE_COOKIE, `${state} ${next}`, { maxAgeMs: STATE_TTL_MS, secure });
    res.redirect(oauth.authorizeUrl(state));
  });

  router.get('/discord/callback', async (req, res) => {
    const saved = readCookie(req, STATE_COOKIE);
    clearCookie(res, STATE_COOKIE, secure);
    if (!oauth) return res.redirect(loginError('unavailable'));
    if (req.query.error) return res.redirect(loginError('cancelled'));

    const [state, next] = (saved ?? '').split(' ');
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!state || !code || req.query.state !== state) return res.redirect(loginError('state'));

    let profile;
    try {
      profile = await oauth.profileFromCode(code);
    } catch (err) {
      console.error('[auth] Discord login failed:', err);
      return res.redirect(loginError('discord'));
    }

    const at = now();
    const upserted = await users.upsertFromDiscord(profile, at);
    const created = upserted.created;
    let user = upserted.user;
    // Rules from before accounts existed belong to whoever set the app up: the first account.
    if (created && (await users.count()) === 1) {
      const claimed = await alerts.claimUnowned(user.id);
      if (claimed) console.log(`[auth] gave ${claimed} existing alert(s) to the first account`);
    }

    // Keep the "in the bot's server" part of the DM status current.
    const member = bot ? await bot.isMember(user.discordId) : undefined;
    if (member === false && user.dmStatus !== 'not_in_server') {
      user = (await users.update(user.id, {
        dmStatus: 'not_in_server',
        dmCheckedAt: at.toISOString(),
      }))!;
    } else if (member === true && user.dmStatus === 'not_in_server') {
      user = (await users.update(user.id, { dmStatus: 'unknown', dmCheckedAt: at.toISOString() }))!;
    }

    await users.pruneSessions(at);
    await startSession(res, users, user.id, { secure, now: at });
    res.redirect(toApp(created ? '/settings?welcome=1' : (safeNext(next) ?? '/')));
  });

  router.post('/logout', async (req, res) => {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await users.deleteSession(hashToken(token));
    clearCookie(res, SESSION_COOKIE, secure);
    res.status(204).end();
  });

  return router;
}
