// מעקב אחר המיילים לעובדים: למי, לאיזו כתובת, על איזו הזמנה, סטטוס, ניסיונות ושגיאה. ניסיון חוזר בלי כפילויות.
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import clsx from 'clsx';
import { ChevronDown, Mail, MailCheck, MailWarning, RotateCcw } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBox, Notice, PageHeader, Segmented, Spinner } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { useProfileNames } from '../../components/admin/ReservationAdminModal';
import { useEmailAttempts, useEmails } from '../../lib/queries';
import { read, rpc } from '../../lib/rpc';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/errors';
import { checkEmailConnection, runDispatch, useDispatchStatus } from '../../lib/dispatch';
import { EMAIL_STATUS, EMAIL_TYPE } from '../../lib/labels';
import { fmtDateTime, slotText } from '../../lib/time';
import type { EmailMessage, Reservation } from '../../lib/types';

// טווח שעות בתוך עברית מוצג הפוך בלי סימני כיוון – אותו תיקון שנעשה במייל עצמו
const fixTimeRanges = (s: string) => s.replace(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/g, '$1‎–‎$2');

type Filter = 'all' | 'failed' | 'pending' | 'sent';
type ResInfo = Pick<Reservation, 'id' | 'date' | 'pickup_time' | 'return_time' | 'requester_name'>;

function useLinkedReservations(ids: string[]) {
  return useQuery({
    queryKey: ['reservations', 'by-ids', ids],
    enabled: ids.length > 0,
    queryFn: () =>
      read<ResInfo[]>(supabase.from('reservations').select('id, date, pickup_time, return_time, requester_name').in('id', ids)),
  });
}

const CHECK_RESULT: Record<string, string> = {
  connect: 'לא הצלחנו להגיע לשרת הדואר של Gmail. כדאי לנסות שוב בעוד כמה דקות.',
  password_missing: 'השרת מגיע ל-Gmail, אבל סיסמת האפליקציה עוד לא הוגדרה.',
  login: 'Gmail דחה את ההתחברות. כנראה שסיסמת האפליקציה שגויה או בוטלה, וצריך להדביק סיסמה חדשה.',
};

export default function EmailsPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const q = useEmails(filter);
  const status = useDispatchStatus();
  const nameOf = useProfileNames();
  const rows = q.data ?? [];
  const ids = useMemo(() => [...new Set(rows.map((m) => m.reservation_id).filter((x): x is string => !!x))].sort(), [rows]);
  const linked = useLinkedReservations(ids);
  const resById = new Map((linked.data ?? []).map((r) => [r.id, r]));
  const email = status.data?.email;

  const check = useMutation({
    mutationFn: checkEmailConnection,
    onSuccess: (r) => {
      if (r.ok) toast.success('החיבור ל-Gmail תקין. מיילים חדשים ייצאו מיד.');
      else toast.error(CHECK_RESULT[r.step] ?? 'בדיקת החיבור נכשלה', { description: r.error });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="מיילים לעובדים" sub="כל מייל שהמערכת שלחה לעובד על ההזמנה שלו: למי, מתי, ומה קרה איתו." />

      {email && !email.configured && (
        <Notice tone="pending" icon={<MailWarning className="size-5" aria-hidden />}>
          שליחת המיילים עדיין לא מחוברת (חסרה סיסמת האפליקציה של Gmail), ולכן המיילים לא יוצאים. ההתראות באתר ובטלפון
          ממשיכות לעבוד כרגיל. אחרי ההגדרה אפשר לשלוח שוב כל מייל שנכשל.
        </Notice>
      )}
      {email && email.configured && email.devMode && (
        <Notice tone="info" icon={<Mail className="size-5" aria-hidden />}>
          מצב פיתוח: המיילים נרשמים ביומן השרת ומסומנים כנשלחו, אבל לא יוצאים באמת.
        </Notice>
      )}
      {email && email.configured && !email.devMode && (
        <Notice tone="info" icon={<MailCheck className="size-5" aria-hidden />}>
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>המיילים יוצאים מהכתובת <span className="ltr font-medium">{email.sender}</span>.</span>
            <Button size="sm" variant="ghost" loading={check.isPending} onClick={() => check.mutate()}>
              בדיקת חיבור
            </Button>
          </span>
        </Notice>
      )}
      {status.isError && <Notice tone="pending">לא הצלחנו לבדוק את מצב שירות השליחה כרגע.</Notice>}

      <div className="overflow-x-auto">
        <Segmented
          label="סינון לפי סטטוס"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'הכול' },
            { value: 'failed', label: 'נכשלו' },
            { value: 'pending', label: 'ממתינים' },
            { value: 'sent', label: 'נשלחו' },
          ]}
        />
      </div>

      {q.isPending ? (
        <LoadingCar />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={<Mail className="size-10" />} title={filter === 'failed' ? 'אין מיילים שנכשלו' : 'אין מיילים להצגה'} />
        </Card>
      ) : (
        <ul className="grid gap-3">
          {rows.map((m) => (
            <EmailCard key={m.id} m={m} name={nameOf(m.recipient_user_id)} res={m.reservation_id ? resById.get(m.reservation_id) : undefined} />
          ))}
        </ul>
      )}
    </div>
  );
}

function EmailCard({ m, name, res }: { m: EmailMessage; name: string; res?: ResInfo }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const s = EMAIL_STATUS[m.status];
  const retry = useMutation({
    mutationFn: async () => {
      await rpc('retry_email', { p_id: m.id });
      await runDispatch();
    },
    onSuccess: () => {
      toast.success('המייל חזר לתור לשליחה');
      qc.invalidateQueries({ queryKey: ['emails'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <li className="rounded-2xl border border-line/70 bg-surface shadow-card">
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-ink">
              {name !== '—' ? name : res?.requester_name ?? 'נמען ללא חשבון'}
              <span className="block break-all text-right text-[15px] font-normal text-ink-soft ltr">{m.recipient_email}</span>
            </p>
            <p className="mt-0.5 text-sm text-ink-soft">
              {EMAIL_TYPE[m.message_type]}
              {res && <> · הזמנה ל-<span className="ltr">{slotText(res.date, res.pickup_time, res.return_time)}</span></>}
            </p>
          </div>
          <Badge tone={s.tone}>{s.label}</Badge>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
          <div><dt className="text-ink-faint">נוצר</dt><dd className="text-ink ltr text-right">{fmtDateTime(m.created_at)}</dd></div>
          <div><dt className="text-ink-faint">נשלח</dt><dd className="text-ink ltr text-right">{m.sent_at ? fmtDateTime(m.sent_at) : '—'}</dd></div>
          <div><dt className="text-ink-faint">ניסיונות</dt><dd className="text-ink">{m.attempt_count} מתוך {m.max_attempts}</dd></div>
        </dl>

        {m.last_error && (
          <Notice tone="rejected" className="mt-3 text-sm">שגיאה אחרונה: <span className="break-words">{m.last_error}</span></Notice>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            תוכן וניסיונות
            <ChevronDown className={clsx('size-4 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
          </Button>
          {m.status === 'failed' && (
            <Button size="sm" variant="secondary" icon={<RotateCcw className="size-4" aria-hidden />} loading={retry.isPending} onClick={() => retry.mutate()}>
              ניסיון שליחה חוזר
            </Button>
          )}
        </div>

        {open && (
          <div className="mt-3 grid gap-3">
            <div className="rounded-xl bg-cloud/70 p-3.5 text-[15px] leading-relaxed text-ink">
              <p className="font-semibold">{fixTimeRanges(m.subject)}</p>
              <p className="mt-2 whitespace-pre-line">{fixTimeRanges(m.message_content)}</p>
            </div>
            <Attempts id={m.id} />
          </div>
        )}
      </div>
    </li>
  );
}

function Attempts({ id }: { id: string }) {
  const q = useEmailAttempts(id);
  if (q.isPending) return <Spinner label="טוען ניסיונות…" />;
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data.length) return <p className="text-sm text-ink-soft">עדיין לא היה ניסיון שליחה.</p>;
  return (
    <ol className="grid gap-1.5 text-sm">
      {q.data.map((a) => (
        <li key={a.id} className="flex flex-wrap gap-x-3 gap-y-0.5">
          <span className="font-medium text-ink">ניסיון {a.attempt_no}</span>
          <span className="text-ink-soft ltr">{fmtDateTime(a.started_at)}</span>
          <span className={a.success ? 'text-approved' : a.success === false ? 'text-rejected' : 'text-ink-soft'}>
            {a.success ? 'הצליח' : a.success === false ? 'נכשל' : 'בתהליך'}
          </span>
          {a.provider && <span className="text-ink-faint">{a.provider}</span>}
          {a.error && <span className="w-full break-words text-rejected">{a.error}</span>}
        </li>
      ))}
    </ol>
  );
}
