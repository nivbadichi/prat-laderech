import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock3, Send, UserRound } from 'lucide-react';
import { useMe } from '../../auth/AuthProvider';
import { SlotFields, overlaps, type Slot } from '../../components/SlotFields';
import { Button, ButtonLink, Card, Field, Input, Notice, PageHeader, Textarea } from '../../components/ui';
import { Car } from '../../components/Road';
import { rpc } from '../../lib/rpc';
import { errorMessage } from '../../lib/errors';
import { useBlocks } from '../../lib/queries';
import { formatIlPhone } from '../../lib/phone';
import { addDays, fmtDateLong, hhmm, nowIL, validateSlot } from '../../lib/time';
import type { Reservation } from '../../lib/types';

type Details = { purpose: string; approver: string; rank: string; notes: string };

function defaultSlot(): Slot {
  const now = nowIL();
  const late = Number(now.time.slice(0, 2)) >= 19;
  return { date: late ? addDays(now.date, 1) : now.date, pickup: '', ret: '' };
}

export default function NewReservation() {
  const me = useMe();
  const qc = useQueryClient();
  const [slot, setSlot] = useState<Slot>(defaultSlot);
  const [d, setD] = useState<Details>({ purpose: '', approver: '', rank: '', notes: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState<Reservation | null>(null);
  // מזהה קבוע לבקשה: לחיצה כפולה או שליחה חוזרת לא יוצרות בקשה כפולה
  const requestId = useRef(crypto.randomUUID());
  const blocks = useBlocks(slot.date || nowIL().date, slot.date || nowIL().date, Boolean(slot.date));

  const canRequest = Boolean(me.phone && me.sms_consent);

  const submit = useMutation({
    mutationFn: () =>
      rpc<Reservation>('submit_reservation_request', {
        p_date: slot.date,
        p_pickup_time: slot.pickup,
        p_return_time: slot.ret,
        p_purpose: d.purpose.trim(),
        p_approver_name: d.approver.trim(),
        p_approver_rank_role: d.rank.trim(),
        p_notes: d.notes.trim() || null,
        p_client_request_id: requestId.current,
      }),
    onSuccess: (r) => {
      setCreated(r);
      qc.invalidateQueries({ queryKey: ['reservations'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      window.scrollTo({ top: 0 });
    },
    onError: (e) => setServerError(errorMessage(e)),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submit.isPending) return;
    setServerError(null);
    const errs: Record<string, string> = {};
    const slotErr = validateSlot(slot.date, slot.pickup, slot.ret);
    if (slotErr) {
      if (!slot.date) errs.date = slotErr;
      else if (/איסוף/.test(slotErr) && !/החזרה/.test(slotErr)) errs.pickup = slotErr;
      else if (/תאריך|שנה/.test(slotErr)) errs.date = slotErr;
      else errs.ret = slotErr;
    } else if (overlaps(blocks.data, slot)) {
      errs.ret = 'הרכב כבר תפוס בחלק מהשעות האלה. יש לבחור מועד אחר.';
    }
    if (d.purpose.trim().length < 2) errs.purpose = 'יש לכתוב את מטרת הנסיעה';
    if (d.approver.trim().length < 2) errs.approver = 'יש לכתוב את שם הגורם המאשר את היציאה';
    if (d.rank.trim().length < 2) errs.rank = 'יש לכתוב את הדרגה או התפקיד של הגורם המאשר';
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(Object.keys(errs)[0])?.focus();
      return;
    }
    submit.mutate();
  }

  if (created) {
    return (
      <div className="mx-auto max-w-lg">
        <Card className="overflow-hidden text-center">
          <div className="bg-gradient-to-b from-cloud to-white px-6 pt-8 pb-4">
            <Car className="mx-auto w-24" />
          </div>
          <div className="px-5 pb-6 sm:px-8">
            <p className="flex items-center justify-center gap-2 text-xl font-semibold text-ink">
              <CheckCircle2 className="size-6 text-brand" aria-hidden />
              הבקשה נשלחה
            </p>
            <p className="mt-2 text-[15px] text-ink-soft">
              {fmtDateLong(created.date)}, <span className="ltr">{hhmm(created.pickup_time)}–{hhmm(created.return_time)}</span>
            </p>
            <Notice tone="pending" icon={<Clock3 className="size-5" aria-hidden />} className="mt-4 text-start">
              הבקשה ממתינה לאישור המנהל. <strong className="font-semibold">זה עדיין לא אישור לשימוש ברכב.</strong> תקבל/י מייל והתראה ברגע שתתקבל החלטה.
            </Notice>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <ButtonLink to="/reservations" variant="primary">להזמנות שלי</ButtonLink>
              <Button
                variant="secondary"
                onClick={() => {
                  requestId.current = crypto.randomUUID();
                  setCreated(null);
                  setSlot(defaultSlot());
                  setD({ purpose: '', approver: '', rank: '', notes: '' });
                }}
              >
                בקשה נוספת
              </Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="שריון רכב חדש 🚗" sub="ממלאים את הפרטים, והבקשה נשלחת למנהל לאישור." />
      {!canRequest && (
        <Notice tone="pending" className="mb-4">
          לפני שליחת בקשה צריך מספר נייד תקין ואישור לקבלת הודעות במייל.{' '}
          <Link to="/profile" className="font-medium underline underline-offset-4">לעדכון בפרופיל</Link>
        </Notice>
      )}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <Card className="p-4 sm:p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold text-ink">
            <UserRound className="size-5 text-brand" aria-hidden />
            פרטי המבקש
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="שם מלא" htmlFor="name" hint="השימוש ברכב ייחתם על שמך.">
              <Input id="name" value={me.full_name} readOnly disabled />
            </Field>
            <Field label="מספר טלפון" htmlFor="phone">
              <Input id="phone" value={formatIlPhone(me.phone) || 'לא הוגדר'} readOnly disabled dir="ltr" className="text-right" />
            </Field>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-3 font-semibold text-ink">מתי</h2>
          <SlotFields value={slot} onChange={setSlot} errors={errors} blocks={blocks.data} />
          <p className="mt-3 text-sm text-ink-soft">כל הזמנה היא ביום אחד, ולא חוצה חצות.</p>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-3 font-semibold text-ink">פרטי הנסיעה</h2>
          <div className="grid gap-4">
            <Field label="מטרת הנסיעה" htmlFor="purpose" error={errors.purpose}>
              <Textarea id="purpose" rows={2} maxLength={300} value={d.purpose} onChange={(e) => setD({ ...d, purpose: e.target.value })} invalid={!!errors.purpose} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="שם הגורם המאשר את היציאה" htmlFor="approver" error={errors.approver}>
                <Input id="approver" maxLength={80} value={d.approver} onChange={(e) => setD({ ...d, approver: e.target.value })} invalid={!!errors.approver} />
              </Field>
              <Field label="דרגה / תפקיד של הגורם המאשר" htmlFor="rank" error={errors.rank}>
                <Input id="rank" maxLength={80} value={d.rank} onChange={(e) => setD({ ...d, rank: e.target.value })} invalid={!!errors.rank} />
              </Field>
            </div>
            <Field label="הערות נוספות" htmlFor="notes" optional>
              <Textarea id="notes" rows={2} maxLength={1000} value={d.notes} onChange={(e) => setD({ ...d, notes: e.target.value })} />
            </Field>
          </div>
        </Card>

        {serverError && <Notice tone="rejected">{serverError}</Notice>}
        <Button type="submit" size="lg" block loading={submit.isPending} disabled={!canRequest} icon={<Send className="size-5 -scale-x-100" aria-hidden />} className="min-h-14 text-[17px]">
          שליחת הבקשה
        </Button>
        <p className="-mt-2 text-center text-sm text-ink-soft">הבקשה תגיע למנהל. תקבל/י מייל שהיא התקבלה, ומייל נוסף אחרי ההחלטה.</p>
      </form>
    </div>
  );
}
