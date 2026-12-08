// טופס מנהל: עריכת הזמנה קיימת או שריון ישיר חדש. הבדיקה האמיתית של חפיפה נעשית בשרת בנעילה.
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Save } from 'lucide-react';
import { Button, Field, Input, Modal, Notice, Select, Textarea } from '../ui';
import { SlotFields, type Slot } from '../SlotFields';
import { ConflictBox } from './ConflictBox';
import { rpc } from '../../lib/rpc';
import { AppError, toAppError } from '../../lib/errors';
import { useBlocks, useProfiles } from '../../lib/queries';
import { formatIlPhone, normalizeIlPhone } from '../../lib/phone';
import { hhmm, todayIL, validateSlot } from '../../lib/time';
import type { Reservation } from '../../lib/types';

type F = {
  userId: string;
  requester: string;
  phone: string;
  signed: string;
  purpose: string;
  approver: string;
  rank: string;
  notes: string;
  adminNotes: string;
};

export function ReservationEditor({ open, onOpenChange, reservation }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  reservation?: Reservation; // בלי הזמנה = שריון ישיר חדש
}) {
  const qc = useQueryClient();
  const editing = Boolean(reservation);
  const profiles = useProfiles(!editing);
  const users = useMemo(() => (profiles.data ?? []).filter((p) => p.active), [profiles.data]);
  const requestId = useRef(crypto.randomUUID());

  const [slot, setSlot] = useState<Slot>(() =>
    reservation
      ? { date: reservation.date, pickup: hhmm(reservation.pickup_time), ret: hhmm(reservation.return_time) }
      : { date: todayIL(), pickup: '', ret: '' },
  );
  const [f, setF] = useState<F>(() => ({
    userId: reservation?.user_id ?? '',
    requester: reservation?.requester_name ?? '',
    phone: formatIlPhone(reservation?.phone),
    signed: reservation?.vehicle_signed_to_name ?? '',
    purpose: reservation?.purpose ?? '',
    approver: reservation?.approver_name ?? '',
    rank: reservation?.approver_rank_role ?? '',
    notes: reservation?.notes ?? '',
    adminNotes: reservation?.admin_notes ?? '',
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<AppError | null>(null);
  const blocks = useBlocks(slot.date || todayIL(), slot.date || todayIL(), Boolean(slot.date));

  const set = (k: keyof F) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  function pickUser(id: string) {
    const u = users.find((x) => x.id === id);
    setF((p) => ({
      ...p,
      userId: id,
      requester: u ? u.full_name : p.requester,
      phone: u ? formatIlPhone(u.phone) : p.phone,
      signed: u && (!p.signed || p.signed === p.requester) ? u.full_name : p.signed,
    }));
  }

  const save = useMutation({
    mutationFn: () => {
      const common = {
        p_date: slot.date,
        p_pickup_time: slot.pickup,
        p_return_time: slot.ret,
        p_purpose: f.purpose.trim(),
        p_vehicle_signed_to_name: f.signed.trim() || f.requester.trim(),
        p_approver_name: f.approver.trim(),
        p_approver_rank_role: f.rank.trim(),
        p_notes: f.notes.trim() || null,
        p_admin_notes: f.adminNotes.trim() || null,
        p_requester_name: f.requester.trim() || null,
        p_phone: f.phone.trim() ? normalizeIlPhone(f.phone) : null,
      };
      return editing
        ? rpc<Reservation>('update_reservation', { p_id: reservation!.id, ...common })
        : rpc<Reservation>('create_direct_reservation', { p_user_id: f.userId || null, ...common, p_client_request_id: requestId.current });
    },
    onSuccess: () => {
      toast.success(editing ? 'ההזמנה עודכנה' : 'השריון נוצר ונשמר');
      requestId.current = crypto.randomUUID();
      ['reservations', 'blocks', 'emails', 'notifications'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onOpenChange(false);
    },
    onError: (e) => setFailure(toAppError(e)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (save.isPending) return;
    setFailure(null);
    const errs: Record<string, string> = {};
    const timeChanged = !reservation || slot.date !== reservation.date || slot.pickup !== hhmm(reservation.pickup_time) || slot.ret !== hhmm(reservation.return_time);
    const slotErr = timeChanged ? validateSlot(slot.date, slot.pickup, slot.ret) : null;
    if (slotErr) errs[/החזרה/.test(slotErr) ? 'ret' : /איסוף/.test(slotErr) ? 'pickup' : 'date'] = slotErr;
    if (f.requester.trim().length < 2) errs.requester = 'יש למלא את שם המבקש';
    if (f.phone.trim() && !normalizeIlPhone(f.phone)) errs.phone = 'מספר נייד ישראלי לא תקין';
    if (f.purpose.trim().length < 2) errs.purpose = 'יש לכתוב את מטרת הנסיעה';
    if (f.approver.trim().length < 2) errs.approver = 'יש לכתוב את שם הגורם המאשר';
    if (f.rank.trim().length < 2) errs.rank = 'יש לכתוב דרגה / תפקיד';
    setErrors(errs);
    if (!Object.keys(errs).length) save.mutate();
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      wide
      title={editing ? 'עריכת הזמנה' : 'שריון ישיר'}
      description={editing ? 'שינוי תאריך או שעות נבדק מחדש מול כל השריונים והטיפולים.' : 'ההזמנה נשמרת כמאושרת. אם היא על שם משתמש רשום, יישלח אליו מייל עם הפרטים והנחיות ההחזרה.'}
      footer={
        <>
          <Button type="submit" form="reservation-editor" loading={save.isPending} icon={<Save className="size-4" aria-hidden />}>
            {editing ? 'שמירת השינויים' : 'יצירת השריון'}
          </Button>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>ביטול</Button>
        </>
      }
    >
      <form id="reservation-editor" onSubmit={submit} noValidate className="grid gap-4 pt-1">
        {failure && (failure.conflict ? <ConflictBox message={failure.message} conflict={failure.conflict} /> : <Notice tone="rejected">{failure.message}</Notice>)}

        {!editing && (
          <Field label="משתמש במערכת" htmlFor="user" hint="אפשר להשאיר ריק ולמלא שם וטלפון ידנית.">
            <Select id="user" value={f.userId} onChange={(e) => pickUser(e.target.value)}>
              <option value="">ללא משתמש רשום</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>{u.full_name} ({u.username})</option>
              ))}
            </Select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="שם המבקש" htmlFor="requester" error={errors.requester}>
            <Input id="requester" maxLength={80} value={f.requester} onChange={set('requester')} invalid={!!errors.requester} />
          </Field>
          <Field label="מספר טלפון" htmlFor="ed-phone" error={errors.phone}>
            <Input id="ed-phone" type="tel" inputMode="tel" dir="ltr" className="text-right" value={f.phone} onChange={set('phone')} invalid={!!errors.phone} />
          </Field>
        </div>
        <Field label="השימוש ברכב חתום על שם" htmlFor="signed" hint="ברירת המחדל: שם המבקש.">
          <Input id="signed" maxLength={80} value={f.signed} onChange={set('signed')} placeholder={f.requester} />
        </Field>

        <SlotFields value={slot} onChange={setSlot} errors={errors} blocks={blocks.data} />

        <Field label="מטרת הנסיעה" htmlFor="ed-purpose" error={errors.purpose}>
          <Textarea id="ed-purpose" rows={2} maxLength={300} value={f.purpose} onChange={set('purpose')} invalid={!!errors.purpose} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="שם הגורם המאשר" htmlFor="ed-approver" error={errors.approver}>
            <Input id="ed-approver" maxLength={80} value={f.approver} onChange={set('approver')} invalid={!!errors.approver} />
          </Field>
          <Field label="דרגה / תפקיד" htmlFor="ed-rank" error={errors.rank}>
            <Input id="ed-rank" maxLength={80} value={f.rank} onChange={set('rank')} invalid={!!errors.rank} />
          </Field>
        </div>
        <Field label="הערות המבקש" htmlFor="ed-notes" optional>
          <Textarea id="ed-notes" rows={2} maxLength={1000} value={f.notes} onChange={set('notes')} />
        </Field>
        <Field label="הערות ניהוליות" htmlFor="ed-admin-notes" optional hint="נראות למנהלים בלבד.">
          <Textarea id="ed-admin-notes" rows={2} maxLength={2000} value={f.adminNotes} onChange={set('adminNotes')} />
        </Field>
      </form>
    </Modal>
  );
}
