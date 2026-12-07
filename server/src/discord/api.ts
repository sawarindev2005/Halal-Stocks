/** Minimal Discord REST client shared by the OAuth login and the bot. */

export const DISCORD_API = 'https://discord.com/api/v10';

const REQUEST_TIMEOUT_MS = 10_000;
/** Longest rate-limit wait we are willing to sit through before giving up. */
const MAX_RETRY_AFTER_MS = 5_000;

export type FetchFn = typeof fetch;

/** A failed Discord call. `code` is Discord's JSON error code when it sent one (e.g. 50007). */
export class DiscordApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
  ) {
    super(message);
    this.name = 'DiscordApiError';
  }
}

export interface DiscordRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Full `Authorization` header value, e.g. "Bot …" or "Bearer …" */
  authorization?: string;
  json?: unknown;
  form?: Record<string, string>;
}

export interface DiscordHttp {
  request<T>(path: string, req?: DiscordRequest): Promise<T>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Calls Discord's API; retries once when asked to slow down (429). */
export function createDiscordHttp({
  fetchFn = fetch,
  wait = sleep,
}: { fetchFn?: FetchFn; wait?: (ms: number) => Promise<unknown> } = {}): DiscordHttp {
  async function send(path: string, { method = 'GET', authorization, json, form }: DiscordRequest) {
    const headers: Record<string, string> = {};
    if (authorization) headers.Authorization = authorization;
    let body: string | undefined;
    if (json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(json);
    } else if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    try {
      return await fetchFn(`${DISCORD_API}${path}`, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new DiscordApiError(
        `Could not reach Discord: ${err instanceof Error ? err.message : String(err)}`,
        0,
      );
    }
  }

  return {
    async request<T>(path: string, req: DiscordRequest = {}): Promise<T> {
      let res = await send(path, req);
      if (res.status === 429) {
        const retryMs = await retryAfter(res);
        if (retryMs > MAX_RETRY_AFTER_MS) {
          throw new DiscordApiError('Discord rate limit reached, try again later', 429);
        }
        await wait(retryMs);
        res = await send(path, req);
      }
      if (!res.ok) {
        let code: number | undefined;
        let message = `Discord returned HTTP ${res.status}`;
        try {
          const body = (await res.json()) as { code?: number; message?: string };
          code = typeof body.code === 'number' ? body.code : undefined;
          if (body.message) message = `${message}: ${body.message}`;
        } catch {
          // not JSON
        }
        throw new DiscordApiError(message, res.status, code);
      }
      if (res.status === 204) return undefined as T;
      return (await res.json()) as T;
    },
  };
}

async function retryAfter(res: Response): Promise<number> {
  try {
    const body = (await res.json()) as { retry_after?: number };
    if (typeof body.retry_after === 'number') return body.retry_after * 1000;
  } catch {
    // fall through to the header
  }
  const header = Number(res.headers.get('retry-after'));
  return Number.isFinite(header) && header > 0 ? header * 1000 : 1000;
}
