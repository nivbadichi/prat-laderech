import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Clock3, LogOut, XCircle } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Button, Notice } from '../../components/ui';
import { useAuth } from '../../auth/AuthProvider';

export function PendingMessage() {
  return (
    <Notice tone="pending" icon={<Clock3 className="size-5" aria-hidden />}>
      נרשמת בהצלחה! החשבון שלך ממתין לאישור מנהל המערכת. תקבל התראה לאחר אישור החשבון.
    </Notice>
  );
}

/** משתמש שעדיין לא אושר (או שהושבת) לא נכנס למערכת – רק המסך הזה */
export default function Pending() {
  const { profile, signOut } = useAuth();
  const qc = useQueryClient();
  // בודקים מדי פעם אם המנהל כבר אישר את החשבון
  useEffect(() => {
    const id = setInterval(() => qc.invalidateQueries({ queryKey: ['profile'] }), 15_000);
    return () => clearInterval(id);
  }, [qc]);
  const rejected = profile?.approval_status === 'rejected';
  const disabled = profile?.approval_status === 'approved' && !profile.active;

  return (
    <AuthLayout
      title={rejected ? 'ההרשמה לא אושרה' : disabled ? 'החשבון מושבת' : 'החשבון ממתין לאישור'}
      sub={profile ? `שלום ${profile.full_name}` : undefined}
    >
      {rejected ? (
        <Notice tone="rejected" icon={<XCircle className="size-5" aria-hidden />}>
          מנהל המערכת לא אישר את ההרשמה.
          {profile?.approval_note && <> סיבה: {profile.approval_note}.</>} לפרטים נוספים אפשר לפנות למנהל המערכת.
        </Notice>
      ) : disabled ? (
        <Notice tone="cancelled">החשבון שלך הושבת על ידי מנהל המערכת. לפרטים אפשר לפנות אליו.</Notice>
      ) : (
        <>
          <PendingMessage />
          <p className="mt-3 text-sm text-ink-soft">המסך יתעדכן מעצמו ברגע שהחשבון יאושר.</p>
        </>
      )}
      <Button variant="secondary" block className="mt-5" onClick={signOut} icon={<LogOut className="size-4" aria-hidden />}>
        יציאה
      </Button>
    </AuthLayout>
  );
}
