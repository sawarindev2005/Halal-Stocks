import cors from 'cors';
import express, { type Express } from 'express';
import { loadUser } from './auth/session.js';
import type { UserRepository } from './auth/userRepository.js';
import type { DiscordBot } from './discord/bot.js';
import type { DiscordOAuth } from './discord/oauth.js';
import { errorHandler, notFoundHandler } from './lib/errors.js';
import { alertsRouter, type AlertsDeps } from './routes/alerts.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { historyRouter } from './routes/history.js';
import { meRouter } from './routes/me.js';
import { quotesRouter } from './routes/quotes.js';
import { stocksRouter } from './routes/stocks.js';
import type { PriceService } from './services/priceService.js';
import type { ShariahRepository } from './services/shariahService.js';

export interface AccountDeps {
  users: UserRepository;
  /** null when Login with Discord is not configured */
  oauth: DiscordOAuth | null;
  /** null when DISCORD_BOT_TOKEN is not set */
  bot: DiscordBot | null;
  /** The shared alert channel exists, so users can opt into it as a DM fallback */
  fallbackAvailable: boolean;
  inviteUrl: string | null;
  now?: () => Date;
}

export interface AppDeps {
  clientOrigin: string;
  shariah: ShariahRepository;
  prices: PriceService;
  /**
   * Accounts and price alerts go together (alerts belong to users). The /api/auth, /api/me
   * and /api/alerts routes are only mounted when both are provided.
   */
  accounts?: AccountDeps;
  alerts?: Omit<AlertsDeps, 'shariah'>;
}

export function createApp({ clientOrigin, shariah, prices, accounts, alerts }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  // credentials: the session cookie, when the client is served from another origin
  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json());

  app.use('/api/health', healthRouter());
  app.use('/api/stocks', stocksRouter(shariah));
  app.use('/api/quotes', quotesRouter(prices));
  app.use('/api/history', historyRouter(prices));

  if (accounts && alerts) {
    const { users, oauth, bot, fallbackAvailable, inviteUrl, now } = accounts;
    const accountRoutes = express.Router();
    accountRoutes.use(loadUser(users, now));
    accountRoutes.use(
      '/auth',
      authRouter({ users, alerts: alerts.repo, oauth, bot, clientOrigin, now }),
    );
    accountRoutes.use(
      '/me',
      meRouter({
        users,
        alerts: alerts.repo,
        bot,
        loginAvailable: oauth !== null,
        fallbackAvailable,
        inviteUrl,
        clientOrigin,
        now,
      }),
    );
    accountRoutes.use('/alerts', alertsRouter({ ...alerts, shariah }));
    app.use('/api', accountRoutes);
  } else if (accounts || alerts) {
    throw new Error('createApp: accounts and alerts must be provided together');
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
