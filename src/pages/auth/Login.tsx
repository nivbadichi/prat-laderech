import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { LogIn } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Button, Field, Input, Notice } from '../../components/ui';
import { loginWithIdentifier } from '../../lib/auth';
import { errorMessage } from '../../lib/errors';

export default function Login() {
  const nav = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!identifier.trim() || !password) {
      setError('יש להזין שם משתמש או דוא"ל וסיסמה');
      return;
    }
    setBusy(true);
    try {
      await loginWithIdentifier(identifier.trim(), password);
      nav(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="התחברות"
      sub="בודקים מתי הרכב פנוי ומשריינים בכמה לחיצות."
      footer={
        <>
          עוד אין לך חשבון?{' '}
          <Link to="/register" className="font-medium text-brand underline-offset-4 hover:underline">הרשמה למערכת</Link>
        </>
      }
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {error && <Notice tone="rejected">{error}</Notice>}
        <Field label='שם משתמש או דוא"ל' htmlFor="identifier">
          <Input
            id="identifier"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            dir="ltr"
            className="text-right"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
          />
        </Field>
        <Field label="סיסמה" htmlFor="password">
          <Input id="password" type="password" autoComplete="current-password" dir="ltr" className="text-right" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="-mt-1 text-start">
          <Link to="/forgot-password" className="inline-flex min-h-10 items-center text-sm font-medium text-brand">שכחתי סיסמה</Link>
        </div>
        <Button type="submit" size="lg" block loading={busy} icon={<LogIn className="size-5 rotate-180" aria-hidden />}>
          כניסה
        </Button>
      </form>
    </AuthLayout>
  );
}
