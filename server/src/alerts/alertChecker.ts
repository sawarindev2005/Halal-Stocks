import { isConditionMet } from '@shared/alerts';
import type { AlertCheckSummary, AlertRule, Quote } from '@shared/types';
import { errorMessage } from '../lib/errors.js';
import type { PriceService } from '../services/priceService.js';
import type { ShariahRepository } from '../services/shariahService.js';
import type { AlertRepository } from './alertRepository.js';
import type { AlertDelivery } from './delivery.js';
import { buildAlertMessage } from './discordNotifier.js';

export { isConditionMet };

/**
 * Whether `rule` should notify now. Besides the condition itself:
 * - the cooldown since the last notification must have passed, and
 * - the quote must be newer than the one that last triggered it — otherwise a closed
 *   market (same stale price all weekend) would re-alert every time the cooldown ends.
 */
export function shouldTrigger(rule: AlertRule, quote: Quote, now: Date): boolean {
  if (!rule.active || !isConditionMet(rule, quote)) return false;

  if (rule.lastTriggeredAt) {
    const elapsedMs = now.getTime() - new Date(rule.lastTriggeredAt).getTime();
    if (elapsedMs < rule.cooldownMinutes * 60_000) return false;
  }

  if (rule.lastTriggeredMarketTime && quote.marketTime) {
    if (new Date(quote.marketTime) <= new Date(rule.lastTriggeredMarketTime)) return false;
  }

  return true;
}

export const NO_DELIVERY_REASON =
  'Discord delivery is not configured (set DISCORD_BOT_TOKEN or DISCORD_WEBHOOK_URL)';

export interface AlertCheckerDeps {
  repo: AlertRepository;
  prices: PriceService;
  /** null when neither a bot nor a shared channel is configured — checks are then skipped */
  delivery: AlertDelivery | null;
  shariah?: ShariahRepository;
  /** Base URL of the web app, used for links in messages */
  appUrl?: string;
  now?: () => Date;
}

export interface AlertChecker {
  /**
   * One pass over every active rule, or only one user's ("check now" on the alerts page).
   * Never rejects; problems are reported in the summary.
   */
  runOnce(opts?: { userId?: number }): Promise<AlertCheckSummary>;
  /** Summary of the last full pass */
  lastCheck(): AlertCheckSummary | null;
}

export function createAlertChecker({
  repo,
  prices,
  delivery,
  shariah,
  appUrl,
  now = () => new Date(),
}: AlertCheckerDeps): AlertChecker {
  let last: AlertCheckSummary | null = null;
  let fullPass: Promise<AlertCheckSummary> | null = null;
  // Passes run one after another, so a rule is never evaluated by two passes at once
  // (which could send the same alert twice).
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue(fn: () => Promise<AlertCheckSummary>): Promise<AlertCheckSummary> {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  }

  async function check(userId?: number): Promise<AlertCheckSummary> {
    const startedAt = now();
    const summary: AlertCheckSummary = {
      startedAt: startedAt.toISOString(),
      finishedAt: startedAt.toISOString(),
      checked: 0,
      triggered: 0,
      skippedReason: null,
      errors: [],
    };

    try {
      await evaluate(summary, userId);
    } catch (err) {
      // e.g. the database is unreadable — report it rather than crash the scheduler
      summary.errors.push({ symbol: '*', message: errorMessage(err) });
    }

    summary.finishedAt = now().toISOString();
    if (userId === undefined) last = summary;
    return summary;
  }

  async function evaluate(summary: AlertCheckSummary, userId?: number): Promise<void> {
    const rules = await repo.list({ activeOnly: true, userId });
    if (!delivery) {
      summary.skippedReason = NO_DELIVERY_REASON;
      return;
    }
    if (rules.length === 0) return;

    const symbols = [...new Set(rules.map((r) => r.symbol))];
    const quotes = new Map<string, Quote>();
    for (const result of await prices.getQuotes(symbols)) {
      if (result.ok) quotes.set(result.symbol, result.quote);
      else summary.errors.push({ symbol: result.symbol, message: result.error });
    }

    // Sequential on purpose: keeps us well inside Discord's rate limits.
    for (const rule of rules) {
      const quote = quotes.get(rule.symbol);
      if (!quote) continue;
      summary.checked++;
      const at = now();
      if (!shouldTrigger(rule, quote, at)) continue;
      try {
        const stock = await shariah?.get(rule.symbol);
        await delivery.deliver(rule, buildAlertMessage(rule, quote, { stock, appUrl, now: at }));
        await repo.markTriggered(rule.id, {
          at,
          price: quote.price,
          marketTime: quote.marketTime,
        });
        summary.triggered++;
      } catch (err) {
        summary.errors.push({
          symbol: rule.symbol,
          alertId: rule.id,
          message: errorMessage(err),
        });
      }
    }
  }

  return {
    runOnce({ userId } = {}) {
      if (userId !== undefined) return enqueue(() => check(userId));
      // A full pass requested while one is pending joins it instead of running twice.
      fullPass ??= enqueue(() => check()).finally(() => {
        fullPass = null;
      });
      return fullPass;
    },
    lastCheck: () => last,
  };
}
