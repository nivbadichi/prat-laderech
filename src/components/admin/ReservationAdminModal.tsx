// פרטי הזמנה מלאים למנהל + כל הפעולות: אישור, דחייה, עריכה, ביטול, הערות ניהוליות והיסטוריה.
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, Check, History, Pencil, X } from 'lucide-react';
import { Button, Field, InfoRow, Modal, Notice, Textarea } from '../ui';
import { StatusBadge, TimeRange } from '../ReservationCard';
import { ConflictBox } from './ConflictBox';
import { ReservationEditor } from './ReservationEditor';
import { useCelebrate } from '../Celebration';
import { rpc } from '../../lib/rpc';
import { AppError, errorMessage, toAppError } from '../../lib/errors';
import { useProfiles, useReservationHistory } from '../../lib/queries';
import { formatIlPhone } from '../../lib/phone';
import { fmtDateLong, fmtDateTime, nowIL, todayIL } from '../../lib/time';
import type { Reservation } from '../../lib/types';

const invalidateAll = (qc: ReturnType<typeof useQueryClient>) =>
  ['reservations', 'blocks', 'emails', 'notifications'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

/** אישור בקשה. האנימציה מופעלת רק כאן, אחרי שהשרת החזיר הצלחה – פעם אחת לכל לחיצה מוצלחת. */
export function useApprove(onConflict?: (e: AppError) => void) {
  const qc = useQueryClient();
  const celebrate = useCelebrate();
  return useMutation({
    mutationFn: (id: string) => rpc<Reservation>('approve_reservation', { p_id: id }),
    onSuccess: () => {
      celebrate();
      invalidateAll(qc);
    },
    onError: (e) => {
      const err = toAppError(e);
      if (err.isConflict && onConflict) onConflict(err);
      else toast.error(err.message);
      invalidateAll(qc);
    },
  });
}

export function useProfileNames() {
  const profiles = useProfiles();
  return (id: string | null | undefined) => (id ? (profiles.data?.find((p) => p.id === id)?.full_name ?? '—') : '—');
}

export function ReservationAdminModal({ reservation: r, open, onOpenChange, initialMode = 'view' }: {
  reservation: Reservation; open: boolean; onOpenChange: (v: boolean) => void; initialMode?: 'view' | 'reject';
}) {
  const qc = useQueryClient();
  const nameOf = useProfileNames();
  const [conflict, setConflict] = useState<AppError | null>(null);
  const [mode, setMode] = useState<'view' | 'reject' | 'cancel' | 'edit'>(initialMode);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [notes, setNotes] = useState(r.admin_notes ?? '');
  const [showHistory, setShowHistory] = useState(false);

  const approve = useApprove(setConflict);
  const past = r.date < todayIL() || (r.date === todayIL() && r.pickup_time.slice(0, 5) <= nowIL().time);

  const reject = useMutation({
    mutationFn: () => rpc('reject_reservation', { p_id: r.id, p_reason: reason.trim() }),
    onSuccess: () => { toast.success('הבקשה נדחתה, והמבקש יקבל הודעה'); invalidateAll(qc); onOpenChange(false); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const cancel = useMutation({
    mutationFn: () => rpc('cancel_reservation', { p_id: r.id, p_reason: reason.trim() || null }),
    onSuccess: () => { toast.success('ההזמנה בוטלה והרכב שוחרר'); invalidateAll(qc); onOpenChange(false); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const saveNotes = useMutation({
    mutationFn: () => rpc('set_reservation_admin_notes', { p_id: r.id, p_admin_notes: notes.trim() || null }),
    onSuccess: () => { toast.success('ההערה נשמרה'); qc.invalidateQueries({ queryKey: ['reservations'] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (mode === 'edit') {
    return <ReservationEditor open={open} onOpenChange={(v) => (v ? null : setMode('view'))} reservation={r} />;
  }

  const reasonStep = mode === 'reject' || mode === 'cancel';

  return (
    <Modal
      open={open}
      onOpenChange={(v) => { onOpenChange(v); if (!v) { setMode('view'); setConflict(null); } }}
      wide
      title={reasonStep ? (mode === 'reject' ? 'דחיית הבקשה' : 'ביטול ההזמנה') : `הזמנה של ${r.requester_name}`}
      description={<>{fmtDateLong(r.date)}, <TimeRange start={r.pickup_time} end={r.return_time} /></>}
      footer={
        reasonStep ? (
          <>
            <Button
              variant="danger"
              loading={reject.isPending || cancel.isPending}
              onClick={() => {
                if (mode === 'reject' && reason.trim().length < 2) return setReasonError('חובה לכתוב סיבת דחייה');
                setReasonError(null);
                if (mode === 'reject') reject.mutate();
                else cancel.mutate();
              }}
            >
              {mode === 'reject' ? 'דחיית הבקשה' : 'ביטול ההזמנה'}
            </Button>
            <Button variant="secondary" onClick={() => setMode('view')}>חזרה</Button>
          </>
        ) : r.status === 'pending' ? (
          <>
            <Button variant="success" loading={approve.isPending} disabled={past} icon={<Check className="size-4" aria-hidden />} onClick={() => { setConflict(null); approve.mutate(r.id, { onSuccess: () => onOpenChange(false) }); }}>
              אישור
            </Button>
            <Button variant="danger" icon={<X className="size-4" aria-hidden />} onClick={() => { setReason(''); setMode('reject'); }}>דחייה</Button>
            <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setMode('edit')}>עריכה</Button>
          </>
        ) : r.status === 'approved' && !past ? (
          <>
            <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setMode('edit')}>עריכה</Button>
            <Button variant="danger" icon={<Ban className="size-4" aria-hidden />} onClick={() => { setReason(''); setMode('cancel'); }}>ביטול ההזמנה</Button>
          </>
        ) : undefined
      }
    >
      {reasonStep ? (
        <div className="grid gap-3 pt-1">
          {mode === 'cancel' && <Notice tone="pending" className="text-sm">הרכב ישוחרר, והמבקש יקבל מייל והתראה שההזמנה בוטלה.</Notice>}
          <Field label={mode === 'reject' ? 'סיבת הדחייה' : 'סיבת הביטול'} htmlFor="reason" optional={mode === 'cancel'} error={reasonError} hint="הסיבה תופיע בהודעה למבקש.">
            <Textarea id="reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} invalid={!!reasonError} autoFocus />
          </Field>
        </div>
      ) : (
        <div className="grid gap-4 pt-1">
          {conflict && <ConflictBox message={conflict.message} conflict={conflict.conflict} />}
          {past && r.status === 'pending' && <Notice tone="cancelled" className="text-sm">מועד הבקשה כבר עבר, ולכן אי אפשר לאשר אותה.</Notice>}
          <dl className="divide-y divide-line">
            <InfoRow label="סטטוס"><StatusBadge status={r.status} /></InfoRow>
            <InfoRow label="שם המבקש">{r.requester_name}</InfoRow>
            <InfoRow label="טלפון"><span className="ltr">{formatIlPhone(r.phone) || '—'}</span></InfoRow>
            <InfoRow label="חתום על שם">{r.vehicle_signed_to_name}</InfoRow>
            <InfoRow label="תאריך ושעות">{fmtDateLong(r.date)}, <TimeRange start={r.pickup_time} end={r.return_time} /></InfoRow>
            <InfoRow label="מטרת הנסיעה">{r.purpose}</InfoRow>
            <InfoRow label="גורם מאשר">{r.approver_name} · {r.approver_rank_role}</InfoRow>
            {r.notes && <InfoRow label="הערות המבקש">{r.notes}</InfoRow>}
            {r.rejection_reason && <InfoRow label="סיבת דחייה">{r.rejection_reason}</InfoRow>}
            {r.cancellation_reason && <InfoRow label="סיבת ביטול">{r.cancellation_reason}</InfoRow>}
            <InfoRow label="נוצרה">
              {r.source === 'direct' ? `שריון ישיר על ידי ${nameOf(r.created_by)}` : 'בקשה של המשתמש'} · <span className="ltr">{fmtDateTime(r.submitted_at)}</span>
            </InfoRow>
            {r.decided_at && <InfoRow label="החלטה">{nameOf(r.decided_by)} · <span className="ltr">{fmtDateTime(r.decided_at)}</span></InfoRow>}
            {r.cancelled_at && <InfoRow label="בוטלה">{nameOf(r.cancelled_by)} · <span className="ltr">{fmtDateTime(r.cancelled_at)}</span></InfoRow>}
          </dl>

          <div className="rounded-xl border border-line p-3.5">
            <Field label="הערות ניהוליות" htmlFor="admin-notes" hint="נראות למנהלים בלבד.">
              <Textarea id="admin-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Button size="sm" variant="secondary" className="mt-2" loading={saveNotes.isPending} disabled={(r.admin_notes ?? '') === notes} onClick={() => saveNotes.mutate()}>
              שמירת ההערה
            </Button>
          </div>

          <div>
            <Button size="sm" variant="ghost" icon={<History className="size-4" aria-hidden />} onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
              {showHistory ? 'הסתרת היסטוריית השינויים' : 'היסטוריית השינויים'}
            </Button>
            {showHistory && <ReservationHistory id={r.id} />}
          </div>
        </div>
      )}
    </Modal>
  );
}

const CHANGE_LABEL: Record<string, string> = {
  created: 'הבקשה נוצרה',
  updated: 'עדכון פרטים',
  status_pending: 'הוחזרה להמתנה',
  status_approved: 'אושרה',
  status_rejected: 'נדחתה',
  status_cancelled: 'בוטלה',
};

const FIELD_LABEL: Record<string, string> = {
  date: 'תאריך', pickup_time: 'איסוף', return_time: 'החזרה', purpose: 'מטרה', vehicle_signed_to_name: 'חתום על שם',
  approver_name: 'גורם מאשר', approver_rank_role: 'דרגה / תפקיד', notes: 'הערות', admin_notes: 'הערה ניהולית',
  requester_name: 'שם המבקש', phone: 'טלפון', status: 'סטטוס', rejection_reason: 'סיבת דחייה', cancellation_reason: 'סיבת ביטול',
};
const SKIP = ['updated_at', 'revision', 'decided_at', 'decided_by', 'cancelled_at', 'cancelled_by'];

function ReservationHistory({ id }: { id: string }) {
  const q = useReservationHistory(id);
  const nameOf = useProfileNames();
  if (q.isPending) return <p className="p-2 text-sm text-ink-soft">טוען…</p>;
  if (!q.data?.length) return <p className="p-2 text-sm text-ink-soft">אין שינויים רשומים.</p>;
  return (
    <ol className="mt-2 flex flex-col gap-2 border-s-2 border-line ps-4">
      {q.data.map((h) => {
        const changed = h.change_type !== 'created' && h.new_values ? Object.keys(h.new_values).filter((k) => !SKIP.includes(k)) : [];
        return (
          <li key={h.id} className="text-sm">
            <p className="font-medium text-ink">{CHANGE_LABEL[h.change_type] ?? h.change_type} · {nameOf(h.changed_by)}</p>
            <p className="text-ink-faint ltr text-end">{fmtDateTime(h.created_at)}</p>
            {changed.length > 0 && (
              <p className="text-ink-soft">
                {changed.map((k) => `${FIELD_LABEL[k] ?? k}: ${String(h.old_values?.[k] ?? '—')} ← ${String(h.new_values?.[k] ?? '—')}`).join(' · ')}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
