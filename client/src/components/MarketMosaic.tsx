import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import type { Market } from '@shared/types';
import { EMPTY, formatPercent } from '../lib/format';
import type { WatchlistRow } from '../lib/watchlist';

/** Octagon "zellige" tile background: saturation tracks how far the stock moved today. */
function tileStyle(percent: number | null | undefined): CSSProperties {
  if (percent == null || !Number.isFinite(percent) || percent === 0) {
    return { '--tile-bg': 'var(--color-slate-200)' } as CSSProperties;
  }
  const strength = Math.round(Math.min(Math.abs(percent) / 4, 1) * 60) + 15; // 15–75%
  const base = percent > 0 ? 'var(--color-up)' : 'var(--color-down)';
  return {
    '--tile-bg': `color-mix(in oklab, ${base} ${strength}%, var(--color-slate-100))`,
  } as CSSProperties;
}

/**
 * The tile background (tileStyle, above) always mixes toward the light slate-100 base, in both
 * themes — so text color must track the tile's own saturation, not light/dark mode.
 */
function tileTextClass(percent: number | null | undefined): string {
  if (percent == null || !Number.isFinite(percent)) return 'text-slate-600';
  if (Math.abs(percent) >= 2.5) return 'text-white';
  return percent > 0 ? 'text-up' : percent < 0 ? 'text-down' : 'text-slate-600';
}

const MARKET_LABELS: Record<Market, string> = { TH: 'ตลาดไทย', US: 'ตลาดสหรัฐฯ' };

/** The zellige-mosaic market overview: one octagon tile per stock, grouped by market. */
export function MarketMosaic({ rows }: { rows: WatchlistRow[] }) {
  const groups = (['US', 'TH'] as Market[])
    .map((market) => ({ market, items: rows.filter((r) => r.stock.market === market) }))
    .filter((g) => g.items.length > 0);

  if (groups.length === 0) return null;

  return (
    <div className="space-y-5">
      {groups.map(({ market, items }) => (
        <div key={market}>
          <h2 className="mb-2 flex items-baseline justify-between text-sm font-semibold text-slate-500 dark:text-slate-400">
            {MARKET_LABELS[market]}
            <span className="font-normal text-slate-400 dark:text-slate-500">
              {items.length} ตัว
            </span>
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-0 bg-slate-200 dark:bg-slate-800">
            {items.map(({ stock, quote, error }) => (
              <Link
                key={stock.symbol}
                to={`/stock/${encodeURIComponent(stock.symbol)}`}
                style={tileStyle(quote?.changePercent)}
                className={`mosaic-tile flex aspect-square flex-col items-center justify-center p-1.5 text-center leading-tight ${tileTextClass(
                  quote?.changePercent,
                )}`}
                title={`${stock.symbol} ${quote ? formatPercent(quote.changePercent) : error ? 'ดึงราคาไม่ได้' : ''}`}
              >
                <b className="text-xs font-semibold tracking-tight sm:text-[13px]">
                  {stock.symbol.replace(/\.BK$/, '')}
                </b>
                <small className="text-[11px] opacity-90">
                  {quote ? formatPercent(quote.changePercent) : EMPTY}
                </small>
              </Link>
            ))}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-end gap-2 text-xs text-slate-400 dark:text-slate-500">
        <span>ลง</span>
        <span
          className="h-2 w-40 rounded-full"
          style={{
            background:
              'linear-gradient(90deg, var(--color-down), var(--color-slate-200), var(--color-up))',
          }}
        />
        <span>ขึ้น</span>
      </div>
    </div>
  );
}

/** Thin bar showing the share of stocks up / flat / down today, with a count legend. */
export function MarketBreadth({ rows }: { rows: WatchlistRow[] }) {
  let up = 0;
  let down = 0;
  let flat = 0;
  let unknown = 0;
  for (const { quote } of rows) {
    if (!quote) unknown++;
    else if (quote.changePercent > 0) up++;
    else if (quote.changePercent < 0) down++;
    else flat++;
  }
  const total = rows.length || 1;
  const pct = (n: number) => `${(n / total) * 100}%`;

  return (
    <div className="mt-6">
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        <span style={{ width: pct(up) }} className="block bg-up" />
        <span style={{ width: pct(flat) }} className="block bg-slate-300 dark:bg-slate-600" />
        <span style={{ width: pct(down) }} className="block bg-down" />
        <span style={{ width: pct(unknown) }} className="block bg-slate-200 dark:bg-slate-800" />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span className="text-up">
          <b className="num font-semibold">{up}</b> ขึ้น
        </span>
        <span className="text-down">
          <b className="num font-semibold">{down}</b> ลง
        </span>
        <span className="text-slate-500 dark:text-slate-400">
          <b className="num font-semibold">{flat}</b> ไม่เปลี่ยนแปลง
        </span>
      </div>
    </div>
  );
}
