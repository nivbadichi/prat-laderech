// הכנת סביבת פיתוח מקומית אחרי `npx supabase start`:
//  - כותב .env.local לאפליקציה (כתובת ומפתח ציבורי של Supabase המקומי)
//  - כותב supabase/functions/.env לפונקציות השרת (מיילים במצב פיתוח, סוד לשולח)
//  - מחבר את מסד הנתונים לשולח ההודעות (pg_net) דרך private.app_config
// אין כאן שום מפתח של סביבת Production.

import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const raw = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const status = JSON.parse(raw.slice(raw.indexOf('{')));

const apiUrl = status.API_URL;
const anonKey = status.ANON_KEY;
const projectId = 'prat-laderech';

writeFileSync(
  '.env.local',
  [
    '# נוצר אוטומטית על ידי scripts/setup-local.mjs – סביבה מקומית בלבד',
    `VITE_SUPABASE_URL=${apiUrl}`,
    `VITE_SUPABASE_ANON_KEY=${anonKey}`,
    existsSync('.vapid.local.json')
      ? `VITE_VAPID_PUBLIC_KEY=${JSON.parse(readFileSync('.vapid.local.json', 'utf8')).publicKey}`
      : '# VITE_VAPID_PUBLIC_KEY=',
    '',
  ].join('\n'),
);

const fnEnvPath = 'supabase/functions/.env';
let dispatchSecret = randomBytes(24).toString('hex');
let keep = [];
if (existsSync(fnEnvPath)) {
  const prev = readFileSync(fnEnvPath, 'utf8');
  dispatchSecret = prev.match(/^DISPATCH_SECRET=(.+)$/m)?.[1] ?? dispatchSecret;
  keep = prev.split(/\r?\n/).filter((l) => /^(EMAIL_|GMAIL_|VAPID_|ALLOWED_ORIGIN|SITE_URL)/.test(l));
}
if (!keep.some((l) => l.startsWith('EMAIL_PROVIDER='))) keep.unshift('EMAIL_PROVIDER=log');
// מפתחות Push מקומיים (npm run vapid) – אם נוצרו ועדיין לא הוגדרו לפונקציות
if (existsSync('.vapid.local.json') && !keep.some((l) => l.startsWith('VAPID_'))) {
  const vapid = JSON.parse(readFileSync('.vapid.local.json', 'utf8'));
  keep.push(
    `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
    `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
    'VAPID_SUBJECT=mailto:admin@example.test',
  );
}
writeFileSync(
  fnEnvPath,
  ['# נוצר אוטומטית – סביבה מקומית בלבד', `DISPATCH_SECRET=${dispatchSecret}`, ...keep, ''].join('\n'),
);

// מסד הנתונים רץ בתוך Docker ופונה לשרת הפונקציות דרך שער ה-API המקומי
const dispatchUrl = `http://host.docker.internal:${new URL(apiUrl).port}/functions/v1/dispatch`;
const sql =
  `insert into private.app_config (key, value) values ('dispatch_url', '${dispatchUrl}'), ` +
  `('dispatch_secret', '${dispatchSecret}') on conflict (key) do update set value = excluded.value;`;
execSync(`docker exec -i supabase_db_${projectId} psql -U postgres -d postgres -v ON_ERROR_STOP=1`, {
  input: sql,
  stdio: ['pipe', 'ignore', 'inherit'],
});

console.log('הסביבה המקומית מוכנה:');
console.log(`  אפליקציה  → .env.local (${apiUrl})`);
console.log(`  פונקציות → ${fnEnvPath} (מיילים במצב פיתוח: לא נשלחים באמת)`);
console.log('  מסד הנתונים מחובר לשולח ההודעות');
