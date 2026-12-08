import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { BellRing, KeyRound, LogOut, Save, Smartphone } from 'lucide-react';
import { useAuth, useMe } from '../../auth/AuthProvider';
import { Badge, Button, ButtonLink, Card, CardHeader, Checkbox, Field, Input, InfoRow, Notice, PageHeader } from '../../components/ui';
import { CONSENT_TEXT } from '../auth/Register';
import { rpc } from '../../lib/rpc';
import { errorMessage } from '../../lib/errors';
import { formatIlPhone, normalizeIlPhone } from '../../lib/phone';
import { fmtDayOf } from '../../lib/time';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../../lib/push';

export default function Profile() {
  const me = useMe();
  const { signOut } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = useState(me.full_name);
  const [phone, setPhone] = useState(formatIlPhone(me.phone));
  const [consent, setConsent] = useState(me.sms_consent);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setName(me.full_name);
    setPhone(formatIlPhone(me.phone));
    setConsent(me.sms_consent);
  }, [me.full_name, me.phone, me.sms_consent]);

  const save = useMutation({
    mutationFn: () => rpc('update_my_profile', { p_full_name: name.trim(), p_phone: normalizeIlPhone(phone), p_sms_consent: consent }),
    onSuccess: () => {
      toast.success('הפרטים נשמרו');
      qc.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = 'יש למלא שם מלא';
    if (!normalizeIlPhone(phone)) errs.phone = 'יש להזין מספר נייד ישראלי תקין, למשל 050-1234567';
    setErrors(errs);
    if (!Object.keys(errs).length) save.mutate();
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <PageHeader title="פרופיל" sub="הפרטים האישיים שלך במערכת." />

      <Card>
        <CardHeader title="פרטים אישיים" />
        <form onSubmit={submit} noValidate className="grid gap-4 p-4 sm:p-5">
          <Field label="שם מלא" htmlFor="name" error={errors.name}>
            <Input id="name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} />
          </Field>
          <Field label="מספר טלפון נייד" htmlFor="phone" error={errors.phone} hint="ישמש את מנהל המערכת ליצירת קשר בנוגע לבקשות שלך.">
            <Input id="phone" type="tel" inputMode="tel" dir="ltr" className="text-right" value={phone} onChange={(e) => setPhone(e.target.value)} invalid={!!errors.phone} />
          </Field>
          <Checkbox checked={consent} onChange={setConsent}>{CONSENT_TEXT}</Checkbox>
          {!consent && <Notice tone="pending" className="text-sm">בלי אישור לקבלת הודעות במייל אי אפשר להגיש בקשות שריון חדשות.</Notice>}
          <div>
            <Button type="submit" loading={save.isPending} icon={<Save className="size-4" aria-hidden />}>שמירת הפרטים</Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader title="החשבון" />
        <dl className="divide-y divide-line px-4 pb-2 sm:px-5">
          <InfoRow label="שם משתמש"><span className="ltr">{me.username}</span></InfoRow>
          <InfoRow label='דוא"ל'><span className="ltr break-all">{me.email}</span></InfoRow>
          <InfoRow label="תפקיד"><Badge tone="info">{me.role === 'ADMIN' ? 'מנהל מערכת' : 'משתמש'}</Badge></InfoRow>
          <InfoRow label="נרשם/ה ב">{fmtDayOf(me.created_at)}</InfoRow>
        </dl>
        <div className="flex flex-wrap gap-2 border-t border-line p-4 sm:px-5">
          <ButtonLink to="/change-password" variant="secondary" icon={<KeyRound className="size-4" aria-hidden />}>החלפת סיסמה</ButtonLink>
          <Button variant="ghost" onClick={signOut} icon={<LogOut className="size-4" aria-hidden />}>יציאה מהמערכת</Button>
        </div>
      </Card>

      <PushCard />
    </div>
  );
}

function PushCard() {
  const [support, setSupport] = useState(pushSupport);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    currentSubscription().then((s) => setOn(Boolean(s))).catch(() => setOn(false));
  }, []);

  async function toggle() {
    setBusy(true);
    try {
      if (on) {
        await disablePush();
        setOn(false);
        toast.success('התראות הדחיפה כובו במכשיר הזה');
      } else {
        await enablePush();
        setOn(true);
        toast.success('התראות הדחיפה הופעלו במכשיר הזה');
      }
    } catch (e) {
      toast.error(e instanceof Error && /[֐-׿]/.test(e.message) ? e.message : errorMessage(e));
      setSupport(pushSupport());
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="התראות במכשיר" icon={<BellRing className="size-5" aria-hidden />} sub="קבלת התראה גם כשהאפליקציה סגורה." />
      <div className="p-4 sm:p-5">
        {support === 'available' ? (
          <Button variant={on ? 'secondary' : 'primary'} loading={busy || on === null} onClick={toggle}>
            {on ? 'כיבוי התראות במכשיר הזה' : 'הפעלת התראות במכשיר הזה'}
          </Button>
        ) : support === 'needs-install' ? (
          <Notice icon={<Smartphone className="size-5" aria-hidden />}>
            באייפון, התראות פועלות רק אחרי הוספת האתר למסך הבית: בספארי לוחצים על כפתור השיתוף ובוחרים "הוספה למסך הבית", ואז פותחים מהאייקון.
          </Notice>
        ) : support === 'denied' ? (
          <Notice tone="pending">ההתראות חסומות בדפדפן. אפשר לאפשר אותן בהגדרות האתר בדפדפן.</Notice>
        ) : support === 'not-configured' ? (
          <Notice tone="cancelled">התראות דחיפה עדיין לא הוגדרו בשרת. ההתראות בתוך האפליקציה והמיילים ממשיכים לעבוד.</Notice>
        ) : (
          <Notice tone="cancelled">הדפדפן הזה לא תומך בהתראות דחיפה. ההתראות בתוך האפליקציה והמיילים ממשיכים לעבוד.</Notice>
        )}
      </div>
    </Card>
  );
}
