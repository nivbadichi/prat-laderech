// התחברות עם שם משתמש (או דוא"ל) וסיסמה.
// Supabase Auth מכיר רק דוא"ל, ולכן הפונקציה ממפה שם משתמש לדוא"ל בצד השרת.
// רשימת המשתמשים לעולם לא נחשפת: על כל כישלון חוזרת אותה הודעה כללית,
// וניסיונות כושלים מוגבלים (5 לשם משתמש ו-30 לכתובת IP ב-15 דקות).

import { createClient } from 'npm:@supabase/supabase-js@2';
import { anonKey, json, preflight, serviceKey } from '../_shared/http.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const GENERIC = 'שם המשתמש או הסיסמה שגויים';

function clientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ??
    req.headers.get('x-real-ip') ??
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;

  const body = await req.json().catch(() => null);
  const identifier = typeof body?.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!identifier || !password || identifier.length > 254 || password.length > 200) {
    return json({ error: 'יש להזין שם משתמש או דוא"ל וסיסמה' }, 400);
  }

  const admin = createClient(supabaseUrl, serviceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ip = clientIp(req);

  const { data: allowed, error: guardError } = await admin.rpc('auth_login_guard', {
    p_identifier: identifier,
    p_ip: ip,
  });
  if (guardError) return json({ error: 'שגיאת שרת. נסו שוב בעוד רגע' }, 500);
  if (!allowed) {
    return json({ error: 'יותר מדי ניסיונות התחברות. אפשר לנסות שוב בעוד 15 דקות' }, 429);
  }

  let email: string | null = identifier.includes('@') ? identifier : null;
  if (!email) {
    const { data } = await admin.rpc('auth_resolve_email', { p_username: identifier });
    email = typeof data === 'string' ? data : null;
  }

  const record = (success: boolean) =>
    admin.rpc('auth_login_record', { p_identifier: identifier, p_ip: ip, p_success: success });

  if (!email) {
    await record(false);
    // השהיה קצרה כדי שזמן התגובה לא יסגיר אם שם המשתמש קיים
    await new Promise((r) => setTimeout(r, 250 + Math.random() * 200));
    return json({ error: GENERIC }, 401);
  }

  const anon = createClient(supabaseUrl, anonKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (error || !data.session) {
    await record(false);
    if (error?.code === 'email_not_confirmed') {
      return json({ error: 'יש לאשר קודם את כתובת הדוא"ל דרך הקישור שנשלח אליך' }, 403);
    }
    return json({ error: GENERIC }, 401);
  }

  await record(true);
  return json({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
});
