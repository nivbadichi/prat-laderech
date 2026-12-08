// שולח ההודעות: מעבד את תור המיילים לעובדים ואת התראות ה-Web Push.
// מופעל (1) על ידי מסד הנתונים מיד אחרי שינוי (pg_net), (2) כל דקה (pg_cron),
// (3) על ידי מנהל מהממשק ("שלח עכשיו" / בדיקת מצב / בדיקת חיבור).
// הרשאה: כותרת x-dispatch-secret זהה ל-DISPATCH_SECRET, או טוקן של מנהל פעיל.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { env, json, preflight, safeEqual, serviceKey } from '../_shared/http.ts';
import { checkEmailConnection, composeEmail, fixTimeRanges, getEmailProvider } from '../_shared/email.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
// כתובת האתר לקישור שבתחתית כל מייל
const siteUrl = env('SITE_URL') ?? 'https://prat-laderech.vercel.app';

type Caller = 'system' | 'admin';

async function authorize(req: Request, db: SupabaseClient): Promise<Caller | null> {
  const secret = env('DISPATCH_SECRET');
  const given = req.headers.get('x-dispatch-secret');
  if (secret && given && safeEqual(secret, given)) return 'system';

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  const { data: p } = await db.from('profiles').select('role, active').eq('id', data.user.id).maybeSingle();
  return p?.role === 'ADMIN' && p.active ? 'admin' : null;
}

function pushConfig() {
  const publicKey = env('VAPID_PUBLIC_KEY');
  const privateKey = env('VAPID_PRIVATE_KEY');
  const subject = env('VAPID_SUBJECT');
  const missing = [
    !publicKey && 'VAPID_PUBLIC_KEY',
    !privateKey && 'VAPID_PRIVATE_KEY',
    !subject && 'VAPID_SUBJECT',
  ].filter(Boolean) as string[];
  return { publicKey, privateKey, subject, missing };
}

function status() {
  const email = getEmailProvider();
  const push = pushConfig();
  return {
    email: email.configured
      ? { configured: true, provider: email.provider.name, sender: email.sender, devMode: email.provider.name === 'log' }
      : { configured: false, provider: email.name, missing: email.missing },
    push: { configured: push.missing.length === 0, missing: push.missing },
    dispatchSecretSet: Boolean(env('DISPATCH_SECRET')),
  };
}

function messageId(idempotencyKey: string): string {
  return `${idempotencyKey.replace(/[^A-Za-z0-9.-]/g, '-')}@prat-laderech.app`;
}

async function processEmail(db: SupabaseClient) {
  const lookup = getEmailProvider();
  if (!lookup.configured) {
    const { data, error } = await db.rpc('email_mark_unconfigured');
    if (error) throw error;
    return { configured: false, markedFailed: data ?? 0 };
  }
  const provider = lookup.provider;
  let sent = 0;
  let failed = 0;
  // עד 3 סבבים של 10 מיילים בכל הפעלה
  for (let round = 0; round < 3; round++) {
    const { data: batch, error } = await db.rpc('email_claim_batch', { p_limit: 10 });
    if (error) throw error;
    if (!batch || batch.length === 0) break;
    for (const msg of batch) {
      const { text, html } = composeEmail(msg.message_content, siteUrl);
      const result = await provider.send({
        to: msg.recipient_email,
        subject: fixTimeRanges(msg.subject),
        text,
        html,
        messageId: messageId(msg.idempotency_key),
      });
      const { error: completeError } = await db.rpc('email_complete', {
        p_id: msg.id,
        p_success: result.ok,
        p_provider: provider.name,
        p_provider_message_id: result.ok ? result.id : null,
        p_error: result.ok ? null : result.error,
        p_retryable: result.ok ? true : result.retryable,
      });
      if (completeError) console.error('email_complete failed', msg.id, completeError.message);
      result.ok ? sent++ : failed++;
    }
  }
  return { configured: true, provider: provider.name, sent, failed };
}

async function processPush(db: SupabaseClient) {
  const cfg = pushConfig();
  if (cfg.missing.length) {
    const { data } = await db.rpc('push_skip_pending');
    return { configured: false, skipped: data ?? 0 };
  }
  webpush.setVapidDetails(cfg.subject!, cfg.publicKey!, cfg.privateKey!);
  const { data: rows, error } = await db.rpc('push_claim_batch', { p_limit: 20 });
  if (error) throw error;
  let delivered = 0;
  for (const row of rows ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        JSON.stringify({ title: row.title, body: row.message, url: row.link ?? '/' }),
        { TTL: 3600, urgency: 'normal' },
      );
      delivered++;
      await db.rpc('push_subscription_result', { p_subscription_id: row.subscription_id, p_gone: false });
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // 404/410: המנוי כבר לא קיים בדפדפן – מוחקים אותו
      if (code === 404 || code === 410) {
        await db.rpc('push_subscription_result', { p_subscription_id: row.subscription_id, p_gone: true });
      } else {
        console.error('web push failed', code, (e as Error).message);
      }
    }
  }
  return { configured: true, delivered };
}

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;

  const db = createClient(supabaseUrl, serviceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const caller = await authorize(req, db);
  if (!caller) return json({ error: 'אין הרשאה' }, 401);

  const body = await req.json().catch(() => ({}));
  if (body?.action === 'status') return json(status());
  if (body?.action === 'email_check') return json(await checkEmailConnection());

  try {
    const email = await processEmail(db);
    const push = await processPush(db);
    return json({ ok: true, email, push });
  } catch (e) {
    console.error('dispatch failed', e);
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
