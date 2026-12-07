import type { DiscordProfile } from '../auth/userRepository.js';
import type { DiscordHttp } from './api.js';

/** "Login with Discord" (OAuth2 authorization code flow, scope `identify` only). */
export interface DiscordOAuth {
  authorizeUrl(state: string): string;
  /** Exchanges the code from the callback and returns who logged in. */
  profileFromCode(code: string): Promise<DiscordProfile>;
}

export interface DiscordOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function createDiscordOAuth(
  { clientId, clientSecret, redirectUri }: DiscordOAuthConfig,
  http: DiscordHttp,
): DiscordOAuth {
  return {
    authorizeUrl(state) {
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        scope: 'identify',
        redirect_uri: redirectUri,
        state,
      });
      return `https://discord.com/oauth2/authorize?${params}`;
    },

    async profileFromCode(code) {
      const token = await http.request<{ access_token: string; token_type: string }>(
        '/oauth2/token',
        {
          method: 'POST',
          form: {
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
            client_id: clientId,
            client_secret: clientSecret,
          },
        },
      );
      const me = await http.request<{
        id: string;
        username: string;
        global_name?: string | null;
        avatar?: string | null;
      }>('/users/@me', { authorization: `Bearer ${token.access_token}` });
      return {
        id: me.id,
        username: me.username,
        globalName: me.global_name ?? null,
        avatar: me.avatar ?? null,
      };
    },
  };
}

export function avatarUrl(discordId: string, avatar: string | null): string | null {
  return avatar ? `https://cdn.discordapp.com/avatars/${discordId}/${avatar}.png?size=64` : null;
}
