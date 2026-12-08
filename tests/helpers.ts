// עזרים לבדיקות מול Supabase המקומי (npx supabase start + functions serve).
import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type Status = { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };

let cached: Status | null = null;
export function localStatus(): Status {
  if (cached) return cached;
  const raw = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  cached = JSON.parse(raw.slice(raw.indexOf('{')));
  return cached!;
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

export function anonClient(): SupabaseClient {
  const s = localStatus();
  return createClient(s.API_URL, s.ANON_KEY, opts);
}

export function serviceClient(): SupabaseClient {
  const s = localStatus();
  return createClient(s.API_URL, s.SERVICE_ROLE_KEY, opts);
}

export const RUN = Date.now().toString(36).slice(-5);
export const PASSWORD = 'Test1234';

export async function signUp(name: string, phone = '050-123-4567', extra: Record<string, unknown> = {}) {
  const c = anonClient();
  const username = `${name}${RUN}`;
  const email = `${username}@example.test`;
  const { data, error } = await c.auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { full_name: `${name} ${RUN}`, username, phone, sms_consent: true, ...extra } },
  });
  if (error) throw error;
  return { client: c, id: data.user!.id, email, username };
}

export async function signIn(email: string, password = PASSWORD): Promise<SupabaseClient> {
  const c = anonClient();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

/** התחברות דרך פונקציית השרת (שם משתמש) – כמו שהאפליקציה עושה */
export async function loginWithUsername(identifier: string, password: string) {
  const s = localStatus();
  const res = await fetch(`${s.API_URL}/functions/v1/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  return { status: res.status, body: await res.json() };
}

export async function adminClient(): Promise<SupabaseClient> {
  const { status, body } = await loginWithUsername('admin', process.env.LOCAL_ADMIN_PASSWORD ?? 'LocalAdmin123');
  if (status !== 200) throw new Error('admin login failed: ' + JSON.stringify(body));
  const c = anonClient();
  await c.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token });
  return c;
}

export function psql(sql: string): string {
  return execSync('docker exec -i supabase_db_prat-laderech psql -U postgres -d postgres -At -v ON_ERROR_STOP=1', {
    input: sql,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

const used = new Set<string>();
/** יום עתידי שאין בו אף חסימה – כדי שהרצות חוזרות לא יתנגשו */
export function freeDay(): string {
  for (let i = 0; i < 400; i++) {
    const offset = 20 + Math.floor(Math.random() * 300);
    const d = new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    if (used.has(d)) continue;
    const n = psql(`select count(*) from public.availability_blocks where day = '${d}';`).trim();
    if (n === '0') {
      used.add(d);
      return d;
    }
  }
  throw new Error('no free day');
}

export function fmtDate(iso: string) {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitFor<T>(fn: () => Promise<T | null | undefined | false>, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v as T;
    await sleep(300);
  }
  throw new Error('timed out waiting');
}

export function request(day: string, pickup: string, ret: string, extra: Record<string, unknown> = {}) {
  return {
    p_date: day,
    p_pickup_time: pickup,
    p_return_time: ret,
    p_purpose: 'נסיעה לבסיס לאיסוף ציוד',
    p_approver_name: 'דנה כהן',
    p_approver_rank_role: 'רס"ן, ראש מחלקה',
    p_notes: null,
    p_client_request_id: crypto.randomUUID(),
    ...extra,
  };
}
