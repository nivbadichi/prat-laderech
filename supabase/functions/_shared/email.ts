// שליחת מיילים לעובדים מחשבון ה-Gmail של האפליקציה.
// הבחירה לפי EMAIL_PROVIDER:
//   (ריק) / gmail – Gmail דרך smtp.gmail.com פורט 465 (TLS מההתחלה).
//                   GMAIL_APP_PASSWORD = סיסמת אפליקציה של Google (16 אותיות; הסוד היחיד).
//                   GMAIL_USER (רשות) = כתובת החשבון; ברירת מחדל pratladerech@gmail.com.
//                   EMAIL_FROM_NAME (רשות) = שם השולח; ברירת מחדל "פרט לדרך".
//   log           – פיתוח ובדיקות בלבד: לא שולח באמת, רק רושם ללוג.
// Gmail מחייב שכתובת השולח תהיה החשבון המחובר עצמו.
// מגבלה של Google: בערך 500 מיילים ביום לחשבון רגיל – הרבה מעבר לצורך כאן.

import { env } from './http.ts';

export const DEFAULT_GMAIL_USER = 'pratladerech@gmail.com';
export const DEFAULT_FROM_NAME = 'פרט לדרך';
const SMTP_HOST = 'smtp.gmail.com';
const SMTP_PORT = 465;
const REPLY_TIMEOUT_MS = 20_000;

export type EmailResult =
  | { ok: true; id: string | null }
  | { ok: false; error: string; retryable: boolean };

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** מזהה קבוע לכל הודעה (נגזר ממפתח ה-idempotency) */
  messageId: string;
};

export interface EmailProvider {
  name: string;
  send(mail: OutgoingEmail): Promise<EmailResult>;
}

export type ProviderLookup =
  | { configured: true; provider: EmailProvider; sender: string }
  | { configured: false; name: string | null; missing: string[] };

// ---------------------------------------------------------------------
// קידוד: Base64 של UTF-8, כותרות בעברית לפי RFC 2047
// ---------------------------------------------------------------------
const enc = new TextEncoder();

export function b64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function wrap76(s: string): string {
  return s.match(/.{1,76}/g)?.join('\r\n') ?? '';
}

/** כותרת בעברית: מילים מקודדות של עד 45 בתים, בלי לחתוך תו באמצע */
export function encodeHeader(value: string): string {
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  const words: string[] = [];
  let chunk = '';
  for (const ch of value) {
    if (enc.encode(chunk + ch).length > 45) {
      words.push(chunk);
      chunk = '';
    }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${b64(enc.encode(w))}?=`).join('\r\n ');
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * טווח שעות בתוך טקסט עברי ("10:00–11:00") מוצג הפוך ("11:00–10:00"), כי המקף
 * מקבל את כיוון הפסקה. סימן LRM משני צידי המקף שומר את הסדר הנכון.
 */
export function fixTimeRanges(s: string): string {
  return s.replace(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/g, '$1‎–‎$2');
}

/** גוף המייל: הטקסט מהמסד, ועוד קישור לאתר ושורת "מייל אוטומטי" */
export function composeEmail(raw: string, siteUrl: string): { text: string; html: string } {
  const content = fixTimeRanges(raw);
  const link = `${siteUrl.replace(/\/$/, '')}/reservations`;
  const text = `${content}\n\nההזמנות שלך באתר: ${link}\n\nזהו מייל אוטומטי ממערכת פרט לדרך. אין צורך להשיב.`;
  const body = escapeHtml(content).replace(/\r?\n/g, '<br>');
  const html =
    '<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"></head>' +
    '<body style="margin:0;padding:24px;background:#F3F8FD">' +
    '<div dir="rtl" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:24px;' +
    'font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.7;color:#10304F;text-align:right">' +
    `<p style="margin:0 0 20px">${body}</p>` +
    `<p style="margin:0 0 20px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#1C6FC4;` +
    'color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px">ההזמנות שלי באתר</a></p>' +
    '<p style="margin:0;font-size:13px;color:#4A6178">זהו מייל אוטומטי ממערכת פרט לדרך. אין צורך להשיב.</p>' +
    '</div></body></html>';
  return { text, html };
}

export function buildMime(from: { name: string; address: string }, mail: OutgoingEmail, date = new Date()): string {
  const boundary = `pl_${crypto.randomUUID().replace(/-/g, '')}`;
  const part = (type: string, content: string) =>
    [`--${boundary}`, `Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '',
      wrap76(b64(enc.encode(content)))].join('\r\n');
  return [
    `From: ${encodeHeader(from.name)} <${from.address}>`,
    `To: <${mail.to}>`,
    `Subject: ${encodeHeader(mail.subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${mail.messageId}>`,
    'MIME-Version: 1.0',
    'Auto-Submitted: auto-generated',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    part('text/plain', mail.text),
    part('text/html', mail.html),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

// ---------------------------------------------------------------------
// לקוח SMTP קטן: חיבור TLS, התחברות, שליחה אחת, יציאה
// ---------------------------------------------------------------------
class SmtpError extends Error {
  constructor(message: string, readonly code: number | null) {
    super(message);
  }
}

class SmtpSession {
  private buf = '';
  private dec = new TextDecoder();
  private constructor(private conn: Deno.TlsConn) {}

  static async open(): Promise<SmtpSession> {
    const conn = await Deno.connectTls({ hostname: SMTP_HOST, port: SMTP_PORT });
    const s = new SmtpSession(conn);
    await s.expect([220]);
    return s;
  }

  private async readReply(): Promise<{ code: number; text: string }> {
    const deadline = Date.now() + REPLY_TIMEOUT_MS;
    const chunk = new Uint8Array(8192);
    for (;;) {
      // תשובה שלמה: שורות שמסתיימות ב-CRLF, והאחרונה בצורה "250 ..." (רווח אחרי הקוד)
      const lines = this.buf.split('\r\n');
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i]) || /^\d{3}$/.test(lines[i])) {
          const text = lines.slice(0, i + 1).join('\n');
          this.buf = lines.slice(i + 1).join('\r\n');
          return { code: Number(lines[i].slice(0, 3)), text };
        }
      }
      const left = deadline - Date.now();
      if (left <= 0) throw new SmtpError('אין תשובה משרת הדואר (timeout)', null);
      let timer: number | undefined;
      const n = await Promise.race([
        this.conn.read(chunk),
        new Promise<'timeout'>((r) => (timer = setTimeout(() => r('timeout'), left))),
      ]).finally(() => clearTimeout(timer));
      if (n === 'timeout') throw new SmtpError('אין תשובה משרת הדואר (timeout)', null);
      if (n === null) throw new SmtpError('שרת הדואר סגר את החיבור', null);
      this.buf += this.dec.decode(chunk.subarray(0, n), { stream: true });
    }
  }

  private async expect(codes: number[]): Promise<string> {
    const { code, text } = await this.readReply();
    if (!codes.includes(code)) throw new SmtpError(text.replace(/\s+/g, ' ').slice(0, 300), code);
    return text;
  }

  async command(line: string, codes: number[]): Promise<string> {
    await this.write(line + '\r\n');
    return await this.expect(codes);
  }

  async write(data: string) {
    const bytes = enc.encode(data);
    let off = 0;
    while (off < bytes.length) off += await this.conn.write(bytes.subarray(off));
  }

  async login(user: string, password: string) {
    await this.command('EHLO prat-laderech', [250]);
    await this.command('AUTH PLAIN ' + b64(enc.encode(`\0${user}\0${password}`)), [235]);
  }

  async quit() {
    try {
      await this.command('QUIT', [221]);
    } catch {
      /* לא משנה – המייל כבר נשלח או נכשל */
    }
    try {
      this.conn.close();
    } catch {
      /* כבר סגור */
    }
  }

  close() {
    try {
      this.conn.close();
    } catch {
      /* כבר סגור */
    }
  }
}

function describe(e: unknown): { message: string; code: number | null } {
  if (e instanceof SmtpError) return { message: e.message, code: e.code };
  return { message: e instanceof Error ? e.message : String(e), code: null };
}

function gmail(user: string, password: string, fromName: string): EmailProvider {
  return {
    name: 'gmail',
    async send(mail) {
      let session: SmtpSession | null = null;
      let dataSent = false;
      try {
        session = await SmtpSession.open();
        await session.login(user, password);
        await session.command(`MAIL FROM:<${user}>`, [250]);
        await session.command(`RCPT TO:<${mail.to}>`, [250, 251]);
        await session.command('DATA', [354]);
        dataSent = true;
        // שורות Base64 וכותרות מקודדות אינן מתחילות בנקודה, ולכן אין צורך ב-dot-stuffing
        const reply = await session.command(buildMime({ name: fromName, address: user }, mail) + '.', [250]);
        await session.quit();
        const queued = reply.match(/\s([\w.-]+)\s+-\s+gsmtp/)?.[1] ?? null;
        return { ok: true, id: queued ?? mail.messageId };
      } catch (e) {
        session?.close();
        const { message, code } = describe(e);
        if (dataSent) {
          // ייתכן שהמייל כבר יצא: לא שולחים שוב לבד, המנהל מחליט
          return { ok: false, error: `תוצאת השליחה אינה ידועה (${message})`, retryable: false };
        }
        if (code === 535 || code === 534) {
          return { ok: false, error: `Gmail דחה את ההתחברות – סיסמת האפליקציה שגויה או בוטלה (${message})`, retryable: false };
        }
        if (code !== null && code >= 500) return { ok: false, error: `Gmail: ${message}`, retryable: false };
        return { ok: false, error: `Gmail: ${message}`, retryable: true };
      }
    },
  };
}

const devLog: EmailProvider = {
  name: 'log',
  send(mail) {
    console.log(`[email log provider – not really sent] to=${mail.to} subject=${mail.subject}\n${mail.text}`);
    return Promise.resolve({ ok: true, id: `log-${crypto.randomUUID()}` });
  },
};

export function getEmailProvider(): ProviderLookup {
  const name = env('EMAIL_PROVIDER')?.toLowerCase() ?? 'gmail';
  if (name === 'log') return { configured: true, provider: devLog, sender: 'log' };
  if (name !== 'gmail') {
    return { configured: false, name, missing: [`EMAIL_PROVIDER (${name} אינו נתמך: gmail / log)`] };
  }
  const user = env('GMAIL_USER') ?? DEFAULT_GMAIL_USER;
  // Google מציג את הסיסמה בקבוצות של ארבע עם רווחים; מסירים אותם
  const password = env('GMAIL_APP_PASSWORD')?.replace(/\s+/g, '');
  if (!password) return { configured: false, name, missing: ['GMAIL_APP_PASSWORD'] };
  return { configured: true, provider: gmail(user, password, env('EMAIL_FROM_NAME') ?? DEFAULT_FROM_NAME), sender: user };
}

/** בדיקת חיבור למנהל: מתחבר ל-Gmail ומתנתק, בלי לשלוח דבר */
export async function checkEmailConnection(): Promise<{ ok: boolean; step: string; error?: string }> {
  const name = env('EMAIL_PROVIDER')?.toLowerCase() ?? 'gmail';
  if (name === 'log') return { ok: true, step: 'log' };
  let session: SmtpSession | null = null;
  try {
    session = await SmtpSession.open();
  } catch (e) {
    return { ok: false, step: 'connect', error: describe(e).message };
  }
  const password = env('GMAIL_APP_PASSWORD')?.replace(/\s+/g, '');
  if (!password) {
    await session.quit();
    return { ok: false, step: 'password_missing' };
  }
  try {
    await session.login(env('GMAIL_USER') ?? DEFAULT_GMAIL_USER, password);
    await session.quit();
    return { ok: true, step: 'login' };
  } catch (e) {
    session.close();
    return { ok: false, step: 'login', error: describe(e).message };
  }
}
