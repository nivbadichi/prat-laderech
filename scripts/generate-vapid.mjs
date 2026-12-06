// יצירת זוג מפתחות VAPID ל-Web Push, בלי חבילות חיצוניות.
// המפתח הציבורי נכנס לאפליקציה (VITE_VAPID_PUBLIC_KEY), והפרטי רק לפונקציות השרת.
// שימוש: node scripts/generate-vapid.mjs

import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = publicKey.export({ format: 'jwk' });
const priv = privateKey.export({ format: 'jwk' });

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);

const keys = { publicKey: b64u(raw), privateKey: priv.d };
writeFileSync('.vapid.local.json', JSON.stringify(keys, null, 2));

console.log('נוצרו מפתחות VAPID (נשמרו ב-.vapid.local.json, שלא נכנס ל-git).');
console.log('\nבאפליקציה (.env.local / משתני הסביבה של האתר):');
console.log(`VITE_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log('\nבסודות של פונקציות השרת (supabase secrets set ...):');
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log('VAPID_PRIVATE_KEY=<בקובץ .vapid.local.json>');
console.log('VAPID_SUBJECT=mailto:<כתובת דוא"ל של מנהל המערכת>');
