import { ClipboardList } from 'lucide-react';
import { Card, EmptyState, ErrorBox, PageHeader } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { RequestCard } from '../../components/admin/RequestCard';
import { useAdminReservations, useBlocks } from '../../lib/queries';
import { addDays, todayIL } from '../../lib/time';

export default function Requests() {
  const today = todayIL();
  const q = useAdminReservations('pending');
  const blocks = useBlocks(addDays(today, -1), addDays(today, 366));
  const list = q.data ?? [];
  const current = list.filter((r) => r.date >= today);
  const stale = list.filter((r) => r.date < today);

  return (
    <div>
      <PageHeader title="בקשות ממתינות" sub="אישור, דחייה או עריכה. כל אישור נבדק מחדש מול לוח הזמנים בשרת." />
      {q.isPending ? (
        <LoadingCar />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : list.length === 0 ? (
        <Card><EmptyState icon={<ClipboardList className="size-10" />} title="אין בקשות שממתינות">בקשות חדשות יופיעו כאן מיד כשיישלחו.</EmptyState></Card>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {current.map((r) => <RequestCard key={r.id} r={r} blocks={blocks.data} />)}
          </ul>
          {stale.length > 0 && (
            <>
              <h2 className="mt-8 mb-3 text-lg font-semibold text-ink">בקשות שהמועד שלהן עבר</h2>
              <ul className="flex flex-col gap-3">
                {stale.map((r) => <RequestCard key={r.id} r={r} blocks={blocks.data} />)}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
