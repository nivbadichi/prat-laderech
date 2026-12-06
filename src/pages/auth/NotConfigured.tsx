import { AuthLayout } from './AuthLayout';
import { Notice } from '../../components/ui';

/** מוצג רק כשהאתר נבנה בלי כתובת ומפתח של Supabase – כדי שלא ייראה כאילו הכול עובד */
export default function NotConfigured() {
  return (
    <AuthLayout title="המערכת עדיין לא חוברה">
      <Notice tone="pending">
        חסרים פרטי החיבור לשרת (VITE_SUPABASE_URL ו-VITE_SUPABASE_ANON_KEY). מנהל המערכת צריך להגדיר אותם לפי ההוראות בקובץ README ולבנות את האתר מחדש.
      </Notice>
    </AuthLayout>
  );
}
