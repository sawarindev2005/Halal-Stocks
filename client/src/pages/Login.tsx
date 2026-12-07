import type { CSSProperties } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { loginUrl, useMe } from '../api/client';
import { ErrorState } from '../components/ErrorState';
import { AlertIcon, BellIcon, ChatIcon, LogoIcon } from '../components/icons';
import { Skeleton } from '../components/Skeleton';
import { loginErrorMessage, safeNext } from '../lib/auth';

/** A few sample tiles, purely decorative — the login page needs no real price data. */
const SAMPLE_TILES: { symbol: string; pct: number }[] = [
  { symbol: 'ADVANC', pct: 1.4 },
  { symbol: 'NVDA', pct: -2.1 },
  { symbol: 'CPALL', pct: 2.0 },
  { symbol: 'MSFT', pct: 0.6 },
  { symbol: 'PTTEP', pct: -0.7 },
  { symbol: 'AAPL', pct: 0.3 },
  { symbol: 'DELTA', pct: -1.5 },
  { symbol: 'TSM', pct: 1.1 },
];

const STEPS = [
  { title: 'เข้าสู่ระบบด้วย Discord', body: 'ใช้บัญชี Discord เดิมของคุณ ไม่ต้องตั้งรหัสผ่านใหม่' },
  { title: 'ตั้งแจ้งเตือนราคา', body: 'เลือกหุ้น เงื่อนไข และช่วงพัก จากหน้ารายละเอียดหุ้น' },
  { title: 'รับ DM เมื่อเข้าเงื่อนไข', body: 'บอทส่งข้อความส่วนตัวถึงคุณคนเดียว ไม่มีใครเห็น' },
];

/** /login?next=/stock/NVDA&error=cancelled — the callback sends people here when login fails. */
export function Login() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const error = loginErrorMessage(params.get('error'));
  const me = useMe();

  if (me.data?.user) return <Navigate to={next} replace />;

  return (
    <div className="mx-auto max-w-4xl py-6 sm:py-10">
      <div className="grid overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 lg:grid-cols-2">
        <div className="hidden flex-col justify-between gap-8 bg-brand-600 p-8 text-white lg:flex dark:bg-[#231a2e]">
          <div className="flex items-center gap-2.5">
            <LogoIcon className="text-2xl" />
            <span className="font-display text-lg">Shariah Stock Watch</span>
          </div>
          <div>
            <div className="grid grid-cols-4 gap-0 overflow-hidden rounded-lg bg-white/15">
              {SAMPLE_TILES.map(({ symbol, pct }) => (
                <div
                  key={symbol}
                  className="mosaic-tile flex aspect-square flex-col items-center justify-center p-1 text-center text-white"
                  style={
                    {
                      '--tile-bg': `color-mix(in oklab, ${pct > 0 ? 'var(--color-up)' : 'var(--color-down)'} ${Math.round(Math.abs(pct) * 20) + 20}%, #6b5a7a)`,
                    } as CSSProperties
                  }
                >
                  <b className="text-xs font-semibold">{symbol}</b>
                  <small className="text-[10px] opacity-90">
                    {pct > 0 ? '+' : ''}
                    {pct.toFixed(1)}%
                  </small>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm text-white/75">
              หุ้นชาริอะห์ที่ติดตาม — แต่ละแผ่นคือหุ้นหนึ่งตัว
            </p>
          </div>
        </div>

        <div className="bg-white p-6 sm:p-10 dark:bg-slate-900">
          <h1 className="font-display text-3xl">เข้าสู่ระบบ</h1>
          <p className="mt-3 text-slate-600 dark:text-slate-300">
            ใช้บัญชี Discord เข้าสู่ระบบเพื่อตั้งแจ้งเตือนราคาของคุณเอง บอทจะส่งแจ้งเตือนถึงคุณทาง
            ข้อความส่วนตัว (DM)
          </p>

          {error && (
            <p
              role="alert"
              className="mt-5 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
            >
              <AlertIcon className="mt-0.5 shrink-0" /> {error}
            </p>
          )}

          <div className="mt-6">
            {me.isPending ? (
              <Skeleton className="h-13 w-full" />
            ) : me.isError ? (
              <ErrorState
                compact
                message={me.error.message}
                onRetry={() => void me.refetch()}
                retrying={me.isFetching}
              />
            ) : me.data.auth.loginAvailable ? (
              <a
                href={loginUrl(next)}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#5865f2] px-5 py-3.5 text-base font-medium text-white transition hover:bg-[#4752c4] focus-visible:ring-2 focus-visible:ring-[#5865f2] focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                <ChatIcon className="text-xl" /> เข้าสู่ระบบด้วย Discord
              </a>
            ) : (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                เซิร์ฟเวอร์นี้ยังไม่ได้เปิดการเข้าสู่ระบบ ผู้ดูแลต้องตั้ง DISCORD_CLIENT_ID และ
                DISCORD_CLIENT_SECRET ก่อน (ดู docs/discord-bot-setup.md)
              </p>
            )}
          </div>

          <ol className="mt-8 grid gap-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="grid grid-cols-[28px_1fr] gap-3 text-sm">
                <span className="grid size-7 place-items-center rounded-full border border-slate-200 font-semibold text-brand-700 dark:border-slate-700 dark:text-brand-400">
                  {i + 1}
                </span>
                <span className="text-slate-600 dark:text-slate-300">
                  <b className="block font-semibold text-slate-900 dark:text-white">{step.title}</b>
                  {step.body}
                </span>
              </li>
            ))}
          </ol>

          <div className="mt-7 flex gap-2.5 border-t border-slate-200 pt-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <BellIcon className="mt-0.5 shrink-0" />
            <p>
              เราขอเฉพาะชื่อและรูปโปรไฟล์ Discord ไม่เห็นข้อความหรืออีเมลของคุณ · ดูราคาและกราฟได้
              โดยไม่ต้องเข้าสู่ระบบ · ข่าวสรุปรายวันยังส่งเข้าห้องรวมของเซิร์ฟเวอร์ตามเดิม
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
