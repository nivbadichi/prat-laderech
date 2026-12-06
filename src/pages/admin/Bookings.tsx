import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CalendarCheck, Plus } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBox, PageHeader } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { DataTable } from '../../components/DataTable';
import { TimeRange } from '../../components/ReservationCard';
import { ReservationAdminModal, useProfileNames } from '../../components/admin/ReservationAdminModal';
import { ReservationEditor } from '../../components/admin/ReservationEditor';
import { useAdminReservations } from '../../lib/queries';
import { formatIlPhone } from '../../lib/phone';
import { fmtDateLong, todayIL } from '../../lib/time';
import type { Reservation } from '../../lib/types';

export default function Bookings() {
  const [params, setParams] = useSearchParams();
  const q = useAdminReservations('upcoming', { from: todayIL() });
  const nameOf = useProfileNames();
  const [open, setOpen] = useState<Reservation | null>(null);
  const creating = params.get('new') === '1';
  const setCreating = (v: boolean) => setParams(v ? { new: '1' } : {}, { replace: true });

  return (
    <div>
      <PageHeader
        title="הזמנות קרובות"
        sub="כל ההזמנות המאושרות מהיום והלאה. לחיצה על הזמנה פותחת פרטים, עריכה וביטול."
        action={<Button icon={<Plus className="size-5" aria-hidden />} onClick={() => setCreating(true)}>שריון ישיר</Button>}
      />
      {q.isPending ? (
        <LoadingCar />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable
          rows={q.data}
          rowKey={(r) => r.id}
          onRowClick={setOpen}
          empty={<Card><EmptyState icon={<CalendarCheck className="size-10" />} title="אין הזמנות מאושרות קרובות" /></Card>}
          cols={[
            { key: 'date', header: 'מועד', primary: true, className: 'w-[22%]', cell: (r) => <>{fmtDateLong(r.date)}<span className="block text-sm font-normal text-ink-soft"><TimeRange start={r.pickup_time} end={r.return_time} /></span></> },
            { key: 'signed', header: 'חתום על שם', cell: (r) => r.vehicle_signed_to_name },
            { key: 'req', header: 'מבקש', cell: (r) => <>{r.requester_name}<span className="block text-sm text-ink-soft ltr text-end md:text-start">{formatIlPhone(r.phone)}</span></> },
            { key: 'purpose', header: 'מטרה', className: 'w-[24%]', cell: (r) => r.purpose },
            { key: 'by', header: 'נוצרה על ידי', cell: (r) => (r.source === 'direct' ? <Badge tone="info">שריון ישיר · {nameOf(r.created_by)}</Badge> : 'בקשת משתמש') },
          ]}
        />
      )}
      {open && <ReservationAdminModal reservation={q.data?.find((x) => x.id === open.id) ?? open} open onOpenChange={(v) => !v && setOpen(null)} />}
      {creating && <ReservationEditor open onOpenChange={setCreating} />}
    </div>
  );
}
