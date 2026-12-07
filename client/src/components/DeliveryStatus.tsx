import { Link } from 'react-router';
import type { Me } from '@shared/types';
import { useAlertStatus, useCheckAlertsNow } from '../api/client';
import { alertErrorMessage, scheduleLabel } from '../lib/alerts';
import { DM_STATUS_INFO } from '../lib/auth';
import { formatHm } from '../lib/format';
import { ErrorState } from './ErrorState';
import { AlertIcon, CheckIcon, RefreshIcon } from './icons';
import { Skeleton } from './Skeleton';

const buttonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

interface Props {
  user: Me;
  botConfigured: boolean;
  /** Also offer "check now" (the alerts page) */
  showCheckNow?: boolean;
}

/** Where this user's alerts go, when the next check runs, and problems from the last check. */
export function DeliveryStatus({ user, botConfigured, showCheckNow = false }: Props) {
  const status = useAlertStatus();
  const check = useCheckAlertsNow();

  if (status.isPending) return <Skeleton className="h-11 w-full" />;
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
  const fallbackNote = user.dmFallback ? ' (ถ้า DM ไม่ถึง จะส่งเข้าห้องรวมแทน)' : '';

  return (
    <div
      data-testid="delivery-status"
      className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm dark:border-slate-800 dark:bg-slate-800/40"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-600 dark:text-slate-300">
          {!botConfigured ? (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
              <CheckIcon /> ส่งเข้าห้องแจ้งเตือนรวม พร้อมแท็กชื่อคุณ
            </span>
          ) : dm.tone === 'warn' ? (
            <Link
              to="/settings"
              className="inline-flex items-center gap-1 font-medium text-amber-700 hover:underline dark:text-amber-400"
            >
              <AlertIcon /> {dm.label}: แจ้งเตือนยังส่งไม่ถึงคุณ · แก้ไข
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
              <CheckIcon /> ส่งทาง DM ถึง {user.displayName}
              {fallbackNote}
            </span>
          )}
          <span>· ตรวจราคา{scheduleLabel(schedule)}</span>
          {nextCheckAt && <span>· รอบถัดไป {formatHm(nextCheckAt)}</span>}
        </p>
        {showCheckNow && (
          <button
            type="button"
            className={buttonClass}
            onClick={() => check.mutate()}
            disabled={check.isPending}
          >
            <RefreshIcon className={check.isPending ? 'animate-spin' : ''} /> ตรวจตอนนี้
          </button>
        )}
      </div>

      <div aria-live="polite" className="space-y-1 text-xs">
        {check.isSuccess && (
          <p className="text-slate-600 dark:text-slate-300">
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
