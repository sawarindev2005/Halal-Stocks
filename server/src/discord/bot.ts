import type { DmStatus } from '@shared/types';
import type { DiscordMessage } from '../alerts/discordNotifier.js';
import { DiscordApiError, type DiscordHttp } from './api.js';

/** Discord JSON error codes we act on */
const CANNOT_DM_USER = 50007;
const UNKNOWN_MEMBER = 10007;
const UNKNOWN_USER = 10013;

/** A DM that could not be delivered, with the reason shown to the user. */
export class DmError extends Error {
  constructor(
    message: string,
    readonly status: Exclude<DmStatus, 'ok' | 'unknown'> | 'error',
  ) {
    super(message);
    this.name = 'DmError';
  }
}

/**
 * The bot account that sends alerts as direct messages. Discord only lets a bot DM people
 * who share a server with it and who accept DMs from that server's members.
 */
export interface DiscordBot {
  sendDm(discordUserId: string, message: DiscordMessage): Promise<void>;
  /** Whether the user is in the bot's server; undefined when it could not be checked. */
  isMember(discordUserId: string): Promise<boolean | undefined>;
}

export interface DiscordBotConfig {
  token: string;
  /** The server the bot lives in. Without it membership cannot be checked. */
  guildId?: string;
}

export function createDiscordBot(
  { token, guildId }: DiscordBotConfig,
  http: DiscordHttp,
): DiscordBot {
  const authorization = `Bot ${token}`;
  // DM channel ids never change for a user, so one lookup per user per process is enough.
  const dmChannels = new Map<string, string>();

  async function isMember(discordUserId: string): Promise<boolean | undefined> {
    if (!guildId) return undefined;
    try {
      await http.request(`/guilds/${guildId}/members/${discordUserId}`, { authorization });
      return true;
    } catch (err) {
      if (
        err instanceof DiscordApiError &&
        (err.code === UNKNOWN_MEMBER || err.code === UNKNOWN_USER)
      ) {
        return false;
      }
      return undefined;
    }
  }

  async function dmChannel(discordUserId: string): Promise<string> {
    const cached = dmChannels.get(discordUserId);
    if (cached) return cached;
    const channel = await http.request<{ id: string }>('/users/@me/channels', {
      method: 'POST',
      authorization,
      json: { recipient_id: discordUserId },
    });
    dmChannels.set(discordUserId, channel.id);
    return channel.id;
  }

  return {
    isMember,

    async sendDm(discordUserId, message) {
      try {
        const channelId = await dmChannel(discordUserId);
        await http.request(`/channels/${channelId}/messages`, {
          method: 'POST',
          authorization,
          json: {
            content: message.content,
            embeds: message.embeds,
            allowed_mentions: { parse: [] },
          },
        });
      } catch (err) {
        if (err instanceof DiscordApiError && err.code === CANNOT_DM_USER) {
          // Same error whether DMs are closed or the user left the server: tell them apart.
          const member = await isMember(discordUserId);
          throw member === false
            ? new DmError("You are not in the bot's Discord server", 'not_in_server')
            : new DmError('Discord does not allow the bot to message you', 'dm_closed');
        }
        throw new DmError(err instanceof Error ? err.message : String(err), 'error');
      }
    },
  };
}
