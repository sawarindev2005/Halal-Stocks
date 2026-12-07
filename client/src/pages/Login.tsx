import { Navigate, useSearchParams } from 'react-router';
import { loginUrl, useMe } from '../api/client';
import { ErrorState } from '../components/ErrorState';
import { AlertIcon, ChatIcon, LogoIcon } from '../components/icons';
import { Skeleton } from '../components/Skeleton';
import { loginErrorMessage, safeNext } from '../lib/auth';

/** /login?next=/stock/NVDA&error=cancelled — the callback sends people here when login fails. */
export function Login() {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const error = loginErrorMessage(params.get('error'));
  const me = useMe();

  if (me.data?.user) return <Navigate to={next} replace />;

  return (
    <div className="mx-auto max-w-md py-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        <LogoIcon className="text-4xl" />
        <h1 className="mt-4 font-display text-2xl font-semibold">เข้าสู่ระบบ</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          ใช้บัญชี Discord เข้าสู่ระบบเพื่อตั้งแจ้งเตือนราคาของคุณเอง
          บอทจะส่งแจ้งเตือนถึงคุณทางข้อความส่วนตัว (DM)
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
            <Skeleton className="h-11 w-full" />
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
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 font-medium text-white transition hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <ChatIcon /> เข้าสู่ระบบด้วย Discord
            </a>
          ) : (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              เซิร์ฟเวอร์นี้ยังไม่ได้เปิดการเข้าสู่ระบบ ผู้ดูแลต้องตั้ง DISCORD_CLIENT_ID และ
              DISCORD_CLIENT_SECRET ก่อน (ดู docs/discord-bot-setup.md)
            </p>
          )}
        </div>

        <ul className="mt-6 space-y-1.5 border-t border-slate-200 pt-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <li>เราขอเฉพาะชื่อและรูปโปรไฟล์ Discord ไม่เห็นข้อความหรืออีเมลของคุณ</li>
          <li>ดูราคาและกราฟได้โดยไม่ต้องเข้าสู่ระบบ</li>
          <li>ข่าวสรุปรายวันยังส่งเข้าห้องรวมของเซิร์ฟเวอร์ตามเดิม</li>
        </ul>
      </div>
    </div>
  );
}
