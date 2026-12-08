import { Link } from 'react-router';
import clsx from 'clsx';
import { CalendarCheck, ChevronLeft, ClipboardList, MessageSquareWarning, Plus, UserPlus, Wrench } from 'lucide-react';
import { ButtonLink, Card, CardHeader, Notice, Spinner } from '../../components/ui';
import { VehicleStatusCard } from '../../components/VehicleStatusCard';
import { PendingUsers } from '../../components/admin/PendingUsers';
import { RequestCard } from '../../components/admin/RequestCard';
import { useAdminReservations, useBlocks, useMaintenance, useProfiles, useEmails } from '../../lib/queries';
import { useDispatchStatus } from '../../lib/dispatch';
import { addDays, fmtDateLong, hhmm, todayIL } from '../../lib/time';
import { MAINTENANCE_CATEGORY } from '../../lib/labels';

function Kpi({ label, value, hint, to, icon, tone, className }: { label: string; value: number | string; hint?: string; to: string; icon: React.ReactNode; tone: 'pending' | 'approved' | 'maintenance'; className?: string }) {
  return (
    <Link to={to} className={clsx('group rounded-2xl border border-line/70 bg-surface p-4 shadow-card transition-colors duration-150 hover:bg-cloud/40', className)}>
      <div className="flex items-center justify-between">
        <span className={clsx('grid size-10 place-items-center rounded-xl', tone === 'pending' && 'bg-pending-bg text-pending', tone === 'approved' && 'bg-approved-bg text-approved', tone === 'maintenance' && 'bg-rejected-bg text-rejected')}>
          {icon}
        </span>
        <ChevronLeft className="size-4 text-ink-faint transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden />
      </div>
      <p className="mt-3 text-3xl font-semibold tabular-nums text-ink">{value}</p>
      <p className="text-[15px] text-ink">{label}</p>
      {hint && <p className="mt-0.5 text-sm text-ink-soft">{hint}</p>}
    </Link>
  );
}

export default function Dashboard() {
  const today = todayIL();
  const pending = useAdminReservations('pending');
  const upcoming = useAdminReservations('upcoming', { from: today });
  const maint = useMaintenance('upcoming', { from: today });
  const profiles = useProfiles();
  const failed = useEmails('failed');
  const status = useDispatchStatus();
  const blocks = useBlocks(today, addDays(today, 366));

  const pendingUsers = (profiles.data ?? []).filter((p) => p.approval_status === 'pending');
  const soonMaint = (maint.data ?? []).filter((m) => m.date <= addDays(today, 14));
  const pendingList = (pending.data ?? []).filter((r) => r.date >= today);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">לוח בקרה</h1>
          <p className="mt-1 text-[15px] text-ink-soft">פרט לדרך – כל מה שקורה עם הרכב, במקום אחד.</p>
        </div>
        <ButtonLink to="/admin/bookings?new=1" icon={<Plus className="size-5" aria-hidden />}>שריון ישיר</ButtonLink>
      </div>

      {status.data && !status.data.email.configured && (
        <Notice tone="pending" icon={<MessageSquareWarning className="size-5" aria-hidden />}>
          שליחת המיילים לעובדים עדיין לא מחוברת, ולכן מיילים לא יוצאים. ההתראות באתר ובטלפון ממשיכות לעבוד.{' '}
          <Link to="/admin/emails" className="-my-2 inline-block py-2 font-medium underline underline-offset-4">לפרטים</Link>
        </Notice>
      )}
      {(failed.data?.length ?? 0) > 0 && (
        <Notice tone="rejected" icon={<MessageSquareWarning className="size-5" aria-hidden />}>
          {failed.data!.length} מיילים לא נשלחו. <Link to="/admin/emails" className="-my-2 inline-block py-2 font-medium underline underline-offset-4">לבדיקה ולניסיון חוזר</Link>
        </Notice>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="בקשות ממתינות" value={pending.data ? pendingList.length : '…'} to="/admin/requests" tone="pending" icon={<ClipboardList className="size-5" aria-hidden />} />
        <Kpi label="הזמנות מאושרות" hint="מהיום והלאה" value={upcoming.data?.length ?? '…'} to="/admin/bookings" tone="approved" icon={<CalendarCheck className="size-5" aria-hidden />} />
        <div className="order-first col-span-2 lg:order-none lg:col-span-1">
          <VehicleStatusCard compact />
        </div>
        <Kpi
          label="טיפולים קרובים"
          hint={soonMaint[0] ? `הקרוב: ${fmtDateLong(soonMaint[0].date)}` : 'ב-14 הימים הקרובים'}
          value={maint.data ? soonMaint.length : '…'}
          to="/admin/maintenance"
          className="col-span-2 lg:col-span-1"
          tone="maintenance"
          icon={<Wrench className="size-5" aria-hidden />}
        />
      </div>

      <Card>
        <CardHeader title="משתמשים חדשים שממתינים לאישור" icon={<UserPlus className="size-5" aria-hidden />} action={<Link to="/admin/users" className="flex min-h-10 items-center text-sm font-medium text-brand">לכל המשתמשים</Link>} />
        <div className="p-4 sm:p-5">{profiles.isPending ? <Spinner /> : <PendingUsers users={pendingUsers} />}</div>
      </Card>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">בקשות שממתינות להחלטה</h2>
          <Link to="/admin/requests" className="flex min-h-10 items-center gap-1 text-sm font-medium text-brand">לכל הבקשות<ChevronLeft className="size-4" aria-hidden /></Link>
        </div>
        {pending.isPending ? (
          <Spinner />
        ) : pendingList.length === 0 ? (
          <Card className="p-6 text-center text-[15px] text-ink-soft">אין בקשות שממתינות. 🎉</Card>
        ) : (
          <ul className="flex flex-col gap-3">
            {pendingList.slice(0, 3).map((r) => <RequestCard key={r.id} r={r} blocks={blocks.data} />)}
          </ul>
        )}
      </section>

      {soonMaint.length > 0 && (
        <Card>
          <CardHeader title="טיפולים וחסימות קרובים" icon={<Wrench className="size-5" aria-hidden />} />
          <ul className="divide-y divide-line px-4 pb-2 sm:px-5">
            {soonMaint.map((m) => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2 py-3">
                <span className="text-[15px] text-ink">{MAINTENANCE_CATEGORY[m.category]} · {m.reason}</span>
                <span className="text-sm text-ink-soft">{fmtDateLong(m.date)}, <span className="ltr">{hhmm(m.start_time)}–{hhmm(m.end_time)}</span></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
