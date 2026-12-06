import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { AuthLayout } from './AuthLayout';
import { PasswordForm } from './PasswordForm';
import { LoadingCar } from '../../components/Road';
import { Notice } from '../../components/ui';
import { useAuth } from '../../auth/AuthProvider';
import { Link } from 'react-router';

/** הגעה מקישור האיפוס במייל: Supabase מחבר את המשתמש זמנית, ואז בוחרים סיסמה חדשה */
export default function ResetPassword() {
  const { session, ready, clearRecovering } = useAuth();
  const nav = useNavigate();

  if (!ready) return <LoadingCar />;
  if (!session) {
    return (
      <AuthLayout title="איפוס סיסמה" footer={<Link to="/forgot-password" className="font-medium text-brand">לשלוח קישור חדש</Link>}>
        <Notice tone="pending">הקישור אינו תקף או שפג תוקפו. אפשר לבקש קישור חדש.</Notice>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="בחירת סיסמה חדשה">
      <PasswordForm
        onDone={() => {
          clearRecovering();
          toast.success('הסיסמה עודכנה');
          nav('/', { replace: true });
        }}
      />
    </AuthLayout>
  );
}
