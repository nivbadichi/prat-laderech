// ספקי SMS. הבחירה לפי SMS_PROVIDER:
//   twilio  – Twilio (SMS_API_KEY = Account SID, SMS_API_SECRET = Auth Token,
//             SMS_SENDER = מספר שולח, שם שולח, או Messaging Service SID שמתחיל ב-MG)
//   webhook – כל ספק (כולל ספק ישראלי) דרך כתובת אחת: POST JSON אל SMS_BASE_URL
//             עם {to, from, message, idempotency_key}; SMS_API_KEY נשלח כ-Bearer
//   log     – פיתוח בלבד: לא שולח באמת, רק רושם ללוג
// הודעה ארוכה נשלחת שלמה; הספק מחלק אותה לחלקים (Concatenated SMS) בלי להשמיט דבר.

import { env } from './http.ts';

export type SmsResult =
  | { ok: true; id: string | null }
  | { ok: false; error: string; retryable: boolean };

export interface SmsProvider {
  name: string;
  send(to: string, body: string, idempotencyKey: string): Promise<SmsResult>;
}

export type ProviderLookup =
  | { configured: true; provider: SmsProvider }
  | { configured: false; name: string | null; missing: string[] };

const TIMEOUT_MS = 15_000;

async function post(url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

function networkError(e: unknown): SmsResult {
  const msg = e instanceof Error ? e.message : String(e);
  return { ok: false, error: `שגיאת רשת מול ספק ה-SMS: ${msg}`, retryable: true };
}

function twilio(sid: string, token: string, sender: string, base: string): SmsProvider {
  return {
    name: 'twilio',
    async send(to, body) {
      const form = new URLSearchParams({ To: to, Body: body });
      if (sender.startsWith('MG')) form.set('MessagingServiceSid', sender);
      else form.set('From', sender);
      try {
        const res = await post(`${base}/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
          method: 'POST',
          headers: {
            Authorization: 'Basic ' + btoa(`${sid}:${token}`),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) return { ok: true, id: data.sid ?? null };
        return {
          ok: false,
          error: `Twilio ${res.status}: ${data.message ?? res.statusText}${data.code ? ` (code ${data.code})` : ''}`,
          retryable: res.status === 429 || res.status >= 500,
        };
      } catch (e) {
        return networkError(e);
      }
    },
  };
}

function webhook(url: string, key: string | undefined, sender: string | undefined): SmsProvider {
  return {
    name: 'webhook',
    async send(to, body, idempotencyKey) {
      try {
        const res = await post(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
            ...(key ? { Authorization: `Bearer ${key}` } : {}),
          },
          body: JSON.stringify({ to, from: sender ?? null, message: body, idempotency_key: idempotencyKey }),
        });
        const text = await res.text();
        let data: Record<string, unknown> = {};
        try {
          data = JSON.parse(text);
        } catch {
          /* תשובה שאינה JSON */
        }
        if (res.ok) {
          const id = (data.id ?? data.message_id ?? data.messageId ?? null) as string | null;
          return { ok: true, id: id === null ? null : String(id) };
        }
        return {
          ok: false,
          error: `ספק ה-SMS החזיר ${res.status}: ${String(data.error ?? data.message ?? text).slice(0, 300)}`,
          retryable: res.status === 429 || res.status >= 500,
        };
      } catch (e) {
        return networkError(e);
      }
    },
  };
}

const devLog: SmsProvider = {
  name: 'log',
  send(to, body) {
    console.log(`[SMS log provider – not really sent] to=${to}\n${body}`);
    return Promise.resolve({ ok: true, id: `log-${crypto.randomUUID()}` });
  },
};

export function getSmsProvider(): ProviderLookup {
  const name = env('SMS_PROVIDER')?.toLowerCase() ?? null;
  if (!name) return { configured: false, name: null, missing: ['SMS_PROVIDER'] };

  if (name === 'twilio') {
    const missing = ['SMS_API_KEY', 'SMS_API_SECRET', 'SMS_SENDER'].filter((k) => !env(k));
    if (missing.length) return { configured: false, name, missing };
    return {
      configured: true,
      provider: twilio(env('SMS_API_KEY')!, env('SMS_API_SECRET')!, env('SMS_SENDER')!,
        (env('SMS_BASE_URL') ?? 'https://api.twilio.com').replace(/\/$/, '')),
    };
  }
  if (name === 'webhook') {
    const base = env('SMS_BASE_URL');
    if (!base) return { configured: false, name, missing: ['SMS_BASE_URL'] };
    if (!base.startsWith('https://') && !base.startsWith('http://localhost') && !base.startsWith('http://host.docker.internal')) {
      return { configured: false, name, missing: ['SMS_BASE_URL (https://)'] };
    }
    return { configured: true, provider: webhook(base, env('SMS_API_KEY'), env('SMS_SENDER')) };
  }
  if (name === 'log') return { configured: true, provider: devLog };
  return { configured: false, name, missing: [`SMS_PROVIDER (${name} אינו נתמך: twilio / webhook / log)`] };
}
