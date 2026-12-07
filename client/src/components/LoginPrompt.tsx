import { useLocation } from 'react-router';
import { loginUrl, useMe } from '../api/client';
import { ChatIcon } from './icons';

interface Props {
  /** What logging in unlocks, e.g. "ตั้งแจ้งเตือนราคา" */
  reason: string;
  compact?: boolean;
}

/** Shown in place of alert features for visitors who are not logged in. */
export function LoginPrompt({ reason, compact = false }: Props) {
  const location = useLocation();
  const me = useMe();
  const available = me.data?.auth.loginAvailable ?? true;
  const next = `${location.pathname}${location.search}`;

  return (
    <div
      data-testid="login-prompt"
      className={`rounded-xl border border-slate-200 bg-slate-50 text-sm dark:border-slate-800 dark:bg-slate-800/40 ${
        compact ? 'px-4 py-3' : 'px-6 py-10 text-center'
      }`}
    >
      <p className={compact ? 'font-medium' : 'text-base font-semibold'}>
        เข้าสู่ระบบด้วย Discord เพื่อ{reason}
      </p>
      <p className="mt-1 text-slate-600 dark:text-slate-300">
        แจ้งเตือนของแต่ละคนแยกกัน และส่งถึงคุณทางข้อความส่วนตัว (DM) ใน Discord
      </p>
      {available ? (
        <a
          href={loginUrl(next)}
          className={`inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 font-medium text-white transition hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none ${
            compact ? 'mt-3' : 'mt-5'
          }`}
        >
          <ChatIcon /> เข้าสู่ระบบด้วย Discord
        </a>
      ) : (
        <p className="mt-3 text-amber-700 dark:text-amber-400">
          เซิร์ฟเวอร์นี้ยังไม่ได้เปิดการเข้าสู่ระบบ (ตั้ง DISCORD_CLIENT_ID และ
          DISCORD_CLIENT_SECRET)
        </p>
      )}
    </div>
  );
}
