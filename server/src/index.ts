import { createAlertChecker } from './alerts/alertChecker.js';
import { createAlertDelivery } from './alerts/delivery.js';
import { createDiscordNotifier } from './alerts/discordNotifier.js';
import { startAlertSchedule } from './alerts/scheduler.js';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openRepositories } from './db/index.js';
import { createDiscordHttp } from './discord/api.js';
import { createDiscordBot } from './discord/bot.js';
import { createDiscordOAuth } from './discord/oauth.js';
import { createNewsDigestFromConfig } from './news/index.js';
import { startNewsSchedule } from './news/scheduler.js';
import { createPriceService } from './services/priceService.js';
import { JsonFileShariahRepository } from './services/shariahService.js';

const config = loadConfig();

// Shared instances — the alert checker reuses `prices` so it shares the quote cache with the API.
const shariah = new JsonFileShariahRepository();
const prices = createPriceService();

// MySQL when DATABASE_URL is set (docker compose), otherwise the SQLite files in server/data.
const repos = await openRepositories(config);

// Discord: login (OAuth), the bot that sends DMs, and the shared alert channel (webhook).
const discordHttp = createDiscordHttp();
const oauth =
  config.DISCORD_CLIENT_ID && config.DISCORD_CLIENT_SECRET
    ? createDiscordOAuth(
        {
          clientId: config.DISCORD_CLIENT_ID,
          clientSecret: config.DISCORD_CLIENT_SECRET,
          // Goes through the web app's /api proxy (Vite in dev, nginx in Docker)
          redirectUri: `${config.CLIENT_ORIGIN}/api/auth/discord/callback`,
        },
        discordHttp,
      )
    : null;
const bot = config.DISCORD_BOT_TOKEN
  ? createDiscordBot(
      { token: config.DISCORD_BOT_TOKEN, guildId: config.DISCORD_GUILD_ID },
      discordHttp,
    )
  : null;
const channel = config.DISCORD_WEBHOOK_URL
  ? createDiscordNotifier(config.DISCORD_WEBHOOK_URL)
  : null;
const delivery = createAlertDelivery({ users: repos.users, bot, channel });

const alertRepo = repos.alerts;
const checker = createAlertChecker({
  repo: alertRepo,
  prices,
  delivery,
  shariah,
  appUrl: config.CLIENT_ORIGIN,
});
const schedule = startAlertSchedule(checker, config.ALERT_CHECK_CRON);

// Daily news digest — a separate job; it only shares the database and the shariah list.
const news = createNewsDigestFromConfig(config, { repo: repos.news, shariah });
const newsSchedule = startNewsSchedule(news.job, {
  expression: config.NEWS_CRON,
  timezone: config.NEWS_TIMEZONE,
  repo: repos.news, // enables catch-up when 07:00 was missed (computer asleep, server down)
});

const app = createApp({
  clientOrigin: config.CLIENT_ORIGIN,
  shariah,
  prices,
  accounts: {
    users: repos.users,
    oauth,
    bot,
    fallbackAvailable: channel !== null,
    inviteUrl: config.DISCORD_INVITE_URL ?? null,
  },
  alerts: { repo: alertRepo, checker, deliveryConfigured: delivery !== null, schedule },
});

const server = app.listen(config.PORT, () => {
  console.log(
    `[server] listening on http://localhost:${config.PORT} (CORS: ${config.CLIENT_ORIGIN}, database: ${repos.kind})`,
  );
  console.log(
    oauth
      ? '[auth] Login with Discord is on'
      : '[auth] DISCORD_CLIENT_ID/DISCORD_CLIENT_SECRET not set — nobody can log in to set alerts',
  );
  console.log(
    bot
      ? `[alerts] DMs via the Discord bot${channel ? ', shared channel as fallback' : ''}, checking on "${schedule.expression}"`
      : channel
        ? `[alerts] no bot token — alerts go to the shared channel, checking on "${schedule.expression}"`
        : '[alerts] no DISCORD_BOT_TOKEN or DISCORD_WEBHOOK_URL — alerts are saved but not sent',
  );
  if (bot && !config.DISCORD_GUILD_ID) {
    console.log('[alerts] DISCORD_GUILD_ID not set — cannot tell users they must join the server');
  }
  console.log(
    news.webhookConfigured
      ? `[news] daily digest on "${newsSchedule.expression}" (${newsSchedule.timezone}), next: ${newsSchedule.nextRun()?.toISOString() ?? '—'}` +
          `, AI: ${news.aiLabel}`
      : '[news] no Discord webhook set — daily digest is off',
  );
});

async function shutdown() {
  await schedule.stop();
  await newsSchedule.stop();
  server.close();
  await repos.close();
  process.exit(0);
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
