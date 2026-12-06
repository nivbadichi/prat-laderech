import { useState, type FormEvent } from 'react';
import { Button, Field, Input, Notice } from '../../components/ui';
import { PASSWORD_RULE, changePassword, passwordProblem } from '../../lib/auth';
import { errorMessage } from '../../lib/errors';

export function PasswordForm({ onDone, submitLabel = 'שמירת הסיסמה החדשה' }: { onDone: () => void; submitLabel?: string }) {
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const p = passwordProblem(pw);
    if (p) return setError(p);
    if (pw !== confirm) return setError('הסיסמאות אינן זהות');
    setError(null);
    setBusy(true);
    try {
      await changePassword(pw);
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
      <Field label="סיסמה חדשה" htmlFor="new-password" hint={PASSWORD_RULE}>
        <Input id="new-password" type="password" autoComplete="new-password" dir="ltr" className="text-right" value={pw} onChange={(e) => setPw(e.target.value)} />
      </Field>
      <Field label="אימות הסיסמה החדשה" htmlFor="confirm-password">
        <Input id="confirm-password" type="password" autoComplete="new-password" dir="ltr" className="text-right" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" block loading={busy}>{submitLabel}</Button>
    </form>
  );
}
