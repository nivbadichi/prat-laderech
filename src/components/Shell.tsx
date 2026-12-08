// מסגרת האפליקציה: סרגל עליון, ניווט תחתון בטלפון, ניווט צדדי במחשב והודעת "אין חיבור".
import { Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import clsx from 'clsx';
import {
  Bell, BookOpen, CalendarDays, ClipboardList, History, Home, LayoutDashboard, LogOut, Menu,
  Mail, ScrollText, Settings, User, Users, Wrench, WifiOff, CalendarCheck,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { useAdminReservations, useNotifications } from '../lib/queries';
import { useOnline } from '../lib/hooks';
import { useRealtime } from '../lib/realtime';
import { Car } from './Road';
import { LoadingCar } from './Road';
import { Brigade7Moment, useSevenTaps } from './Brigade7';
import { Modal } from './ui';

type Item = { to: string; label: string; icon: ReactNode; end?: boolean; count?: number };

function Count({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="absolute -top-1 left-1/2 ms-2.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rejected-dot px-1 text-[11px] font-semibold leading-none text-white ltr">
      {n > 99 ? '99+' : n}
    </span>
  );
}

export function Shell() {
  const { profile, isAdmin, signOut } = useAuth();
  useRealtime(profile?.id, isAdmin);
  const online = useOnline();
  const qc = useQueryClient();
  const wasOffline = useRef(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();

  const notifications = useNotifications(profile?.id);
  const unread = notifications.data?.filter((n) => !n.read).length ?? 0;
  const pending = useAdminReservations('pending', { enabled: isAdmin });
  const pendingCount = isAdmin ? (pending.data?.length ?? 0) : 0;

  // כשהחיבור חוזר: טוענים הכול מחדש ומציגים את המצב העדכני
  useEffect(() => {
    if (!online) wasOffline.current = true;
    else if (wasOffline.current) {
      wasOffline.current = false;
      qc.invalidateQueries();
      toast.success('החיבור חזר – הנתונים עודכנו');
    }
  }, [online, qc]);

  useEffect(() => setMoreOpen(false), [location.pathname]);

  const icon = (I: typeof Home) => <I className="size-[22px]" strokeWidth={1.9} aria-hidden />;

  const userItems: Item[] = [
    { to: '/', label: 'בית', icon: icon(Home), end: true },
    { to: '/calendar', label: 'לוח שנה', icon: icon(CalendarDays) },
    { to: '/reservations', label: 'ההזמנות שלי', icon: icon(ClipboardList) },
    { to: '/notifications', label: 'התראות', icon: icon(Bell), count: unread },
    { to: '/profile', label: 'פרופיל', icon: icon(User) },
  ];
  const adminMain: Item[] = [
    { to: '/admin', label: 'לוח בקרה', icon: icon(LayoutDashboard), end: true },
    { to: '/admin/requests', label: 'בקשות', icon: icon(ClipboardList), count: pendingCount },
    { to: '/calendar', label: 'לוח שנה', icon: icon(CalendarDays) },
    { to: '/notifications', label: 'התראות', icon: icon(Bell), count: unread },
  ];
  const adminMore: Item[] = [
    { to: '/admin/bookings', label: 'הזמנות ושריון ישיר', icon: icon(CalendarCheck) },
    { to: '/admin/users', label: 'משתמשים', icon: icon(Users) },
    { to: '/admin/maintenance', label: 'טיפולים וחסימות', icon: icon(Wrench) },
    { to: '/admin/emails', label: 'מיילים', icon: icon(Mail) },
    { to: '/admin/history', label: 'היסטוריה וייצוא', icon: icon(History) },
    { to: '/admin/audit', label: 'יומן פעילות', icon: icon(ScrollText) },
    { to: '/admin/settings', label: 'הגדרות רכב', icon: icon(Settings) },
    { to: '/guidelines', label: 'הנחיות החזרת הרכב', icon: icon(BookOpen) },
    { to: '/profile', label: 'פרופיל', icon: icon(User) },
  ];
  const sideItems: Item[] = isAdmin ? [...adminMain, ...adminMore] : [...userItems.slice(0, 3), { to: '/guidelines', label: 'הנחיות החזרת הרכב', icon: icon(BookOpen) }, ...userItems.slice(3)];

  return (
    <div className="min-h-dvh lg:flex">
      {/* ניווט צדדי – מחשב */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-line bg-surface/80 px-3 py-5 lg:flex">
        <Brand />
        <nav aria-label="ניווט ראשי" className="mt-6 flex flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:thin]">
          {sideItems.map((it) => (
            <NavLink
              key={it.to + it.label}
              to={it.to}
              end={it.end}
              className={({ isActive }) =>
                clsx(
                  'flex min-h-10 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors duration-150',
                  isActive ? 'bg-brand-soft font-medium text-brand-strong' : 'text-ink-soft hover:bg-cloud hover:text-ink',
                )
              }
            >
              {it.icon}
              <span className="flex-1">{it.label}</span>
              {!!it.count && <span className="rounded-full bg-rejected-dot px-2 py-0.5 text-xs font-semibold text-white ltr">{it.count}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="mt-4 border-t border-line pt-4">
          <p className="truncate px-3 text-sm font-medium text-ink">{profile?.full_name}</p>
          <p className="truncate px-3 text-xs text-ink-soft">{isAdmin ? 'מנהל מערכת' : 'משתמש'}</p>
          <button onClick={signOut} className="mt-2 flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-[15px] text-ink-soft hover:bg-cloud hover:text-ink">
            <LogOut className="size-5" aria-hidden />
            יציאה
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* סרגל עליון – טלפון */}
        <header className="pt-safe sticky top-0 z-30 border-b border-line/70 bg-canvas/90 backdrop-blur-md lg:hidden">
          <div className="px-safe flex h-14 items-center justify-between">
            <Brand compact />
            <NavLink to="/notifications" aria-label={unread ? `התראות, ${unread} חדשות` : 'התראות'} className="relative grid size-11 place-items-center rounded-full text-ink-soft hover:bg-cloud">
              <Bell className="size-[22px]" aria-hidden />
              {unread > 0 && <span className="absolute top-2 left-2.5 size-2.5 rounded-full border-2 border-canvas bg-rejected-dot" />}
            </NavLink>
          </div>
        </header>

        {!online && (
          <div role="alert" className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 flex items-start gap-2 border-b border-pending/20 bg-pending-bg px-4 py-2.5 text-sm text-pending lg:top-0">
            <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>אין חיבור לאינטרנט. מוצגים הנתונים האחרונים שנטענו. אי אפשר לשלוח בקשות או לבצע פעולות עד שהחיבור יחזור.</span>
          </div>
        )}

        <main className="px-safe mx-auto w-full max-w-5xl pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pt-6 lg:px-8 lg:pb-12">
          <Suspense fallback={<LoadingCar />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* ניווט תחתון – טלפון */}
      <nav aria-label="ניווט ראשי" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {(isAdmin ? adminMain : userItems).map((it) => (
            <NavLink
              key={it.to}
              to={it.to}
              end={it.end}
              className={({ isActive }) =>
                clsx('relative flex min-h-16 flex-col items-center justify-center gap-1 text-[11.5px] transition-colors duration-150', isActive ? 'font-medium text-brand' : 'text-ink-soft')
              }
            >
              {({ isActive }) => (
                <>
                  <span className={clsx('relative grid h-7 w-12 place-items-center rounded-full transition-colors duration-150', isActive && 'bg-brand-soft')}>
                    {it.icon}
                    <Count n={it.count} />
                  </span>
                  {it.label}
                </>
              )}
            </NavLink>
          ))}
          {isAdmin && (
            <button onClick={() => setMoreOpen(true)} className="flex min-h-16 flex-col items-center justify-center gap-1 text-[11.5px] text-ink-soft">
              <span className="grid h-7 w-12 place-items-center">{icon(Menu)}</span>
              תפריט ניהול
            </button>
          )}
        </div>
      </nav>

      {isAdmin && (
        <Modal open={moreOpen} onOpenChange={setMoreOpen} title="תפריט ניהול">
          <div className="grid grid-cols-2 gap-2 pb-2">
            {adminMore.map((it) => (
              <NavLink
                key={it.to}
                to={it.to}
                className={({ isActive }) =>
                  clsx('flex min-h-14 items-center gap-2.5 rounded-xl border px-3 text-[15px]', isActive ? 'border-brand/30 bg-brand-soft text-brand-strong' : 'border-line text-ink')
                }
              >
                <span className="text-brand">{it.icon}</span>
                {it.label}
              </NavLink>
            ))}
            <button onClick={signOut} className="col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-xl text-[15px] text-ink-soft hover:bg-cloud">
              <LogOut className="size-5" aria-hidden />
              יציאה מהמערכת
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  const [egg, setEgg] = useState(0);
  const tap = useSevenTaps(useCallback(() => setEgg((n) => n + 1), []));
  return (
    <NavLink to="/" className="flex items-center gap-2.5 rounded-xl px-1" aria-label="פרט לדרך – מסך הבית">
      <span className="grid size-10 place-items-center rounded-xl bg-brand-soft" onClick={tap}>
        <Car className="w-8" />
      </span>
      {egg > 0 && <Brigade7Moment key={egg} />}
      <span className="leading-tight">
        <span className="block text-[17px] font-semibold text-ink">פרט לדרך</span>
        {!compact && <span className="block text-xs text-ink-soft">מערכת שריון הרכב של מחלקת פרט</span>}
      </span>
    </NavLink>
  );
}

