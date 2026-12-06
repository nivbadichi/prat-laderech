import { useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { ReservationCard } from '../../components/ReservationCard';
import { ButtonLink, EmptyState, ErrorBox, PageHeader, Segmented } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { useMyReservations } from '../../lib/queries';
import { todayIL } from '../../lib/time';

type Tab = 'upcoming' | 'past';

export default function MyReservations() {
  const { profile } = useAuth();
  const q = useMyReservations(profile?.id);
  const [tab, setTab] = useState<Tab>('upcoming');
  const today = todayIL();
  const all = q.data ?? [];
  const upcoming = all.filter((r) => r.date >= today && r.status !== 'cancelled' && r.status !== 'rejected')
    .sort((a, b) => (a.date + a.pickup_time).localeCompare(b.date + b.pickup_time));
  const past = all.filter((r) => !upcoming.includes(r));
  const list = tab === 'upcoming' ? upcoming : past;

  return (
    <div>
      <PageHeader
        title="ההזמנות שלי"
        sub="כל הבקשות וההזמנות שלך והסטטוס שלהן."
        action={<ButtonLink to="/new" icon={<Plus className="size-5" aria-hidden />}>בקשה חדשה</ButtonLink>}
      />
      <div className="mb-4">
        <Segmented
          label="סינון ההזמנות"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upcoming', label: `קרובות (${upcoming.length})` },
            { value: 'past', label: `קודמות ובוטלו (${past.length})` },
          ]}
        />
      </div>
      {q.isPending ? (
        <LoadingCar />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState icon={<ClipboardList className="size-10" />} title={tab === 'upcoming' ? 'אין הזמנות קרובות' : 'אין הזמנות קודמות'} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((r) => (
            <ReservationCard key={r.id} r={r} />
          ))}
        </ul>
      )}
    </div>
  );
}
