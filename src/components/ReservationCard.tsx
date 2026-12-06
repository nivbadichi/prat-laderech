// כרטיס הזמנה בתצוגה האישית של המבקש
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import clsx from 'clsx';
import { CalendarDays, ChevronDown, Clock, PenLine, Target, XCircle } from 'lucide-react';
import type { Reservation, ReservationStatus } from '../lib/types';
import { RESERVATION_STATUS } from '../lib/labels';
import { fmtDateLong, fmtDateTime, hhmm, todayIL } from '../lib/time';
import { rpc } from '../lib/rpc';
import { errorMessage } from '../lib/errors';
import { Badge, Button, Modal, Notice } from './ui';
import { GuidelinesList } from './Guidelines';

export function StatusBadge({ status }: { status: ReservationStatus }) {
  const s = RESERVATION_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function TimeRange({ start, end }: { start: string; end: string }) {
  return (
    <span className="ltr tabular-nums">
      {hhmm(start)}–{hhmm(end)}
    </span>
  );
}


export function ReservationCard({ r }: { r: Reservation }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const upcomingApproved = r.status === 'approved' && r.date >= todayIL();

  const cancel = useMutation({
    mutationFn: () => rpc('cancel_my_request', { p_id: r.id }),
    onSuccess: () => {
      toast.success('הבקשה בוטלה');
      setConfirm(false);
      qc.invalidateQueries({ queryKey: ['reservations'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <li className="rounded-2xl border border-line/70 bg-surface shadow-card">
      <div className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-semibold text-ink">
              <CalendarDays className="size-4 shrink-0 text-brand" aria-hidden />
              {fmtDateLong(r.date)}
            </p>
            <p className="mt-1 flex items-center gap-2 text-[15px] text-ink">
              <Clock className="size-4 shrink-0 text-ink-faint" aria-hidden />
              <TimeRange start={r.pickup_time} end={r.return_time} />
            </p>
          </div>
          <StatusBadge status={r.status} />
        </div>

        <dl className="mt-3 grid gap-1.5 text-[15px]">
          <div className="flex gap-2">
            <dt className="sr-only">מטרת הנסיעה</dt>
            <Target className="mt-1 size-4 shrink-0 text-ink-faint" aria-hidden />
            <dd className="min-w-0 break-words text-ink">{r.purpose}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="sr-only">חתום על שם</dt>
            <PenLine className="mt-1 size-4 shrink-0 text-ink-faint" aria-hidden />
            <dd className="text-ink-soft">השימוש חתום על שם {r.vehicle_signed_to_name}</dd>
          </div>
        </dl>

        {r.status === 'pending' && (
          <Notice tone="pending" className="mt-3 text-sm">הבקשה ממתינה לאישור המנהל. זה עדיין לא אישור לשימוש ברכב.</Notice>
        )}
        {r.status === 'rejected' && r.rejection_reason && (
          <Notice tone="rejected" className="mt-3 text-sm">סיבת הדחייה: {r.rejection_reason}</Notice>
        )}
        {r.status === 'cancelled' && r.cancellation_reason && (
          <Notice tone="cancelled" className="mt-3 text-sm">סיבת הביטול: {r.cancellation_reason}</Notice>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-ink-faint">נשלחה ב-<span className="ltr">{fmtDateTime(r.submitted_at)}</span></p>
          <div className="flex gap-2">
            {upcomingApproved && (
              <Button size="sm" variant="ghost" onClick={() => setShowGuide((v) => !v)} aria-expanded={showGuide}>
                הנחיות החזרה
                <ChevronDown className={clsx('size-4 transition-transform duration-200', showGuide && 'rotate-180')} aria-hidden />
              </Button>
            )}
            {r.status === 'pending' && (
              <Button size="sm" variant="danger" icon={<XCircle className="size-4" aria-hidden />} onClick={() => setConfirm(true)}>
                ביטול הבקשה
              </Button>
            )}
          </div>
        </div>

        {showGuide && (
          <div className="mt-3 rounded-xl bg-cloud/70 p-3.5">
            <GuidelinesList dense />
          </div>
        )}
      </div>

      <Modal
        open={confirm}
        onOpenChange={setConfirm}
        title="לבטל את הבקשה?"
        description={`${fmtDateLong(r.date)}, ${hhmm(r.pickup_time)}–${hhmm(r.return_time)}`}
        footer={
          <>
            <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>כן, לבטל את הבקשה</Button>
            <Button variant="secondary" onClick={() => setConfirm(false)}>השאר את הבקשה</Button>
          </>
        }
      >
        <p className="text-[15px] text-ink-soft">הבקשה תוסר מהתור של המנהל. אפשר תמיד להגיש בקשה חדשה.</p>
      </Modal>
    </li>
  );
}
