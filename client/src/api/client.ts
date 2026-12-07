import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AlertCheckSummary,
  AlertResponse,
  AlertsResponse,
  AlertStatusResponse,
  ApiError,
  CreateAlertInput,
  DmTestResponse,
  HistoryInterval,
  HistoryRange,
  HistoryResponse,
  Market,
  MeResponse,
  QuotesResponse,
  StocksResponse,
  UpdateAlertInput,
  UpdateMeInput,
} from '@shared/types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const QUOTES_REFRESH_MS = 60_000;
/** Must match the server's limit in server/src/schemas.ts */
const MAX_SYMBOLS_PER_REQUEST = 50;

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

interface RequestOptions {
  signal?: AbortSignal;
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
}

async function fetchJson<T>(path: string, opts: RequestOptions | AbortSignal = {}): Promise<T> {
  const { signal, method = 'GET', body } = opts instanceof AbortSignal ? { signal: opts } : opts;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      signal,
      method,
      // The session cookie, also when the API lives on another origin (VITE_API_BASE_URL)
      credentials: 'include',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiRequestError(
      0,
      'NETWORK_ERROR',
      'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจสอบว่าเซิร์ฟเวอร์ทำงานอยู่',
    );
  }

  if (!res.ok) {
    let code = 'HTTP_ERROR';
    let message = `เซิร์ฟเวอร์ตอบกลับด้วยสถานะ ${res.status}`;
    try {
      const body = (await res.json()) as Partial<ApiError>;
      if (body.error) ({ code, message } = body.error);
    } catch {
      // Non-JSON error body: keep the generic message
    }
    throw new ApiRequestError(res.status, code, message);
  }
  // 204 No Content (e.g. DELETE)
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  stocks: (market?: Market, signal?: AbortSignal) =>
    fetchJson<StocksResponse>(`/api/stocks${market ? `?market=${market}` : ''}`, signal),

  /** Splits long lists into requests of at most MAX_SYMBOLS_PER_REQUEST (the API's limit). */
  quotes: async (symbols: string[], signal?: AbortSignal): Promise<QuotesResponse> => {
    const chunks: string[][] = [];
    for (let i = 0; i < symbols.length; i += MAX_SYMBOLS_PER_REQUEST) {
      chunks.push(symbols.slice(i, i + MAX_SYMBOLS_PER_REQUEST));
    }
    const responses = await Promise.all(
      chunks.map((chunk) =>
        fetchJson<QuotesResponse>(
          `/api/quotes?symbols=${chunk.map(encodeURIComponent).join(',')}`,
          signal,
        ),
      ),
    );
    return { results: responses.flatMap((r) => r.results) };
  },

  history: (symbol: string, range: HistoryRange, interval: HistoryInterval, signal?: AbortSignal) =>
    fetchJson<HistoryResponse>(
      `/api/history/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`,
      signal,
    ),

  alerts: {
    list: (symbol?: string, signal?: AbortSignal) =>
      fetchJson<AlertsResponse>(
        `/api/alerts${symbol ? `?symbol=${encodeURIComponent(symbol)}` : ''}`,
        signal,
      ),
    create: (input: CreateAlertInput) =>
      fetchJson<AlertResponse>('/api/alerts', { method: 'POST', body: input }),
    update: (id: number, patch: UpdateAlertInput) =>
      fetchJson<AlertResponse>(`/api/alerts/${id}`, { method: 'PATCH', body: patch }),
    remove: (id: number) => fetchJson<void>(`/api/alerts/${id}`, { method: 'DELETE' }),
    status: (signal?: AbortSignal) => fetchJson<AlertStatusResponse>('/api/alerts/status', signal),
    check: () => fetchJson<AlertCheckSummary>('/api/alerts/check', { method: 'POST' }),
  },

  me: {
    get: (signal?: AbortSignal) => fetchJson<MeResponse>('/api/me', signal),
    update: (patch: UpdateMeInput) =>
      fetchJson<MeResponse>('/api/me', { method: 'PATCH', body: patch }),
    dmTest: () => fetchJson<DmTestResponse>('/api/me/dm-test', { method: 'POST' }),
    remove: () => fetchJson<void>('/api/me', { method: 'DELETE' }),
    logout: () => fetchJson<void>('/api/auth/logout', { method: 'POST' }),
  },
};

/** Full-page navigation to Discord's consent page; `next` is where to land afterwards. */
export function loginUrl(next?: string): string {
  const query = next && next !== '/' ? `?next=${encodeURIComponent(next)}` : '';
  return `${API_BASE}/api/auth/discord${query}`;
}

// The list rarely changes, so keep it for the whole session.
export function useStocks() {
  return useQuery({
    queryKey: ['stocks'],
    queryFn: ({ signal }) => api.stocks(undefined, signal),
    select: (data) => data.stocks,
    staleTime: Infinity,
  });
}

export function useQuotes(symbols: string[]) {
  const sorted = [...symbols].sort();
  return useQuery({
    queryKey: ['quotes', sorted],
    queryFn: ({ signal }) => api.quotes(sorted, signal),
    select: (data) => data.results,
    enabled: sorted.length > 0,
    refetchInterval: QUOTES_REFRESH_MS,
    staleTime: QUOTES_REFRESH_MS / 2,
    placeholderData: keepPreviousData,
  });
}

export function useHistory(symbol: string, range: HistoryRange, interval: HistoryInterval) {
  return useQuery({
    queryKey: ['history', symbol, range, interval],
    queryFn: ({ signal }) => api.history(symbol, range, interval, signal),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------

/** All alerts, or only those of `symbol`. Refetched every minute so "last sent" stays current. */
export function useAlerts(symbol?: string, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['alerts', 'list', symbol ?? null],
    queryFn: ({ signal }) => api.alerts.list(symbol, signal),
    select: (data) => data.alerts,
    refetchInterval: 60_000,
    enabled,
  });
}

export function useAlertStatus({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['alerts', 'status'],
    queryFn: ({ signal }) => api.alerts.status(signal),
    refetchInterval: 60_000,
    enabled,
  });
}

/** Every change to alerts refreshes all alert lists and the status. */
function useAlertMutation<TVars, TData>(fn: (vars: TVars) => Promise<TData>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),
  });
}

export const useCreateAlert = () => useAlertMutation(api.alerts.create);
export const useUpdateAlert = () =>
  useAlertMutation(({ id, patch }: { id: number; patch: UpdateAlertInput }) =>
    api.alerts.update(id, patch),
  );
export const useDeleteAlert = () => useAlertMutation(api.alerts.remove);
export const useCheckAlertsNow = () => useAlertMutation<void, AlertCheckSummary>(api.alerts.check);

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

/** Who is logged in (`user: null` when nobody) and what the server has set up. */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: ({ signal }) => api.me.get(signal),
    staleTime: 60_000,
  });
}

export function useUpdateMe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.me.update,
    onSuccess: (data) => queryClient.setQueryData(['me'], data),
  });
}

/** Sends a test DM; the result is also stored as the account's DM status. */
export function useDmTest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.me.dmTest,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });
}

/** Logging out and deleting the account both forget everything that belonged to the user. */
function useEndSession(fn: () => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ['alerts'] });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    },
  });
}

export const useLogout = () => useEndSession(api.me.logout);
export const useDeleteAccount = () => useEndSession(api.me.remove);
