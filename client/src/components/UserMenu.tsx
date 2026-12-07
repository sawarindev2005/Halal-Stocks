import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { loginUrl, useLogout, useMe } from '../api/client';
import { DM_STATUS_INFO, needsDmAttention } from '../lib/auth';
import { LogOutIcon, UserIcon } from './icons';

const itemClass =
  'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 focus-visible:bg-slate-100 focus-visible:outline-none dark:text-slate-200 dark:hover:bg-slate-800 dark:focus-visible:bg-slate-800';

function Avatar({ url, name }: { url: string | null; name: string }) {
  return url ? (
    <img src={url} alt="" className="size-7 rounded-full" referrerPolicy="no-referrer" />
  ) : (
    <span className="flex size-7 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800 dark:bg-brand-700 dark:text-brand-50">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** "Log in" for visitors; the avatar with a small account menu once logged in. */
export function UserMenu() {
  const me = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (me.isPending || me.isError) return null;
  const { user, auth } = me.data;

  if (!user) {
    if (!auth.loginAvailable || location.pathname === '/login') return null;
    return (
      <a
        href={loginUrl(`${location.pathname}${location.search}`)}
        className="ml-1 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium whitespace-nowrap text-white transition hover:bg-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        เข้าสู่ระบบ
      </a>
    );
  }

  const attention = auth.botConfigured && needsDmAttention(user);

  return (
    <div ref={root} className="relative ml-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`บัญชีของ ${user.displayName}${attention ? ' (DM ส่งไม่ถึง)' : ''}`}
        className="relative flex items-center rounded-full p-0.5 transition hover:ring-2 hover:ring-slate-200 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:outline-none dark:hover:ring-slate-700"
      >
        <Avatar url={user.avatarUrl} name={user.displayName} />
        {attention && (
          <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-950" />
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="px-3 py-2">
            <p className="truncate font-medium">{user.displayName}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">@{user.username}</p>
            {auth.botConfigured && (
              <p
                className={`mt-1 text-xs ${
                  attention
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                DM: {DM_STATUS_INFO[user.dmStatus].label}
              </p>
            )}
          </div>
          <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
          <Link to="/settings" role="menuitem" className={itemClass} onClick={() => setOpen(false)}>
            <UserIcon /> บัญชีและการรับแจ้งเตือน
          </Link>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            disabled={logout.isPending}
            onClick={() => logout.mutate(undefined, { onSuccess: () => void navigate('/') })}
          >
            <LogOutIcon /> ออกจากระบบ
          </button>
        </div>
      )}
    </div>
  );
}
