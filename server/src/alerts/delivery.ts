import type { AlertRule } from '@shared/types';
import type { UserRepository } from '../auth/userRepository.js';
import { DmError, type DiscordBot } from '../discord/bot.js';
import type { DiscordMessage, Notifier } from './discordNotifier.js';

/** Gets an alert to the person who owns the rule. */
export interface AlertDelivery {
  /** Throws when the message could not be delivered anywhere (the checker then retries). */
  deliver(rule: AlertRule, message: DiscordMessage): Promise<void>;
}

export interface AlertDeliveryDeps {
  users: UserRepository;
  /** Sends DMs. null when DISCORD_BOT_TOKEN is not set. */
  bot: DiscordBot | null;
  /** The shared alert channel (DISCORD_WEBHOOK_URL), used as the fallback. */
  channel: Notifier | null;
  now?: () => Date;
}

/**
 * - With a bot: DM the owner. If that fails and the owner opted in, post to the shared
 *   channel instead, mentioning them. Every DM attempt updates the owner's DM status.
 * - Without a bot: post to the shared channel, mentioning the owner.
 * - Rules without an owner (from before accounts) go to the shared channel.
 * Returns null when neither a bot nor a channel is configured.
 */
export function createAlertDelivery({
  users,
  bot,
  channel,
  now = () => new Date(),
}: AlertDeliveryDeps): AlertDelivery | null {
  if (!bot && !channel) return null;

  return {
    async deliver(rule, message) {
      const owner = rule.userId !== null ? await users.get(rule.userId) : undefined;
      if (!owner) {
        if (!channel) throw new Error('Rule has no owner and no shared channel is set');
        await channel.send(message);
        return;
      }

      if (bot) {
        try {
          await bot.sendDm(owner.discordId, message);
          if (owner.dmStatus !== 'ok') {
            await users.update(owner.id, { dmStatus: 'ok', dmCheckedAt: now().toISOString() });
          }
          return;
        } catch (err) {
          if (err instanceof DmError && err.status !== 'error') {
            await users.update(owner.id, {
              dmStatus: err.status,
              dmCheckedAt: now().toISOString(),
            });
          }
          if (!owner.dmFallback || !channel) throw err;
        }
      }

      if (!channel) throw new Error('No shared channel is set'); // unreachable: checked above
      await channel.send({
        ...message,
        content: `<@${owner.discordId}> แจ้งเตือนของ ${owner.displayName}`,
        allowed_mentions: { users: [owner.discordId] },
      });
    },
  };
}
