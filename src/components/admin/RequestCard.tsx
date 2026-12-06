// בקשה ממתינה בתור של המנהל – כל הפרטים + פעולות
import { useState } from 'react';
import { AlertTriangle, Check, Eye, Pencil, X } from 'lucide-react';
import { Button, Card, Notice } from '../ui';
import { TimeRange } from '../ReservationCard';
import { ConflictBox } from './ConflictBox';
import { ReservationAdminModal, useApprove } from './ReservationAdminModal';
import { ReservationEditor } from './ReservationEditor';
import type { AppError } from '../../lib/errors';
import { formatIlPhone } from '../../lib/phone';
import { fmtDateLong, nowIL, timeAgo, todayIL } from '../../lib/time';
import type { Block, Reservation } from '../../lib/types';
import { overlaps } from '../SlotFields';
import { hhmm } from '../../lib/time';

export function RequestCard({ r, blocks }: { r: Reservation; blocks?: Block[] }) {
  const [conflict, setConflict] = useState<AppError | null>(null);
  const [details, setDetails] = useState<'view' | 'reject' | null>(null);
  const [edit, setEdit] = useState(false);
  const approve = useApprove(setConflict);
  const clash = overlaps(blocks, { date: r.date, pickup: hhmm(r.pickup_time), ret: hhmm(r.return_time) });
  const past = r.date < todayIL() || (r.date === todayIL() && hhmm(r.pickup_time) <= nowIL().time);

  return (
    <Card as="li" className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[17px] font-semibold text-ink">{r.requester_name}</p>
          <p className="text-sm text-ink-soft"><span className="ltr">{formatIlPhone(r.phone)}</span> · נשלחה {timeAgo(r.submitted_at)}</p>
        </div>
        <p className="rounded-xl bg-brand-soft px-3 py-1.5 text-[15px] font-medium text-brand-strong">
          {fmtDateLong(r.date)} · <TimeRange start={r.pickup_time} end={r.return_time} />
        </p>
      </div>

      <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-[15px] sm:grid-cols-2">
        <div><dt className="inline text-ink-soft">מטרה: </dt><dd className="inline text-ink">{r.purpose}</dd></div>
        <div><dt className="inline text-ink-soft">חתום על שם: </dt><dd className="inline text-ink">{r.vehicle_signed_to_name}</dd></div>
        <div><dt className="inline text-ink-soft">גורם מאשר: </dt><dd className="inline text-ink">{r.approver_name}</dd></div>
        <div><dt className="inline text-ink-soft">דרגה / תפקיד: </dt><dd className="inline text-ink">{r.approver_rank_role}</dd></div>
        {r.notes && <div className="sm:col-span-2"><dt className="inline text-ink-soft">הערות: </dt><dd className="inline text-ink">{r.notes}</dd></div>}
      </dl>

      {conflict ? (
        <div className="mt-3"><ConflictBox message={conflict.message} conflict={conflict.conflict} /></div>
      ) : clash ? (
        <Notice tone="rejected" icon={<AlertTriangle className="size-5" aria-hidden />} className="mt-3 text-sm">
          המועד חופף ל{clash.kind === 'maintenance' ? 'טיפול' : 'הזמנה מאושרת'} (<span className="ltr">{hhmm(clash.start_time)}–{hhmm(clash.end_time)}</span>). אי אפשר לאשר בלי לפתור קודם את ההתנגשות.
        </Notice>
      ) : past ? (
        <Notice tone="cancelled" className="mt-3 text-sm">מועד הבקשה כבר עבר. אפשר לדחות אותה.</Notice>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="success" loading={approve.isPending} disabled={past} icon={<Check className="size-4" aria-hidden />} onClick={() => { setConflict(null); approve.mutate(r.id); }}>
          אישור
        </Button>
        <Button variant="danger" icon={<X className="size-4" aria-hidden />} onClick={() => setDetails('reject')}>דחייה</Button>
        <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEdit(true)}>עריכה</Button>
        <Button variant="ghost" icon={<Eye className="size-4" aria-hidden />} onClick={() => setDetails('view')}>פרטים מלאים</Button>
      </div>

      {details && <ReservationAdminModal reservation={r} open initialMode={details} onOpenChange={(v) => !v && setDetails(null)} />}
      {edit && <ReservationEditor open reservation={r} onOpenChange={setEdit} />}
    </Card>
  );
}
