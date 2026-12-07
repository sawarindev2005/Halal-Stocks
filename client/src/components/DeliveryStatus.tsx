import { Link } from 'react-router';
import type { Me } from '@shared/types';
import { useAlertStatus, useCheckAlertsNow } from '../api/client';
import { alertErrorMessage, scheduleLabel } from '../lib/alerts';
import { DM_STATUS_INFO } from '../lib/auth';
import { formatHm } from '../lib/format';
import { ErrorState } from './ErrorState';
import { AlertIcon, RefreshIcon } from './icons';
import { Skeleton } from './Skeleton';

interface Props {
  user: Me;
  botConfigured: boolean;
  /** Also offer "check now" (the alerts page) */
  showCheckNow?: boolean;
}

const cellClass =
  'px-4 py-3.5 border-slate-200 dark:border-slate-800 [&:not(:last-child)]:border-b sm:[&:not(:last-child)]:border-b-0 sm:[&:not(:last-child)]:border-r';

/** Where this user's alerts go, when the next check runs, and problems from the last check — a status strip. */
export function DeliveryStatus({ user, botConfigured, showCheckNow = false }: Props) {
  const status = useAlertStatus();
  const check = useCheckAlertsNow();

  if (status.isPending) return <Skeleton className="h-16 w-full" />;
  if (status.isError) {
    return (
      <ErrorState
        compact
        title="โหลดสถานะการแจ้งเตือนไม่สำเร็จ"
        message={status.error.message}
        onRetry={() => void status.refetch()}
        retrying={status.isFetching}
      />
    );
  }

  const { deliveryConfigured, schedule, nextCheckAt, lastCheckAt, lastErrors } = status.data;

  if (!deliveryConfigured) {
    return (
      <div
        role="status"
        data-testid="delivery-missing"
        className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
      >
        <p className="flex items-center gap-1.5 font-semibold">
          <AlertIcon className="shrink-0" /> เซิร์ฟเวอร์ยังไม่ได้เชื่อมต่อ Discord
        </p>
        <p className="mt-1">
          กฎที่ตั้งไว้จะถูกบันทึก แต่ยังไม่ส่งแจ้งเตือนจนกว่าผู้ดูแลจะตั้ง{' '}
          <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/60">DISCORD_BOT_TOKEN</code>{' '}
          (ดู docs/discord-bot-setup.md)
        </p>
      </div>
    );
  }

  const dm = DM_STATUS_INFO[user.dmStatus];
  const deliveryLabel = !botConfigured
    ? 'ส่งเข้าห้องรวม'
    : dm.tone === 'warn'
      ? dm.label
      : `DM ถึง ${user.displayName}`;
  const deliveryTone = !botConfigured || dm.tone !== 'warn' ? 'up' : 'warn';

  return (
    <div>
      <div className="grid grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm sm:grid-cols-[auto_1fr_1fr_auto] dark:border-slate-800 dark:bg-slate-900">
        <div className={cellClass}>
          <div className="text-xs text-slate-400 dark:text-slate-500">ส่งแจ้งเตือนไปที่</div>
          {deliveryTone === 'warn' ? (
            <Link
              to="/settings"
              className="mt-0.5 flex items-center gap-1.5 font-semibold text-amber-700 hover:underline dark:text-amber-400"
            >
              <span className="size-2 shrink-0 rounded-full bg-amber-500" />
              {deliveryLabel} · แก้ไข
            </Link>
          ) : (
            <div className="mt-0.5 flex items-center gap-1.5 font-semibold">
              <span className="size-2 shrink-0 rounded-full bg-up shadow-[0_0_0_3px_var(--color-up-soft)]" />
              {deliveryLabel}
            </div>
          )}
        </div>
        <div className={cellClass}>
          <div className="text-xs text-slate-400 dark:text-slate-500">รอบตรวจ</div>
          <div className="num mt-0.5 font-semibold">{scheduleLabel(schedule)}</div>
        </div>
        <div className={cellClass}>
          <div className="text-xs text-slate-400 dark:text-slate-500">ตรวจรอบถัดไป</div>
          <div className="num mt-0.5 font-semibold">
            {nextCheckAt ? formatHm(nextCheckAt) : '—'}
          </div>
        </div>
        {showCheckNow && (
          <div className={`${cellClass} flex items-center`}>
            <button
              type="button"
              onClick={() => check.mutate()}
              disabled={check.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshIcon className={check.isPending ? 'animate-spin' : ''} /> ตรวจตอนนี้
            </button>
          </div>
        )}
      </div>

      <div aria-live="polite" className="mt-2 space-y-1 text-xs">
        {check.isSuccess && (
          <p className="text-slate-500 dark:text-slate-400">
            ตรวจแล้ว {check.data.checked} กฎ · ส่งแจ้งเตือน {check.data.triggered} ข้อความ
            {check.data.triggered === 0 && ' (ไม่มีกฎที่เข้าเงื่อนไข หรือยังอยู่ในช่วงพัก)'}
          </p>
        )}
        {check.isSuccess && check.data.errors.length > 0 && (
          <p className="text-amber-700 dark:text-amber-400">
            มีปัญหา: {check.data.errors.map((e) => `${e.symbol} — ${e.message}`).join(', ')}
          </p>
        )}
        {check.isError && (
          <p className="text-red-700 dark:text-red-400">{alertErrorMessage(check.error)}</p>
        )}
        {lastErrors.length > 0 && lastCheckAt && (
          <p className="text-amber-700 dark:text-amber-400">
            รอบล่าสุด ({formatHm(lastCheckAt)}) มีปัญหา:{' '}
            {lastErrors.map((e) => `${e.symbol} — ${e.message}`).join(', ')}
          </p>
        )}
      </div>
    </div>
  );
}
