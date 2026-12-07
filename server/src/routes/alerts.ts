import { Router } from 'express';
import type { AlertResponse, AlertsResponse, AlertStatusResponse } from '@shared/types';
import type { AlertChecker } from '../alerts/alertChecker.js';
import type { AlertRepository } from '../alerts/alertRepository.js';
import type { AlertSchedule } from '../alerts/scheduler.js';
import { requireUser, userOf } from '../auth/session.js';
import { HttpError } from '../lib/errors.js';
import {
  alertIdParamsSchema,
  alertsQuerySchema,
  createAlertSchema,
  MAX_ALERTS,
  updateAlertSchema,
} from '../schemas.js';
import type { ShariahRepository } from '../services/shariahService.js';

export interface AlertsDeps {
  repo: AlertRepository;
  checker: AlertChecker;
  /** Whether alerts can go out at all (a bot for DMs or the shared channel) */
  deliveryConfigured: boolean;
  shariah: ShariahRepository;
  /** Absent when the background schedule is not running (e.g. in tests) */
  schedule?: Pick<AlertSchedule, 'expression' | 'nextRun'>;
}

function alertNotFound(id: number) {
  return new HttpError(404, 'ALERT_NOT_FOUND', `Alert ${id} not found`);
}

/** Every route works on the logged-in user's own rules only. */
export function alertsRouter({
  repo,
  checker,
  deliveryConfigured,
  shariah,
  schedule,
}: AlertsDeps): Router {
  const router = Router();
  router.use(requireUser);

  /** The rule, if it exists and belongs to the user — someone else's rule is a 404 too. */
  async function ownRule(id: number, userId: number) {
    const rule = await repo.get(id);
    if (!rule || rule.userId !== userId) throw alertNotFound(id);
    return rule;
  }

  router.get('/', async (req, res) => {
    const { symbol } = alertsQuerySchema.parse(req.query);
    const body: AlertsResponse = { alerts: await repo.list({ userId: userOf(res).id, symbol }) };
    res.json(body);
  });

  router.post('/', async (req, res) => {
    const user = userOf(res);
    const input = createAlertSchema.parse(req.body);
    if (!(await shariah.get(input.symbol))) {
      throw new HttpError(
        400,
        'UNKNOWN_SYMBOL',
        `${input.symbol} is not in the Shariah stock list`,
      );
    }
    if ((await repo.count({ userId: user.id })) >= MAX_ALERTS) {
      throw new HttpError(409, 'ALERT_LIMIT_REACHED', `At most ${MAX_ALERTS} alerts are allowed`);
    }
    const body: AlertResponse = { alert: await repo.create({ ...input, userId: user.id }) };
    res.status(201).json(body);
  });

  router.get('/status', async (_req, res) => {
    const mine = await repo.list({ userId: userOf(res).id });
    const ids = new Set(mine.map((r) => r.id));
    const symbols = new Set(mine.map((r) => r.symbol));
    const last = checker.lastCheck();
    const body: AlertStatusResponse = {
      deliveryConfigured,
      schedule: schedule?.expression ?? '',
      nextCheckAt: schedule?.nextRun()?.toISOString() ?? null,
      lastCheckAt: last?.finishedAt ?? null,
      // Only problems with this user's rules: other people's symbols stay private.
      lastErrors: (last?.errors ?? []).filter((e) =>
        e.alertId !== undefined ? ids.has(e.alertId) : symbols.has(e.symbol),
      ),
    };
    res.json(body);
  });

  /** Checks the user's own rules now instead of waiting for the next scheduled pass. */
  router.post('/check', async (_req, res) => {
    if (!deliveryConfigured) {
      throw new HttpError(
        409,
        'DELIVERY_NOT_CONFIGURED',
        'Discord is not set up on the server (DISCORD_BOT_TOKEN or DISCORD_WEBHOOK_URL)',
      );
    }
    res.json(await checker.runOnce({ userId: userOf(res).id }));
  });

  router.patch('/:id', async (req, res) => {
    const { id } = alertIdParamsSchema.parse(req.params);
    const patch = updateAlertSchema.parse(req.body);
    const current = await ownRule(id, userOf(res).id);

    const condition = patch.condition ?? current.condition;
    const threshold = patch.threshold ?? current.threshold;
    if (condition === 'change_down' && threshold > 100) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid request parameters', [
        { path: 'threshold', message: 'A daily drop cannot exceed 100%' },
      ]);
    }

    const body: AlertResponse = { alert: (await repo.update(id, patch))! };
    res.json(body);
  });

  router.delete('/:id', async (req, res) => {
    const { id } = alertIdParamsSchema.parse(req.params);
    await ownRule(id, userOf(res).id);
    await repo.delete(id);
    res.status(204).end();
  });

  return router;
}
