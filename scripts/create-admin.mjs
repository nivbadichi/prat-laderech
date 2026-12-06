// יצירת מנהל המערכת הראשוני – רץ בצד השרת בלבד, עם מפתח service_role.
// שימוש:
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... ADMIN_EMAIL=... ADMIN_INITIAL_PASSWORD=... npm run create-admin
// או: למלא את הערכים בקובץ .env.admin (לא נשמר ב-git) ולהריץ npm run create-admin
//
// הסקריפט:
//  1. יוצר משתמש ב-Supabase Auth (דוא"ל מאושר) עם שם המשתמש admin
//  2. מקדם אותו למנהל דרך הפונקציה bootstrap_admin (נכשלת אם כבר יש מנהל פעיל)
//  3. מסמן שיש להחליף את הסיסמה בכניסה הראשונה, ונרשם ביומן הפעילות

import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

if (existsSync('.env.admin')) {
  for (const line of readFileSync('.env.admin', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const need = (name) => {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`חסר משתנה סביבה: ${name}`);
    process.exit(1);
  }
  return v;
};

const url = need('SUPABASE_URL');
const serviceKey = need('SUPABASE_SERVICE_ROLE_KEY');
const email = need('ADMIN_EMAIL').toLowerCase();
const password = need('ADMIN_INITIAL_PASSWORD');
const username = (process.env.ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
const fullName = (process.env.ADMIN_FULL_NAME ?? 'מנהל המערכת').trim();
const phone = process.env.ADMIN_PHONE?.trim() || undefined;

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

let userId;
const { data: created, error } = await db.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: { username, full_name: fullName, phone, sms_consent: Boolean(phone) },
});

if (error) {
  // המשתמש כבר קיים (הרצה חוזרת) – מאתרים אותו לפי שם המשתמש
  const { data: existing } = await db.from('profiles').select('id').eq('username', username).maybeSingle();
  if (!existing) {
    console.error('יצירת המשתמש נכשלה:', error.message);
    process.exit(1);
  }
  userId = existing.id;
  console.log('המשתמש כבר קיים, ממשיכים לקידום למנהל.');
} else {
  userId = created.user.id;
}

const { error: bootError } = await db.rpc('bootstrap_admin', { p_user_id: userId });
if (bootError) {
  console.error('קידום למנהל נכשל:', bootError.message);
  process.exit(1);
}

console.log(`מנהל המערכת מוכן. שם משתמש: ${username}`);
console.log('בכניסה הראשונה המערכת תחייב החלפת סיסמה.');
