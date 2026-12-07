import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { Me, MeResponse } from '@shared/types';
import { useDeleteAccount, useDmTest, useLogout, useMe, useUpdateMe } from '../api/client';
import { ErrorState } from '../components/ErrorState';
import { AlertIcon, CheckIcon, LogOutIcon, SendIcon, TrashIcon } from '../components/icons';
import { LoginPrompt } from '../components/LoginPrompt';
import { Skeleton } from '../components/Skeleton';
import { alertErrorMessage } from '../lib/alerts';
import { DM_STATUS_INFO } from '../lib/auth';
import { formatDate, formatDateTime } from '../lib/format';

const buttonClass =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

function Card({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="font-display text-lg">{title}</h2>
      {description && (
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>
      )}
      {children && <div className="mt-4 space-y-3 text-sm">{children}</div>}
    </section>
  );
}

/** /settings — where alerts go (DM status, test, fallback) and the account itself. */
export function Settings() {
  const me = useMe();
  const [params] = useSearchParams();

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-[2.25rem]">
          บัญชีและการรับแจ้งเตือน
        </h1>
      </div>

      {me.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : me.isError ? (
        <ErrorState
          message={me.error.message}
          onRetry={() => void me.refetch()}
          retrying={me.isFetching}
        />
      ) : !me.data.user ? (
        <LoginPrompt reason="ตั้งค่าการรับแจ้งเตือน" />
      ) : (
        <>
          {params.get('welcome') && (
            <p
              role="status"
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              ยินดีต้อนรับ {me.data.user.displayName} — ส่ง DM ทดสอบด้านล่างก่อน
              เพื่อให้แน่ใจว่าแจ้งเตือนจะถึงคุณ
            </p>
          )}
          <DeliveryCard user={me.data.user} auth={me.data.auth} />
          <Card
            title="ข่าวสรุปรายวัน"
            description="ข่าวสรุปหุ้นชาริอะห์ทุกเช้าส่งเข้าห้องข่าวรวมของเซิร์ฟเวอร์ Discord ทุกคนในเซิร์ฟเวอร์เห็นเหมือนกัน ไม่ได้ส่งทาง DM"
          />

          <AccountCard user={me.data.user} />
        </>
      )}
    </div>
  );
}

function DeliveryCard({ user, auth }: { user: Me; auth: MeResponse['auth'] }) {
  const dmTest = useDmTest();
  const update = useUpdateMe();
  const info = DM_STATUS_INFO[user.dmStatus];

  if (!auth.botConfigured) {
    return (
      <Card title="การรับแจ้งเตือน">
        <p className="text-slate-600 dark:text-slate-300">
          {auth.fallbackAvailable
            ? 'เซิร์ฟเวอร์นี้ยังไม่มีบอทส่ง DM แจ้งเตือนของคุณจะส่งเข้าห้องแจ้งเตือนรวม พร้อมแท็กชื่อคุณ'
            : 'เซิร์ฟเวอร์ยังไม่ได้เชื่อมต่อ Discord กฎที่ตั้งไว้จะถูกบันทึก แต่ยังไม่ส่งแจ้งเตือน'}
        </p>
      </Card>
    );
  }

  const badgeClass =
    info.tone === 'ok'
      ? 'bg-up text-white'
      : info.tone === 'warn'
        ? 'bg-amber-500 text-white'
        : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300';
  const showInvite = auth.inviteUrl && user.dmStatus !== 'ok';

  return (
    <Card title="การรับแจ้งเตือน">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-slate-50 p-3.5 dark:bg-slate-800/60">
        <div className="flex items-start gap-3">
          <span className={`grid size-8 shrink-0 place-items-center rounded-full ${badgeClass}`}>
            {info.tone === 'ok' ? <CheckIcon /> : <AlertIcon />}
          </span>
          <div>
            <p className="font-medium">ข้อความส่วนตัว (DM): {info.label}</p>
            {user.dmCheckedAt && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                ตรวจล่าสุด {formatDateTime(user.dmCheckedAt)}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          className={buttonClass}
          onClick={() => dmTest.mutate()}
          disabled={dmTest.isPending}
        >
          <SendIcon className={dmTest.isPending ? 'animate-pulse' : ''} /> ส่ง DM ทดสอบ
        </button>
      </div>
      <p className="text-slate-600 dark:text-slate-300">{info.help}</p>

      <div aria-live="polite">
        {dmTest.isSuccess &&
          (dmTest.data.ok ? (
            <p className="text-emerald-700 dark:text-emerald-400">
              ส่งแล้ว ดูข้อความจากบอทใน Discord ของคุณ
            </p>
          ) : (
            <p className="text-amber-700 dark:text-amber-400">
              ส่งไม่ถึง: {DM_STATUS_INFO[dmTest.data.dmStatus].label}
            </p>
          ))}
        {dmTest.isError && (
          <p className="text-red-700 dark:text-red-400">{alertErrorMessage(dmTest.error)}</p>
        )}
      </div>

      {showInvite && (
        <a
          href={auth.inviteUrl!}
          target="_blank"
          rel="noreferrer"
          className="inline-block font-medium text-brand-700 hover:underline dark:text-brand-400"
        >
          เข้าร่วมเซิร์ฟเวอร์ Discord ของบอท
        </a>
      )}

      {auth.fallbackAvailable && (
        <label className="flex items-start gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-brand-600"
            checked={user.dmFallback}
            disabled={update.isPending}
            onChange={(e) => update.mutate({ dmFallback: e.target.checked })}
          />
          <span>
            <span className="font-medium">ถ้า DM ส่งไม่ถึง ให้ส่งเข้าห้องแจ้งเตือนรวมแทน</span>
            <span className="block text-slate-500 dark:text-slate-400">
              ข้อความจะแท็กชื่อคุณ และคนอื่นในห้องจะเห็นหุ้นที่คุณตั้งแจ้งเตือนไว้
            </span>
            {update.isError && (
              <span className="block text-red-700 dark:text-red-400">
                {alertErrorMessage(update.error)}
              </span>
            )}
          </span>
        </label>
      )}
    </Card>
  );
}

function AccountCard({ user }: { user: Me }) {
  const logout = useLogout();
  const remove = useDeleteAccount();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const goHome = { onSuccess: () => void navigate('/') };

  return (
    <Card title="บัญชี">
      <div className="flex items-center gap-3">
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt="" className="size-12 rounded-full" />
        ) : (
          <span className="flex size-12 items-center justify-center rounded-full bg-brand-100 text-lg font-semibold text-brand-800 dark:bg-brand-700 dark:text-brand-50">
            {user.displayName.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div>
          <p className="font-medium">{user.displayName}</p>
          <p className="text-slate-500 dark:text-slate-400">
            @{user.username} · เริ่มใช้ {formatDate(user.createdAt)} ·{' '}
            <Link to="/alerts" className="text-brand-700 hover:underline dark:text-brand-400">
              แจ้งเตือน {user.alertCount} กฎ
            </Link>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
        <button
          type="button"
          className={buttonClass}
          onClick={() => logout.mutate(undefined, goHome)}
          disabled={logout.isPending}
        >
          <LogOutIcon /> ออกจากระบบ
        </button>
        {!confirming ? (
          <button
            type="button"
            className={`${buttonClass} text-red-700 dark:text-red-400`}
            onClick={() => setConfirming(true)}
          >
            <TrashIcon /> ลบบัญชี
          </button>
        ) : (
          <div
            role="alertdialog"
            aria-label="ยืนยันการลบบัญชี"
            className="w-full rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/40"
          >
            <p className="text-red-900 dark:text-red-100">
              ลบบัญชีและแจ้งเตือนทั้ง {user.alertCount} กฎถาวร กู้คืนไม่ได้
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
                onClick={() => remove.mutate(undefined, goHome)}
                disabled={remove.isPending}
              >
                <TrashIcon /> ลบบัญชีถาวร
              </button>
              <button type="button" className={buttonClass} onClick={() => setConfirming(false)}>
                ยกเลิก
              </button>
            </div>
            {remove.isError && (
              <p className="mt-2 text-red-700 dark:text-red-400">
                {alertErrorMessage(remove.error)}
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
