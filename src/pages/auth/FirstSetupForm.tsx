import { useState, type FormEvent } from 'react';
import { Button, Field, Input, Notice } from '../../components/ui';
import { PASSWORD_RULE, completeFirstSetup, passwordProblem } from '../../lib/auth';
import { errorMessage } from '../../lib/errors';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** כניסה ראשונה של המנהל: הוא בוחר בעצמו את כתובת הדוא"ל ואת הסיסמה הקבועה */
export function FirstSetupForm({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [emailAgain, setEmailAgain] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const addr = email.trim().toLowerCase();
    if (!EMAIL_RE.test(addr)) return setError('כתובת הדוא"ל אינה תקינה');
    if (addr !== emailAgain.trim().toLowerCase()) return setError('שתי כתובות הדוא"ל אינן זהות');
    const p = passwordProblem(pw);
    if (p) return setError(p);
    if (pw !== confirm) return setError('הסיסמאות אינן זהות');
    setError(null);
    setBusy(true);
    try {
      await completeFirstSetup(addr, pw);
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {error && <Notice tone="rejected">{error}</Notice>}
      <Field label='כתובת הדוא"ל שלך' htmlFor="setup-email" hint="לכתובת הזו יגיעו הודעות המערכת וקישור לאיפוס סיסמה">
        <Input id="setup-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" dir="ltr" className="text-right" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label='אימות כתובת הדוא"ל' htmlFor="setup-email-again">
        <Input id="setup-email-again" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" dir="ltr" className="text-right" value={emailAgain} onChange={(e) => setEmailAgain(e.target.value)} />
      </Field>
      <Field label="סיסמה חדשה" htmlFor="new-password" hint={PASSWORD_RULE}>
        <Input id="new-password" type="password" autoComplete="new-password" dir="ltr" className="text-right" value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <Field label="אימות הסיסמה החדשה" htmlFor="confirm-password">
        <Input id="confirm-password" type="password" autoComplete="new-password" dir="ltr" className="text-right" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" block loading={busy}>שמירה והמשך</Button>
    </form>
  );
}
