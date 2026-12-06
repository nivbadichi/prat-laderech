import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { MessageSquareText, UserPlus } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { PendingMessage } from './Pending';
import { Button, Checkbox, Field, Input, Notice } from '../../components/ui';
import { PASSWORD_RULE, passwordProblem, register } from '../../lib/auth';
import { errorMessage } from '../../lib/errors';
import { normalizeIlPhone } from '../../lib/phone';

type Form = { full_name: string; phone: string; username: string; email: string; password: string; confirm: string };
const empty: Form = { full_name: '', phone: '', username: '', email: '', password: '', confirm: '' };

export const SMS_CONSENT_TEXT =
  'אני מאשר/ת שמספר הטלפון ישמש לקבלת הודעות SMS תפעוליות על בקשות השימוש ברכב, אישורן או דחייתן, והוראות החזרת הרכב.';

function validate(f: Form, consent: boolean): Partial<Record<keyof Form | 'consent', string>> {
  const e: Partial<Record<keyof Form | 'consent', string>> = {};
  if (f.full_name.trim().length < 2) e.full_name = 'יש למלא שם מלא';
  if (!normalizeIlPhone(f.phone)) e.phone = 'יש להזין מספר נייד ישראלי תקין, למשל 050-1234567';
  if (!/^[a-z0-9._-]{3,30}$/.test(f.username.trim().toLowerCase()))
    e.username = 'שם משתמש באנגלית: 3–30 תווים – אותיות, מספרים, נקודה, מקף או קו תחתון';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'יש להזין כתובת דוא"ל תקינה';
  const pw = passwordProblem(f.password);
  if (pw) e.password = pw;
  if (!e.password && f.password !== f.confirm) e.confirm = 'הסיסמאות אינן זהות';
  if (!consent) e.consent = 'יש לאשר קבלת הודעות SMS תפעוליות כדי להשתמש במערכת';
  return e;
}

export default function Register() {
  const [f, setF] = useState<Form>(empty);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<ReturnType<typeof validate>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ needsEmailConfirm: boolean } | null>(null);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = validate(f, consent);
    setErrors(v);
    setServerError(null);
    if (Object.keys(v).length) {
      document.getElementById(Object.keys(v)[0])?.focus();
      return;
    }
    setBusy(true);
    try {
      const res = await register({
        full_name: f.full_name.trim(),
        phone: normalizeIlPhone(f.phone)!,
        username: f.username.trim().toLowerCase(),
        email: f.email.trim().toLowerCase(),
        password: f.password,
      });
      setDone(res);
    } catch (err) {
      setServerError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthLayout title="ההרשמה התקבלה" footer={<Link to="/login" className="font-medium text-brand">חזרה למסך הכניסה</Link>}>
        <PendingMessage />
        {done.needsEmailConfirm && (
          <Notice className="mt-4">שלחנו אליך גם קישור לאימות כתובת הדוא"ל. יש ללחוץ עליו לפני ההתחברות הראשונה.</Notice>
        )}
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="הרשמה למערכת"
      sub="אחרי ההרשמה, מנהל המערכת יאשר את החשבון."
      footer={<>כבר רשום/ה? <Link to="/login" className="font-medium text-brand underline-offset-4 hover:underline">להתחברות</Link></>}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {serverError && <Notice tone="rejected">{serverError}</Notice>}
        <Field label="שם מלא" htmlFor="full_name" error={errors.full_name}>
          <Input id="full_name" autoComplete="name" value={f.full_name} onChange={set('full_name')} invalid={!!errors.full_name} maxLength={80} />
        </Field>
        <Field label="מספר טלפון נייד" htmlFor="phone" error={errors.phone} hint="ישמש לקבלת הודעות SMS על הבקשות שלך ועל החזרת הרכב.">
          <Input id="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" className="text-right" placeholder="050-1234567" value={f.phone} onChange={set('phone')} invalid={!!errors.phone} />
        </Field>
        <Field label="שם משתמש" htmlFor="username" error={errors.username} hint="באנגלית, לדוגמה dana.cohen">
          <Input id="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} dir="ltr" className="text-right" value={f.username} onChange={set('username')} invalid={!!errors.username} maxLength={30} />
        </Field>
        <Field label='כתובת דוא"ל' htmlFor="email" error={errors.email}>
          <Input id="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" dir="ltr" className="text-right" value={f.email} onChange={set('email')} invalid={!!errors.email} />
        </Field>
        <Field label="סיסמה" htmlFor="password" error={errors.password} hint={PASSWORD_RULE}>
          <Input id="password" type="password" autoComplete="new-password" dir="ltr" className="text-right" value={f.password} onChange={set('password')} invalid={!!errors.password} />
        </Field>
        <Field label="אימות סיסמה" htmlFor="confirm" error={errors.confirm}>
          <Input id="confirm" type="password" autoComplete="new-password" dir="ltr" className="text-right" value={f.confirm} onChange={set('confirm')} invalid={!!errors.confirm} />
        </Field>
        <div>
          <Checkbox id="consent" checked={consent} onChange={setConsent}>
            <MessageSquareText className="me-1 inline size-4 text-brand" aria-hidden />
            {SMS_CONSENT_TEXT}
          </Checkbox>
          {errors.consent && <p role="alert" className="mt-1.5 text-sm text-rejected">{errors.consent}</p>}
        </div>
        <Button type="submit" size="lg" block loading={busy} icon={<UserPlus className="size-5" aria-hidden />}>
          הרשמה
        </Button>
      </form>
    </AuthLayout>
  );
}
