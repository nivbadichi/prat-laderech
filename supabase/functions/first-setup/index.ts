// הגדרה ראשונה של חשבון המנהל: בכניסה הראשונה, עם הסיסמה הזמנית, המנהל בוחר בעצמו
// את כתובת הדוא"ל שלו ואת הסיסמה הקבועה. שני השינויים נעשים כאן יחד, בצד השרת,
// והחובה להחליף סיסמה מוסרת רק אחרי ששניהם הצליחו.
// פועל רק לחשבון שעדיין מסומן "חובה להחליף סיסמה" (נוצר בסקריפט ההקמה), ולכן אי אפשר
// להשתמש בו כדי לשנות כתובת של חשבון רגיל.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, preflight, serviceKey } from '../_shared/http.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function passwordProblem(pw: string): string | null {
  if (pw.length < 8 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/[0-9]/.test(pw)) {
    return 'הסיסמה חלשה מדי: לפחות 8 תווים, עם אות גדולה, אות קטנה ומספר (באנגלית).';
  }
  return null;
}

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;

  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!token) return json({ error: 'יש להתחבר למערכת' }, 401);

  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return json({ error: 'כתובת הדוא"ל אינה תקינה.' }, 400);
  }
  const weak = password.length > 200 ? 'הסיסמה ארוכה מדי.' : passwordProblem(password);
  if (weak) return json({ error: weak }, 400);

  const admin = createClient(supabaseUrl, serviceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return json({ error: 'יש להתחבר מחדש למערכת' }, 401);

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('id, email, must_change_password, active')
    .eq('id', user.id)
    .maybeSingle();
  if (profileError) return json({ error: 'שגיאת שרת. נסו שוב בעוד רגע' }, 500);
  if (!profile || !profile.active) return json({ error: 'החשבון אינו פעיל' }, 403);
  if (!profile.must_change_password) {
    return json({ error: 'ההגדרה הראשונה כבר הושלמה בחשבון הזה' }, 409);
  }

  if (email !== profile.email) {
    const { data: taken, error: takenError } = await admin
      .from('profiles')
      .select('id')
      .ilike('email', email.replace(/[\\%_]/g, (c) => '\\' + c))
      .neq('id', user.id)
      .limit(1);
    if (takenError) return json({ error: 'שגיאת שרת. נסו שוב בעוד רגע' }, 500);
    if (taken && taken.length > 0) {
      return json({ error: 'כתובת הדוא"ל הזו כבר רשומה אצל משתמש אחר במערכת. בחרו כתובת אחרת.' }, 409);
    }
  }

  // הכתובת מאושרת מיד: המנהל הקליד אותה פעמיים, ואין לו גישה לתיבה הקודמת כדי לאשר שינוי
  const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
    email,
    email_confirm: true,
    password,
  });
  if (updateError) {
    const code = (updateError as { code?: string }).code ?? '';
    if (code === 'email_exists' || /already/i.test(updateError.message ?? '')) {
      return json({ error: 'כתובת הדוא"ל הזו כבר רשומה אצל משתמש אחר במערכת. בחרו כתובת אחרת.' }, 409);
    }
    if (code === 'weak_password') return json({ error: passwordProblem('') }, 400);
    return json({ error: 'שמירת הפרטים נכשלה. נסו שוב.' }, 500);
  }

  // טריגר במסד מעדכן את הכתובת בפרופיל; כאן רק מסירים את החובה ורושמים ביומן
  const { error: doneError } = await admin
    .from('profiles')
    .update({ must_change_password: false, email })
    .eq('id', user.id);
  if (doneError) return json({ error: 'הפרטים נשמרו, אבל עדכון החשבון נכשל. רעננו את הדף.' }, 500);

  await admin.from('audit_log').insert({
    actor_id: user.id,
    action: 'first_setup_completed',
    entity_type: 'profile',
    entity_id: user.id,
    details: { email_changed: email !== profile.email },
  });

  return json({ ok: true });
});
