// התחברות בשם משתמש או בדוא"ל דרך פונקציית השרת login (שממפה שם משתמש לדוא"ל בצד השרת).
import { SUPABASE_ANON_KEY, functionsUrl, supabase } from './supabase';
import { AppError, OFFLINE_MESSAGE } from './errors';

export async function loginWithIdentifier(identifier: string, password: string) {
  if (!navigator.onLine) throw new AppError(OFFLINE_MESSAGE, { code: 'OFFLINE' });
  let res: Response;
  try {
    res = await fetch(functionsUrl('login'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ identifier, password }),
    });
  } catch {
    throw new AppError('לא ניתן להתחבר לשרת כרגע. בדקו את החיבור ונסו שוב.', { code: 'NETWORK' });
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) {
    throw new AppError(body.error ?? 'ההתחברות נכשלה. נסו שוב.', { code: String(res.status) });
  }
  const { error } = await supabase.auth.setSession({
    access_token: body.access_token,
    refresh_token: body.refresh_token,
  });
  if (error) throw new AppError('ההתחברות נכשלה. נסו שוב.');
}

export type RegisterInput = {
  full_name: string;
  phone: string; // כבר בפורמט +972
  username: string;
  email: string;
  password: string;
};

export async function register(input: RegisterInput) {
  if (!navigator.onLine) throw new AppError(OFFLINE_MESSAGE, { code: 'OFFLINE' });
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: `${location.origin}/login`,
      data: { full_name: input.full_name, username: input.username, phone: input.phone, sms_consent: true },
    },
  });
  if (error) {
    const m = error.message ?? '';
    const code = (error as { code?: string }).code ?? '';
    if (code === 'user_already_exists' || /already registered|already exists/i.test(m)) {
      throw new AppError('כתובת הדוא"ל הזו כבר רשומה במערכת. אפשר להתחבר או לאפס סיסמה.');
    }
    if (/Database error saving new user/i.test(m) || code === 'unexpected_failure') {
      throw new AppError('לא ניתן להשלים את ההרשמה. ייתכן ששם המשתמש כבר תפוס – נסו שם משתמש אחר.');
    }
    if (code === 'weak_password' || /password/i.test(m)) {
      throw new AppError('הסיסמה חלשה מדי. יש להשתמש לפחות ב-8 תווים, עם אותיות גדולות, קטנות ומספרים.');
    }
    if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || /rate limit/i.test(m)) {
      throw new AppError('נשלחו יותר מדי בקשות הרשמה. נסו שוב בעוד כמה דקות.');
    }
    if (/invalid.*email|email.*invalid/i.test(m)) throw new AppError('כתובת הדוא"ל אינה תקינה.');
    throw new AppError('ההרשמה נכשלה. נסו שוב בעוד רגע.');
  }
  // כשמופעל אישור דוא"ל אין סשן עד לחיצה על הקישור; בכל מקרה החשבון ממתין לאישור מנהל.
  return { needsEmailConfirm: !data.session };
}

export async function requestPasswordReset(email: string) {
  if (!navigator.onLine) throw new AppError(OFFLINE_MESSAGE, { code: 'OFFLINE' });
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${location.origin}/reset-password`,
  });
  // לא מגלים אם הכתובת קיימת; מציגים שגיאה רק כשמדובר בהגבלת קצב
  if (error && /rate limit/i.test(error.message)) {
    throw new AppError('נשלחו יותר מדי בקשות. נסו שוב בעוד כמה דקות.');
  }
}

export const PASSWORD_RULE = 'לפחות 8 תווים, עם אות גדולה, אות קטנה ומספר (באנגלית)';
export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'הסיסמה צריכה להכיל לפחות 8 תווים';
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw)) return `הסיסמה צריכה להכיל ${PASSWORD_RULE}`;
  return null;
}

/** כניסה ראשונה של המנהל: כתובת דוא"ל וסיסמה קבועה נשמרות יחד בצד השרת */
export async function completeFirstSetup(email: string, password: string) {
  if (!navigator.onLine) throw new AppError(OFFLINE_MESSAGE, { code: 'OFFLINE' });
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError('יש להתחבר מחדש למערכת.');
  let res: Response;
  try {
    res = await fetch(functionsUrl('first-setup'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new AppError('לא ניתן להתחבר לשרת כרגע. בדקו את החיבור ונסו שוב.', { code: 'NETWORK' });
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.ok) throw new AppError(body.error ?? 'שמירת הפרטים נכשלה. נסו שוב.', { code: String(res.status) });
  // החלפת הסיסמה מנתקת את הכניסה עם הסיסמה הזמנית, ולכן נכנסים מחדש עם הפרטים החדשים
  try {
    await loginWithIdentifier(email, password);
  } catch {
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    throw new AppError('הפרטים נשמרו. יש להתחבר שוב עם הכתובת והסיסמה החדשות.');
  }
}

export async function changePassword(newPassword: string) {
  if (!navigator.onLine) throw new AppError(OFFLINE_MESSAGE, { code: 'OFFLINE' });
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === 'same_password') throw new AppError('הסיסמה החדשה חייבת להיות שונה מהסיסמה הנוכחית.');
    if (code === 'weak_password') throw new AppError(`הסיסמה חלשה מדי: ${PASSWORD_RULE}.`);
    if (code === 'reauthentication_needed') throw new AppError('מטעמי אבטחה יש להתחבר מחדש ואז להחליף סיסמה.');
    throw new AppError('החלפת הסיסמה נכשלה. נסו שוב.');
  }
  const { error: e2 } = await supabase.rpc('mark_password_changed');
  if (e2) throw new AppError('הסיסמה הוחלפה, אבל לא הצלחנו לעדכן את החשבון. רעננו את הדף.');
}
