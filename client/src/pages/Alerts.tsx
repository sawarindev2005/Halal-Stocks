import { useMemo } from 'react';
import { Link } from 'react-router';
import type { AlertRule, Quote } from '@shared/types';
import { useAlerts, useMe, useQuotes } from '../api/client';
import { AlertList } from '../components/AlertList';
import { ChangeBadge } from '../components/ChangeBadge';
import { DeliveryStatus } from '../components/DeliveryStatus';
import { ErrorState } from '../components/ErrorState';
import { BellIcon } from '../components/icons';
import { LoginPrompt } from '../components/LoginPrompt';
import { Skeleton } from '../components/Skeleton';
import { formatPrice } from '../lib/format';

/** Rules grouped by symbol, in the order each symbol's first rule was created. */
function groupBySymbol(alerts: AlertRule[]): [string, AlertRule[]][] {
  const groups = new Map<string, AlertRule[]>();
  for (const a of alerts) {
    const list = groups.get(a.symbol);
    if (list) list.push(a);
    else groups.set(a.symbol, [a]);
  }
  return [...groups];
}

/** The user's alert rules, grouped by symbol, with live prices and where they're delivered. */
export function Alerts() {
  const me = useMe();
  const user = me.data?.user ?? null;
  const alerts = useAlerts(undefined, { enabled: user !== null });
  const symbols = useMemo(
    () => [...new Set((alerts.data ?? []).map((a) => a.symbol))],
    [alerts.data],
  );
  const quotes = useQuotes(symbols);
  const quoteMap = useMemo(() => {
    const map = new Map<string, Quote>();
    for (const r of quotes.data ?? []) if (r.ok) map.set(r.symbol, r.quote);
    return map;
  }, [quotes.data]);

  const activeCount = alerts.data?.filter((a) => a.active).length ?? 0;

  return (
    <div className="space-y-5">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight sm:text-[2.25rem]">
          <BellIcon className="text-brand-600 dark:text-brand-400" /> การแจ้งเตือน
        </h1>
        <p className="mt-1.5 max-w-[52ch] text-sm text-slate-500 dark:text-slate-400">
          ระบบตรวจราคาเป็นระยะและส่งข้อความหาคุณใน Discord เมื่อเข้าเงื่อนไข — ทำงานเฉพาะตอนที่
          server เปิดอยู่
        </p>
      </div>

      {me.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : me.isError ? (
        <ErrorState
          message={me.error.message}
          onRetry={() => void me.refetch()}
          retrying={me.isFetching}
        />
      ) : !user ? (
        <LoginPrompt reason="ตั้งและดูการแจ้งเตือนราคา" />
      ) : (
        <>
          <DeliveryStatus user={user} botConfigured={me.data.auth.botConfigured} showCheckNow />
          <AlertsBySymbol alerts={alerts} quoteMap={quoteMap} activeCount={activeCount} />
        </>
      )}
    </div>
  );
}

function AlertsBySymbol({
  alerts,
  quoteMap,
  activeCount,
}: {
  alerts: ReturnType<typeof useAlerts>;
  quoteMap: Map<string, Quote>;
  activeCount: number;
}) {
  if (alerts.isPending) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    );
  }
  if (alerts.isError) {
    return (
      <ErrorState
        message={alerts.error.message}
        onRetry={() => void alerts.refetch()}
        retrying={alerts.isFetching}
      />
    );
  }
  if (alerts.data.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white py-12 text-center dark:border-slate-800 dark:bg-slate-900">
        <BellIcon className="mx-auto text-3xl text-slate-300 dark:text-slate-600" />
        <p className="mt-3 font-medium">ยังไม่มีการแจ้งเตือน</p>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          เลือกหุ้นจาก Watchlist แล้วตั้งแจ้งเตือนในหน้ารายละเอียดหุ้น
        </p>
        <Link
          to="/"
          className="mt-4 inline-block rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
        >
          ไปที่ Watchlist
        </Link>
      </div>
    );
  }

  const groups = groupBySymbol(alerts.data);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">หุ้นที่ตั้งแจ้งเตือน</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {alerts.data.length} กฎ · เปิดอยู่ {activeCount}
        </p>
      </div>
      <div className="space-y-4">
        {groups.map(([symbol, rules]) => {
          const quote = quoteMap.get(symbol);
          return (
            <section
              key={symbol}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            >
              <header className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/60">
                <Link
                  to={`/stock/${encodeURIComponent(symbol)}`}
                  className="font-display text-lg hover:text-brand-700 dark:hover:text-brand-400"
                >
                  {symbol}
                </Link>
                <span className="min-w-0 flex-1 truncate text-sm text-slate-400 dark:text-slate-500">
                  {rules.length} กฎ
                </span>
                {quote && (
                  <>
                    <span className="num text-sm font-semibold">{formatPrice(quote.price)}</span>
                    <ChangeBadge percent={quote.changePercent} />
                  </>
                )}
              </header>
              <div className="px-4">
                <AlertList alerts={rules} quotes={quoteMap} />
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
