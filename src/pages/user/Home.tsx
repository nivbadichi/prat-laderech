import { Link } from 'react-router';
import { Bell, BookOpen, ChevronLeft, ClipboardList } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { VehicleStatusCard } from '../../components/VehicleStatusCard';
import { ReservationCard } from '../../components/ReservationCard';
import { ButtonLink, Card, CardHeader, EmptyState, ErrorBox, Spinner } from '../../components/ui';
import { useMyReservations, useNotifications } from '../../lib/queries';
import { timeAgo, todayIL } from '../../lib/time';
import { Car } from '../../components/Road';

export default function Home() {
  const { profile } = useAuth();
  const mine = useMyReservations(profile?.id);
  const notes = useNotifications(profile?.id);
  const today = todayIL();
  const upcoming = (mine.data ?? []).filter((r) => r.date >= today && (r.status === 'pending' || r.status === 'approved'))
    .sort((a, b) => (a.date + a.pickup_time).localeCompare(b.date + b.pickup_time));
  const recentNotes = (notes.data ?? []).slice(0, 4);
  const firstName = profile?.full_name.split(' ')[0];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">שלום {firstName} 👋</h1>
        <p className="mt-1 text-[15px] text-ink-soft">פרט לדרך – מערכת שריון הרכב של מחלקת פרט</p>
      </div>

      <VehicleStatusCard />

      <ButtonLink to="/new" size="lg" block className="min-h-14 text-[17px]">
        שריון רכב חדש 🚗
      </ButtonLink>

      <Card>
        <CardHeader
          title="ההזמנות שלי"
          icon={<ClipboardList className="size-5" aria-hidden />}
          action={<Link to="/reservations" className="flex min-h-10 items-center gap-1 text-sm font-medium text-brand">לכל ההזמנות<ChevronLeft className="size-4" aria-hidden /></Link>}
        />
        <div className="p-4 sm:p-5">
          {mine.isPending ? (
            <Spinner />
          ) : mine.isError ? (
            <ErrorBox error={mine.error} onRetry={() => mine.refetch()} />
          ) : upcoming.length === 0 ? (
            <EmptyState icon={<Car className="w-16" />} title="אין לך כרגע הזמנות קרובות">
              כשתגיש/י בקשה, היא תופיע כאן עם הסטטוס שלה.
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-3">
              {upcoming.slice(0, 3).map((r) => (
                <ReservationCard key={r.id} r={r} />
              ))}
            </ul>
          )}
        </div>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader
            title="התראות אחרונות"
            icon={<Bell className="size-5" aria-hidden />}
            action={<Link to="/notifications" className="flex min-h-10 items-center gap-1 text-sm font-medium text-brand">לכל ההתראות<ChevronLeft className="size-4" aria-hidden /></Link>}
          />
          <div className="p-4 sm:p-5">
            {notes.isPending ? (
              <Spinner />
            ) : recentNotes.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-soft">אין התראות חדשות.</p>
            ) : (
              <ul className="divide-y divide-line">
                {recentNotes.map((n) => (
                  <li key={n.id} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className={'mt-2 size-2 shrink-0 rounded-full ' + (n.read ? 'bg-transparent' : 'bg-brand')} aria-hidden />
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium text-ink">{n.title}</p>
                      <p className="text-sm text-ink-soft">{n.message}</p>
                      <p className="mt-0.5 text-xs text-ink-faint">{timeAgo(n.created_at)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Link to="/guidelines" className="group flex items-center gap-4 rounded-2xl border border-line/70 bg-surface p-5 shadow-card transition-colors duration-150 hover:bg-cloud/50">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand">
            <BookOpen className="size-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-ink">הנחיות שימוש והחזרת הרכב</span>
            <span className="mt-0.5 block text-sm text-ink-soft">מקום ההחזרה, דלק, ניקיון ומה עושים בתקלה</span>
          </span>
          <ChevronLeft className="size-5 text-ink-faint transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
