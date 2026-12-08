import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ShieldCheck } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { PasswordForm } from './PasswordForm';
import { FirstSetupForm } from './FirstSetupForm';
import { Card, Notice, PageHeader } from '../../components/ui';

/** forced: בכניסה הראשונה של מנהל עם סיסמה ראשונית – חובה לקבוע דוא"ל וסיסמה לפני שממשיכים */
export default function ChangePassword({ forced }: { forced?: boolean }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const done = async () => {
    await qc.invalidateQueries({ queryKey: ['profile'] });
    toast.success('הסיסמה הוחלפה בהצלחה');
    nav('/', { replace: true });
  };

  if (forced) {
    const setupDone = async () => {
      await qc.invalidateQueries({ queryKey: ['profile'] });
      toast.success('הפרטים נשמרו. מעכשיו נכנסים עם הסיסמה החדשה');
      nav('/', { replace: true });
    };
    return (
      <AuthLayout title="הגדרה ראשונה של החשבון">
        <Notice tone="info" icon={<ShieldCheck className="size-5" aria-hidden />} className="mb-4">
          זו כניסה ראשונה עם סיסמה זמנית. יש לקבוע עכשיו את כתובת הדוא"ל שלך ואת הסיסמה הקבועה.
        </Notice>
        <FirstSetupForm onDone={setupDone} />
      </AuthLayout>
    );
  }
  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="החלפת סיסמה" />
      <Card className="p-5">
        <PasswordForm onDone={done} />
      </Card>
    </div>
  );
}
