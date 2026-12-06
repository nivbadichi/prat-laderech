import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Button, Field, Input, Notice } from '../../components/ui';
import { requestPasswordReset } from '../../lib/auth';
import { errorMessage } from '../../lib/errors';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('יש להזין את כתובת הדוא"ל שאיתה נרשמת');
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email.trim().toLowerCase());
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="איפוס סיסמה" sub='נשלח אליך קישור לבחירת סיסמה חדשה.' footer={<Link to="/login" className="font-medium text-brand">חזרה למסך הכניסה</Link>}>
      {sent ? (
        <Notice tone="approved" icon={<MailCheck className="size-5" aria-hidden />}>
          אם הכתובת רשומה במערכת, נשלח אליה קישור לאיפוס הסיסמה. הקישור תקף לזמן מוגבל.
        </Notice>
      ) : (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {error && <Notice tone="rejected">{error}</Notice>}
          <Field label='כתובת דוא"ל' htmlFor="email">
            <Input id="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" dir="ltr" className="text-right" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" size="lg" block loading={busy}>שליחת קישור לאיפוס</Button>
        </form>
      )}
    </AuthLayout>
  );
}
