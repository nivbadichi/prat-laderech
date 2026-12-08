// בדיקות קבלה מול מערכת אמיתית: Supabase מקומי (Postgres, Auth, Realtime,
// PostgREST ופונקציות השרת). המספרים בשמות הבדיקות תואמים לרשימת בדיקות
// הקבלה באפיון (סעיף 22).
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  adminClient, fmtDate, freeDay, localStatus, loginWithUsername, PASSWORD, psql, request,
  RUN, serviceClient, signIn, signUp, sleep, waitFor,
} from './helpers';

let admin: SupabaseClient;
let admin2: SupabaseClient;
const svc = serviceClient();
let alice: { client: SupabaseClient; id: string; email: string; username: string };
let bob: { client: SupabaseClient; id: string; email: string; username: string };

async function emailsFor(reservationId: string) {
  const { data } = await svc.from('email_outbox').select('*').eq('reservation_id', reservationId).order('created_at');
  return data ?? [];
}

beforeAll(async () => {
  admin = await adminClient();
});

describe('משתמשים והרשאות', () => {
  it('1. משתמש חדש נרשם ומקבל סטטוס ממתין לאישור (גם אם ניסה לבקש תפקיד מנהל)', async () => {
    alice = await signUp('alice', '050-123-4567', { role: 'ADMIN', active: true });
    bob = await signUp('bob', '+972 52 765 4321');
    const { data } = await alice.client.from('profiles').select('*').eq('id', alice.id).single();
    expect(data.role).toBe('USER');
    expect(data.active).toBe(false);
    expect(data.approval_status).toBe('pending');
    expect(data.phone).toBe('+972501234567');
    expect(data.sms_consent).toBe(true);
    const { data: b } = await bob.client.from('profiles').select('phone').eq('id', bob.id).single();
    expect(b.phone).toBe('+972527654321');
  });

  it('1b. מנהל מקבל התראה על משתמש חדש, וההרשמה נרשמת ביומן', async () => {
    const { data } = await admin.from('notifications').select('*').eq('type', 'user_registered')
      .ilike('message', `%alice${alice.username.slice(5)}%`);
    expect(data!.length).toBeGreaterThan(0);
    const { data: log } = await admin.from('audit_log').select('*').eq('action', 'user_registered').eq('entity_id', alice.id);
    expect(log!.length).toBe(1);
  });

  it('2. משתמש שלא אושר אינו יכול להשתמש במערכת', async () => {
    const { error } = await alice.client.rpc('submit_reservation_request', request(freeDay(), '09:00', '11:00'));
    expect(error?.message).toContain('החשבון אינו פעיל');
    const { data: blocks } = await alice.client.from('availability_blocks').select('*');
    expect(blocks).toEqual([]);
    const { data: settings } = await alice.client.from('vehicle_settings').select('*');
    expect(settings).toEqual([]);
  });

  it('3. מנהל מצליח לאשר משתמש', async () => {
    const { data, error } = await admin.rpc('approve_user', { p_id: alice.id });
    expect(error).toBeNull();
    expect(data.active).toBe(true);
    await admin.rpc('approve_user', { p_id: bob.id });
  });

  it('4. משתמש מאושר מצליח להתחבר (גם בשם משתמש)', async () => {
    const res = await loginWithUsername(alice.username, PASSWORD);
    expect(res.status).toBe(200);
    expect(res.body.access_token).toBeTruthy();
    const bad = await loginWithUsername('no-such-user-xyz', PASSWORD);
    expect(bad.status).toBe(401);
    expect(bad.body.error).toBe('שם המשתמש או הסיסמה שגויים');
    alice.client = await signIn(alice.email);
    bob.client = await signIn(bob.email);
  });

  it('5. משתמש רגיל אינו יכול להפוך את עצמו למנהל', async () => {
    const r1 = await alice.client.rpc('set_user_role', { p_id: alice.id, p_role: 'ADMIN' });
    expect(r1.error?.message).toContain('למנהל המערכת בלבד');
    const r2 = await alice.client.from('profiles').update({ role: 'ADMIN' }).eq('id', alice.id).select();
    expect(r2.error).not.toBeNull();
    const r3 = await alice.client.rpc('approve_user', { p_id: alice.id });
    expect(r3.error).not.toBeNull();
    const { data } = await svc.from('profiles').select('role').eq('id', alice.id).single();
    expect(data!.role).toBe('USER');
  });

  it('6. משתמש רגיל אינו קורא פרטים של משתמש אחר דרך ה-API', async () => {
    const { data: profiles } = await alice.client.from('profiles').select('id, phone');
    expect(profiles!.map((p) => p.id)).toEqual([alice.id]);
    for (const table of ['email_outbox', 'email_attempts', 'audit_log', 'maintenance', 'reservation_history']) {
      const { data } = await alice.client.from(table).select('*');
      expect(data, table).toEqual([]);
    }
    const anon = (await import('./helpers')).anonClient();
    const { data: anonRows, error } = await anon.from('profiles').select('*');
    expect(anonRows ?? []).toEqual([]);
    expect(error).not.toBeNull();
  });

  it('6b. שם משתמש→דוא"ל ותור השליחה אינם נגישים מהדפדפן', async () => {
    const r1 = await alice.client.rpc('auth_resolve_email', { p_username: 'admin' });
    expect(r1.error).not.toBeNull();
    const r2 = await alice.client.rpc('email_claim_batch', { p_limit: 5 });
    expect(r2.error).not.toBeNull();
    const r3 = await alice.client.rpc('bootstrap_admin', { p_user_id: alice.id });
    expect(r3.error).not.toBeNull();
  });

  it('הגדרה ראשונה: המנהל קובע בעצמו דוא"ל וסיסמה, רק פעם אחת, ורק בחשבון שחייב להחליף סיסמה', async () => {
    const first = await signUp('first');
    const token = async (c: SupabaseClient) => (await c.auth.getSession()).data.session!.access_token;
    const setup = (t: string, body: Record<string, unknown>) =>
      fetch(`${localStatus().API_URL}/functions/v1/first-setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
        body: JSON.stringify(body),
      });
    const newEmail = `chosen${RUN}@example.test`;

    // חשבון רגיל ופעיל (בלי חובת החלפה) אינו יכול לשנות כך את הכתובת שלו
    const plain = await setup(await token(alice.client), { email: newEmail, password: 'Chosen123' });
    expect(plain.status).toBe(409);
    // חשבון שעוד לא אושר – נדחה
    expect((await setup(await token(first.client), { email: newEmail, password: 'Chosen123' })).status).toBe(403);
    // בלי כניסה – נדחה
    expect((await setup('not-a-token', { email: newEmail, password: 'Chosen123' })).status).toBe(401);

    // כמו מנהל שנוצר בסקריפט ההקמה: פעיל, מאושר, וחייב להחליף סיסמה
    psql(`update public.profiles set active = true, approval_status = 'approved', must_change_password = true where id = '${first.id}';`);
    const t = await token(first.client);
    // כתובת של משתמש אחר – נדחה, והחובה נשארת
    expect((await setup(t, { email: alice.email, password: 'Chosen123' })).status).toBe(409);
    // סיסמה חלשה – נדחה
    expect((await setup(t, { email: newEmail, password: 'weak' })).status).toBe(400);
    expect(psql(`select must_change_password from public.profiles where id = '${first.id}';`).trim()).toBe('t');

    const ok = await setup(t, { email: newEmail.toUpperCase(), password: 'Chosen123' });
    expect(ok.status).toBe(200);
    expect(psql(`select email || '|' || must_change_password from public.profiles where id = '${first.id}';`).trim()).toBe(`${newEmail}|false`);
    expect(psql(`select email from auth.users where id = '${first.id}';`).trim()).toBe(newEmail);
    const fresh = await signIn(newEmail, 'Chosen123'); // הכתובת והסיסמה החדשות עובדות
    expect(psql(`select count(*) from public.audit_log where action = 'first_setup_completed' and entity_id = '${first.id}';`).trim()).toBe('1');

    // החלפת הסיסמה מנתקת את הכניסה הישנה (עם הסיסמה הזמנית)
    expect((await setup(t, { email: `again${RUN}@example.test`, password: 'Chosen123' })).status).toBe(401);
    // ואחרי שהושלמה – גם בכניסה חדשה אי אפשר להשתמש בה שוב
    expect((await setup(await token(fresh), { email: `again${RUN}@example.test`, password: 'Chosen123' })).status).toBe(409);
  });
});

describe('שריון רכב', () => {
  let day: string;
  let req1: { id: string };

  it('8–11. בקשה נשמרת כממתינה, המנהל מקבל התראה והמבקש מקבל מייל שאינו אישור', async () => {
    day = freeDay();
    const { data, error } = await alice.client.rpc('submit_reservation_request', request(day, '09:00', '12:00'));
    expect(error).toBeNull();
    req1 = data;
    expect(data.status).toBe('pending');
    expect(data.requester_name).toBe(`alice ${alice.username.slice(5)}`);
    expect(data.vehicle_signed_to_name).toBe(data.requester_name);
    expect(data.phone).toBe('+972501234567');

    const { data: notes } = await admin.from('notifications').select('*').eq('reservation_id', data.id);
    expect(notes!.some((n) => n.type === 'reservation_requested')).toBe(true);

    const mail = await emailsFor(data.id);
    expect(mail).toHaveLength(1);
    expect(mail[0].message_type).toBe('request_received');
    expect(mail[0].message_content).toContain('התקבלה וממתינה לאישור');
    expect(mail[0].message_content).toContain('אין לראות בהודעה זו אישור לשימוש ברכב');
    expect(mail[0].message_content).toContain(fmtDate(day));
    expect(mail[0].recipient_email).toBe(alice.email);
    expect(mail[0].subject).toContain('התקבלה וממתינה לאישור');
  });

  it('לחיצה כפולה על "שלח" יוצרת בקשה אחת', async () => {
    const d = freeDay();
    const body = request(d, '08:00', '09:00');
    const [a, b] = await Promise.all([
      alice.client.rpc('submit_reservation_request', body),
      alice.client.rpc('submit_reservation_request', body),
    ]);
    expect(a.data.id).toBe(b.data.id);
    const { count } = await svc.from('reservations').select('*', { count: 'exact', head: true })
      .eq('client_request_id', body.p_client_request_id);
    expect(count).toBe(1);
    await alice.client.rpc('cancel_my_request', { p_id: a.data.id });
  });

  it('ולידציה בצד השרת: תאריך שעבר, החזרה לפני איסוף, שדות חובה', async () => {
    const past = await alice.client.rpc('submit_reservation_request', request('2020-01-01', '09:00', '10:00'));
    expect(past.error?.message).toContain('תאריך שכבר עבר');
    const order = await alice.client.rpc('submit_reservation_request', request(freeDay(), '12:00', '10:00'));
    expect(order.error?.message).toContain('מאוחרת משעת האיסוף');
    const empty = await alice.client.rpc('submit_reservation_request', request(freeDay(), '09:00', '10:00', { p_purpose: ' ' }));
    expect(empty.error?.message).toContain('מטרת הנסיעה');
    const direct = await alice.client.from('reservations').insert({ status: 'approved' });
    expect(direct.error).not.toBeNull();
  });

  it('7. משתמש רגיל אינו יכול לאשר לעצמו הזמנה', async () => {
    const r1 = await alice.client.rpc('approve_reservation', { p_id: req1.id });
    expect(r1.error?.message).toContain('למנהל המערכת בלבד');
    const r2 = await alice.client.from('reservations').update({ status: 'approved' }).eq('id', req1.id).select();
    expect(r2.error).not.toBeNull();
    const { data } = await svc.from('reservations').select('status').eq('id', req1.id).single();
    expect(data!.status).toBe('pending');
  });

  it('12–18. מנהל מאשר, והמייל כולל תאריך, שעות, חותם, מקום החזרה, דלק וניקיון', async () => {
    const { data, error } = await admin.rpc('approve_reservation', { p_id: req1.id });
    expect(error).toBeNull();
    expect(data.status).toBe('approved');
    expect(data.decided_by).toBeTruthy();

    const mail = (await emailsFor(req1.id)).find((s) => s.message_type === 'approved');
    expect(mail).toBeTruthy();
    const text: string = mail.message_content;
    expect(text).toContain('אושרה');
    expect(text).toContain(`תאריך: ${fmtDate(day)}`);
    expect(text).toContain('09:00–12:00');
    expect(text).toContain(`חתום על שם: alice ${alice.username.slice(5)}`);
    expect(text).toContain('חניית מחלקת פרט');
    expect(text).toContain('מיכל מלא (סולר)');
    expect(text).toContain('נקי ומסודר');
    expect(text).toContain('נעול ושכל הציוד הוחזר');
    expect(mail.recipient_email).toBe(alice.email);
    expect(mail.subject).toBe(`הזמנת הרכב אושרה – ${fmtDate(day)}, 09:00–12:00`);

    const { data: notes } = await alice.client.from('notifications').select('*').eq('reservation_id', req1.id);
    expect(notes!.some((n) => n.type === 'reservation_approved')).toBe(true);
  });

  it('29. לחיצה כפולה על אישור אינה יוצרת מייל כפול', async () => {
    const again = await admin.rpc('approve_reservation', { p_id: req1.id });
    expect(again.error?.hint).toBe('ALREADY_DECIDED');
    const approved = (await emailsFor(req1.id)).filter((s) => s.message_type === 'approved');
    expect(approved).toHaveLength(1);
  });

  it('40. הזמינות הציבורית אינה חושפת פרטים אישיים, והמבקש השני רואה רק חסימה', async () => {
    const { data } = await bob.client.from('public_availability').select('*').eq('date', day);
    expect(data).toHaveLength(1);
    expect(Object.keys(data![0]).sort()).toEqual(['availability_status', 'block_type', 'date', 'end_time', 'start_time']);
    expect(data![0].block_type).toBe('reservation');
    const { data: others } = await bob.client.from('reservations').select('*').eq('id', req1.id);
    expect(others).toEqual([]);
  });

  it('23. אין שתי הזמנות מאושרות חופפות – ההודעה וההתנגשות מוצגות למנהל', async () => {
    const { data: r2 } = await bob.client.rpc('submit_reservation_request', request(day, '11:00', '13:00'));
    // בקשה למועד שכבר תפוס נחסמת כבר בהגשה (בלי לחשוף מי תפס)
    expect(r2).toBeNull();
    // בקשה ממתינה שהוגשה לפני האישור – מנסים לאשר אחרי
    const d2 = freeDay();
    const a = await alice.client.rpc('submit_reservation_request', request(d2, '10:00', '12:00'));
    const b = await bob.client.rpc('submit_reservation_request', request(d2, '11:00', '13:00'));
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    expect((await admin.rpc('approve_reservation', { p_id: a.data.id })).error).toBeNull();
    const fail = await admin.rpc('approve_reservation', { p_id: b.data.id });
    expect(fail.error?.code).toBe('PT409');
    expect(fail.error?.message).toBe('לא ניתן לאשר את ההזמנה – הרכב כבר משוריין במועד הזה.');
    const detail = JSON.parse(fail.error!.details);
    expect(detail.requester_name).toContain('alice');
    expect(detail.start_time).toBe('10:00');

    // 28. מייל האישור לא נוצר כשהאישור נכשל
    expect((await emailsFor(b.data.id)).filter((s) => s.message_type === 'approved')).toHaveLength(0);
    const { data: still } = await svc.from('reservations').select('status').eq('id', b.data.id).single();
    expect(still!.status).toBe('pending');
    await admin.rpc('reject_reservation', { p_id: b.data.id, p_reason: 'המועד כבר תפוס' });
  });

  it('אפשר לקבל כמה בקשות ממתינות לאותו זמן', async () => {
    const d = freeDay();
    const a = await alice.client.rpc('submit_reservation_request', request(d, '14:00', '15:00'));
    const b = await bob.client.rpc('submit_reservation_request', request(d, '14:00', '15:00'));
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    const { data } = await svc.from('availability_blocks').select('*').eq('day', d);
    expect(data).toEqual([]);
    await alice.client.rpc('cancel_my_request', { p_id: a.data.id });
    await bob.client.rpc('cancel_my_request', { p_id: b.data.id });
  });

  it('19–20. דחייה מחייבת סיבה, והמייל כולל את הסיבה', async () => {
    const d = freeDay();
    const { data: r } = await bob.client.rpc('submit_reservation_request', request(d, '07:00', '08:00'));
    const noReason = await admin.rpc('reject_reservation', { p_id: r.id, p_reason: ' ' });
    expect(noReason.error?.message).toBe('חובה להזין סיבת דחייה');
    const { data, error } = await admin.rpc('reject_reservation', { p_id: r.id, p_reason: 'הרכב בשימוש מבצעי' });
    expect(error).toBeNull();
    expect(data.status).toBe('rejected');
    const mail = (await emailsFor(r.id)).find((s) => s.message_type === 'rejected');
    expect(mail.message_content).toContain('נדחתה');
    expect(mail.message_content).toContain('סיבה: הרכב בשימוש מבצעי');
  });

  it('21. משתמש מבטל בקשה ממתינה (בלי מייל נוסף), ולא יכול לבטל הזמנה שאושרה', async () => {
    const d = freeDay();
    const { data: r } = await bob.client.rpc('submit_reservation_request', request(d, '07:00', '08:00'));
    const { data, error } = await bob.client.rpc('cancel_my_request', { p_id: r.id });
    expect(error).toBeNull();
    expect(data.status).toBe('cancelled');
    expect(await emailsFor(r.id)).toHaveLength(1); // רק "התקבלה"
    const notMine = await bob.client.rpc('cancel_my_request', { p_id: req1.id });
    expect(notMine.error?.message).toBe('הבקשה לא נמצאה');
    const approvedOwn = await alice.client.rpc('cancel_my_request', { p_id: req1.id });
    expect(approvedOwn.error?.message).toContain('ניתן לבטל רק בקשה שממתינה');
  });

  it('22. מנהל יוצר שריון ישיר – נבדקת התנגשות ונשלח מייל', async () => {
    const d = freeDay();
    const body = {
      p_user_id: bob.id, p_requester_name: null, p_phone: null, p_vehicle_signed_to_name: 'יוסי לוי',
      p_date: d, p_pickup_time: '13:00', p_return_time: '15:00', p_purpose: 'הסעת אורחים',
      p_approver_name: 'דנה כהן', p_approver_rank_role: 'רס"ן', p_notes: null, p_admin_notes: 'שריון ישיר',
      p_client_request_id: crypto.randomUUID(),
    };
    const { data, error } = await admin.rpc('create_direct_reservation', body);
    expect(error).toBeNull();
    expect(data.status).toBe('approved');
    expect(data.source).toBe('direct');
    const mail = (await emailsFor(data.id)).find((s) => s.message_type === 'approved');
    expect(mail.message_content).toContain('חתום על שם: יוסי לוי');
    expect(mail.recipient_email).toBe(bob.email);

    const clash = await admin.rpc('create_direct_reservation', { ...body, p_pickup_time: '14:00', p_return_time: '16:00', p_client_request_id: crypto.randomUUID() });
    expect(clash.error?.code).toBe('PT409');
    // מועד שמתחיל בדיוק כשההזמנה הקודמת מסתיימת – מותר
    const touch = await admin.rpc('create_direct_reservation', { ...body, p_pickup_time: '15:00', p_return_time: '16:00', p_client_request_id: crypto.randomUUID() });
    expect(touch.error).toBeNull();
  });

  it('22b. שריון ישיר לאדם בלי חשבון: אין כתובת מייל, ולכן אין מייל – והסיבה נרשמת ביומן', async () => {
    const d = freeDay();
    const { data, error } = await admin.rpc('create_direct_reservation', {
      p_user_id: null, p_requester_name: 'אורח חיצוני', p_phone: '052-765-4321', p_vehicle_signed_to_name: null,
      p_date: d, p_pickup_time: '08:00', p_return_time: '09:00', p_purpose: 'איסוף אורח',
      p_approver_name: 'דנה כהן', p_approver_rank_role: 'רס"ן', p_notes: null, p_admin_notes: null,
      p_client_request_id: crypto.randomUUID(),
    });
    expect(error).toBeNull();
    expect(await emailsFor(data.id)).toHaveLength(0);
    const { data: log } = await admin.from('audit_log').select('action, details').eq('entity_id', data.id).eq('action', 'email_skipped');
    expect(log).toHaveLength(1);
    expect(log![0].details.reason).toBe('no_email');
  });

  it('24–25. טיפול וחסימה: לא חופפים להזמנה מאושרת, והזמנה לא חופפת לטיפול', async () => {
    const m1 = await admin.rpc('create_maintenance', {
      p_category: 'test', p_reason: 'טסט שנתי', p_date: day, p_start_time: '11:00', p_end_time: '14:00', p_notes: null,
    });
    expect(m1.error?.code).toBe('PT409');
    expect(m1.error?.message).toContain('לא ניתן להוסיף את החסימה');

    const d = freeDay();
    const m2 = await admin.rpc('create_maintenance', {
      p_category: 'periodic_service', p_reason: 'טיפול 30,000', p_date: d, p_start_time: '08:00', p_end_time: '12:00', p_notes: 'במוסך המרכזי',
    });
    expect(m2.error).toBeNull();
    const { data: r } = await svc.from('reservations').insert({
      vehicle_id: m2.data.vehicle_id, user_id: alice.id, requester_name: 'alice', phone: '+972501234567',
      vehicle_signed_to_name: 'alice', date: d, pickup_time: '10:00', return_time: '11:00', purpose: 'בדיקה',
      approver_name: 'דנה', approver_rank_role: 'רס"ן',
    }).select().single();
    const fail = await admin.rpc('approve_reservation', { p_id: r!.id });
    expect(fail.error?.code).toBe('PT409');
    expect(JSON.parse(fail.error!.details).kind).toBe('maintenance');

    // ביטול הטיפול משחרר את המועד
    expect((await admin.rpc('cancel_maintenance', { p_id: m2.data.id })).error).toBeNull();
    expect((await admin.rpc('approve_reservation', { p_id: r!.id })).error).toBeNull();
  });

  it('26. שתי פעולות אישור מקבילות (שני מנהלים) – רק אחת מצליחה', async () => {
    const { data: bobProfile } = await svc.from('profiles').select('id').eq('id', bob.id).single();
    // מנהל שני: bob מקודם למנהל, וחוזר ל-USER בסוף
    expect((await admin.rpc('set_user_role', { p_id: bobProfile!.id, p_role: 'ADMIN' })).error).toBeNull();
    admin2 = await signIn(bob.email);
    try {
      for (let round = 0; round < 5; round++) {
        const d = freeDay();
        const a = await alice.client.rpc('submit_reservation_request', request(d, '09:00', '11:00'));
        const b = await alice.client.rpc('submit_reservation_request', request(d, '10:00', '12:00'));
        const [r1, r2] = await Promise.all([
          admin.rpc('approve_reservation', { p_id: a.data.id }),
          admin2.rpc('approve_reservation', { p_id: b.data.id }),
        ]);
        const ok = [r1, r2].filter((r) => !r.error);
        const failed = [r1, r2].filter((r) => r.error);
        expect(ok, `round ${round}`).toHaveLength(1);
        expect(failed[0].error!.code).toBe('PT409');
        const { data: blocks } = await svc.from('availability_blocks').select('*').eq('day', d);
        expect(blocks).toHaveLength(1);
        const loser = r1.error ? a.data.id : b.data.id;
        await admin.rpc('reject_reservation', { p_id: loser, p_reason: 'המועד כבר תפוס' });
      }
    } finally {
      await admin.rpc('set_user_role', { p_id: bob.id, p_role: 'USER' });
    }
  });

  it('26b. גם בעקיפת כל הפונקציות, מסד הנתונים עצמו דוחה חסימות חופפות', () => {
    const d = freeDay();
    expect(() =>
      psql(`insert into public.availability_blocks (vehicle_id, kind, day, start_time, end_time)
            select id, 'maintenance', '${d}', '09:00', '11:00' from public.vehicles;
            insert into public.availability_blocks (vehicle_id, kind, day, start_time, end_time)
            select id, 'maintenance', '${d}', '10:30', '12:00' from public.vehicles;`),
    ).toThrow(/availability_no_overlap/);
    psql(`delete from public.availability_blocks where day = '${d}';`);
  });

  it('27. עריכת הזמנה בודקת מחדש זמינות, ושינוי מועד שולח מייל מעודכן', async () => {
    const d = freeDay();
    const a = await admin.rpc('create_direct_reservation', {
      p_user_id: alice.id, p_requester_name: null, p_phone: null, p_vehicle_signed_to_name: null,
      p_date: d, p_pickup_time: '08:00', p_return_time: '09:00', p_purpose: 'א', p_approver_name: 'דנה כהן',
      p_approver_rank_role: 'רס"ן', p_notes: null, p_admin_notes: null, p_client_request_id: null,
    });
    expect(a.error?.message).toContain('מטרת הנסיעה'); // מטרה של תו אחד נדחית
    const ok = await admin.rpc('create_direct_reservation', {
      p_user_id: alice.id, p_requester_name: null, p_phone: null, p_vehicle_signed_to_name: null,
      p_date: d, p_pickup_time: '08:00', p_return_time: '09:00', p_purpose: 'נסיעה', p_approver_name: 'דנה כהן',
      p_approver_rank_role: 'רס"ן', p_notes: null, p_admin_notes: null, p_client_request_id: null,
    });
    const other = await admin.rpc('create_direct_reservation', {
      p_user_id: bob.id, p_requester_name: null, p_phone: null, p_vehicle_signed_to_name: null,
      p_date: d, p_pickup_time: '12:00', p_return_time: '13:00', p_purpose: 'נסיעה', p_approver_name: 'דנה כהן',
      p_approver_rank_role: 'רס"ן', p_notes: null, p_admin_notes: null, p_client_request_id: null,
    });
    expect(other.error).toBeNull();
    const base = {
      p_id: ok.data.id, p_date: d, p_purpose: 'נסיעה', p_vehicle_signed_to_name: ok.data.vehicle_signed_to_name,
      p_approver_name: 'דנה כהן', p_approver_rank_role: 'רס"ן', p_notes: null, p_admin_notes: null,
      p_requester_name: null, p_phone: null,
    };
    const clash = await admin.rpc('update_reservation', { ...base, p_pickup_time: '08:00', p_return_time: '12:30' });
    expect(clash.error?.message).toContain('לא ניתן לשמור את השינוי');
    const moved = await admin.rpc('update_reservation', { ...base, p_pickup_time: '09:00', p_return_time: '11:00' });
    expect(moved.error).toBeNull();
    expect(moved.data.revision).toBe(2);
    const { data: block } = await svc.from('availability_blocks').select('*').eq('id', moved.data.occupancy_id).single();
    expect(block!.start_time).toBe('09:00:00');
    const updated = (await emailsFor(ok.data.id)).find((s) => s.message_type === 'updated');
    expect(updated.message_content).toContain('09:00–11:00');
    const { data: hist } = await admin.from('reservation_history').select('*').eq('reservation_id', ok.data.id);
    expect(hist!.length).toBeGreaterThanOrEqual(2);
  });

  it('41. הזמנה שבוטלה או נדחתה אינה ממשיכה לחסום את הרכב', async () => {
    const { data, error } = await admin.rpc('cancel_reservation', { p_id: req1.id, p_reason: 'שינוי בתוכנית' });
    expect(error).toBeNull();
    expect(data.occupancy_id).toBeNull();
    const { data: blocks } = await svc.from('availability_blocks').select('*').eq('day', day);
    expect(blocks).toEqual([]);
    const mail = (await emailsFor(req1.id)).find((s) => s.message_type === 'cancelled');
    expect(mail.message_content).toContain('בוטלה');
    expect(mail.message_content).toContain('סיבה: שינוי בתוכנית');
    // המועד שהתפנה ניתן להזמנה
    const again = await bob.client.rpc('submit_reservation_request', request(day, '09:00', '12:00'));
    expect(again.error).toBeNull();
  });
});

describe('מיילים והתראות', () => {
  it('30–31. שולח ההודעות מעבד את התור (הפעלה מיידית מהמסד) והסטטוס מתעדכן ל"נשלח"', async () => {
    const d = freeDay();
    const { data: r } = await alice.client.rpc('submit_reservation_request', request(d, '16:00', '17:00'));
    const sent = await waitFor(async () => {
      const [m] = await emailsFor(r.id);
      return m?.status === 'sent' ? m : null;
    }, 20_000);
    expect(sent.provider).toBe('log');
    expect(sent.provider_message_id).toMatch(/^log-/);
    expect(sent.attempt_count).toBe(1);
    const { data: attempts } = await svc.from('email_attempts').select('*').eq('outbox_id', sent.id);
    expect(attempts).toHaveLength(1);
    expect(attempts![0].success).toBe(true);
  });

  it('32–33, 36–37. הודעה שנכשלה נשמרת, נשלחת שוב בלי כפילות, וההזמנה נשארת מאושרת', async () => {
    const d = freeDay();
    const { data: r } = await alice.client.rpc('submit_reservation_request', request(d, '18:00', '19:00'));
    await waitFor(async () => (await emailsFor(r.id))[0]?.status === 'sent');
    // מאשרים ותופסים את ההודעה לפני השולח, ומדמים כישלון סופי מ-Gmail
    psql(`update private.app_config set value = value || '-off' where key = 'dispatch_url';`);
    try {
      await admin.rpc('approve_reservation', { p_id: r.id });
      const { data: claimed } = await svc.rpc('email_claim_batch', { p_limit: 10 });
      const mine = claimed!.find((m: { reservation_id: string }) => m.reservation_id === r.id);
      for (const m of claimed!) {
        if (m.id !== mine.id) await svc.rpc('email_complete', { p_id: m.id, p_success: true, p_provider: 'log', p_provider_message_id: 'x', p_error: null });
      }
      await svc.rpc('email_complete', { p_id: mine.id, p_success: false, p_provider: 'log', p_provider_message_id: null, p_error: 'הכתובת נדחתה', p_retryable: false });
      const failed = (await emailsFor(r.id)).find((s) => s.message_type === 'approved');
      expect(failed.status).toBe('failed');
      expect(failed.last_error).toBe('הכתובת נדחתה');
      const { data: res } = await svc.from('reservations').select('status').eq('id', r.id).single();
      expect(res!.status).toBe('approved'); // 37

      // 36. המנהל רואה את הכישלון; משתמש רגיל לא
      const { data: seen } = await admin.from('email_outbox').select('status, last_error').eq('id', failed.id).single();
      expect(seen!.status).toBe('failed');
      expect((await alice.client.from('email_outbox').select('*').eq('id', failed.id)).data).toEqual([]);
      const { data: adminNote } = await admin.from('notifications').select('*').eq('type', 'email_failed').eq('reservation_id', r.id);
      expect(adminNote!.length).toBeGreaterThan(0);

      // 33. שליחה חוזרת: לחיצה כפולה מחזירה לתור פעם אחת בלבד
      const [x, y] = await Promise.all([
        admin.rpc('retry_email', { p_id: failed.id }),
        admin.rpc('retry_email', { p_id: failed.id }),
      ]);
      expect([x, y].filter((q) => !q.error)).toHaveLength(1);
    } finally {
      psql(`update private.app_config set value = replace(value, '-off', '') where key = 'dispatch_url';`);
    }
    psql(`select private.kick_dispatcher();`);
    const done = await waitFor(async () => {
      const m = (await emailsFor(r.id)).find((s) => s.message_type === 'approved');
      return m?.status === 'sent' ? m : null;
    }, 20_000);
    expect(done.attempt_count).toBe(2);
    const { data: attempts } = await svc.from('email_attempts').select('*').eq('outbox_id', done.id).order('attempt_no');
    expect(attempts!.map((a) => a.success)).toEqual([false, true]);
    const { data: log } = await admin.from('audit_log').select('action').eq('entity_id', done.id);
    const actions = log!.map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['email_queued', 'email_failed', 'email_retry', 'email_sent']));
  });

  it('34–35. ההודעות לוקחות את ההנחיות העדכניות מהגדרות הרכב', async () => {
    const { data: before } = await admin.from('vehicle_settings').select('*').single();
    const upd = await admin.rpc('update_vehicle_settings', {
      p_return_location: 'חניון B ליד שער 3', p_fuel_type: 'סולר', p_required_fuel_level: 'מיכל מלא',
      p_cleaning_instructions: 'להחזיר את הרכב נקי ומסודר', p_additional_return_instructions: 'להשאיר את המפתח בתיבה',
    });
    expect(upd.error).toBeNull();
    try {
      const { data: lines } = await alice.client.rpc('return_guideline_lines');
      expect(lines[0]).toBe('להחזיר את הרכב למקום ההחזרה: חניון B ליד שער 3');
      expect(lines).toContain('להשאיר את המפתח בתיבה');
      const d = freeDay();
      const { data: r } = await alice.client.rpc('submit_reservation_request', request(d, '06:00', '07:00'));
      await admin.rpc('approve_reservation', { p_id: r.id });
      const mail = (await emailsFor(r.id)).find((s) => s.message_type === 'approved');
      expect(mail.message_content).toContain('חניון B ליד שער 3');
      expect(mail.message_content).toContain('להשאיר את המפתח בתיבה');
      const { data: log } = await admin.from('audit_log').select('*').eq('action', 'vehicle_settings_updated').order('created_at', { ascending: false }).limit(1);
      expect(log![0].details.after.return_location).toBe('חניון B ליד שער 3');
    } finally {
      await admin.rpc('update_vehicle_settings', {
        p_return_location: before!.return_location, p_fuel_type: before!.fuel_type,
        p_required_fuel_level: before!.required_fuel_level, p_cleaning_instructions: before!.cleaning_instructions,
        p_additional_return_instructions: before!.additional_return_instructions,
      });
    }
  });

  it('38. בלי סיסמת Gmail: המיילים מסומנים כנכשלו עם הסבר, והמערכת ממשיכה לעבוד', async () => {
    const d = freeDay();
    psql(`update private.app_config set value = value || '-off' where key = 'dispatch_url';`);
    // הפעלות של השולח שכבר יצאו לפני הכיבוי עלולות לתפוס את המייל החדש – מחכים שיסתיימו
    await sleep(2500);
    try {
      const { data: r, error } = await alice.client.rpc('submit_reservation_request', request(d, '20:00', '21:00'));
      expect(error).toBeNull();
      const { data: n } = await svc.rpc('email_mark_unconfigured');
      expect(n).toBeGreaterThanOrEqual(1);
      const [m] = await emailsFor(r.id);
      expect(m.status).toBe('failed');
      expect(m.last_error).toContain('שליחת המיילים עדיין לא הוגדרה');
      const { data: notes } = await alice.client.from('notifications').select('*').eq('reservation_id', r.id);
      expect(notes!.length).toBeGreaterThan(0);
    } finally {
      psql(`update private.app_config set value = replace(value, '-off', '') where key = 'dispatch_url';`);
    }
  });

  it('מצב השולח מוצג למנהל בלבד', async () => {
    const { data, error } = await admin.functions.invoke('dispatch', { body: { action: 'status' } });
    expect(error).toBeNull();
    expect(data.email.configured).toBe(true);
    expect(data.email.provider).toBe('log');
    expect(data.email.devMode).toBe(true);
    expect(data.push.configured).toBe(true);
    const denied = await alice.client.functions.invoke('dispatch', { body: { action: 'status' } });
    expect(denied.error).not.toBeNull();
    const check = await admin.functions.invoke('dispatch', { body: { action: 'email_check' } });
    expect(check.error).toBeNull();
    expect(check.data).toEqual({ ok: true, step: 'log' });
    const checkDenied = await alice.client.functions.invoke('dispatch', { body: { action: 'email_check' } });
    expect(checkDenied.error).not.toBeNull();
  });
});

describe('סנכרון ונתונים', () => {
  it('39. שינוי מופיע בזמן אמת אצל משתמשים רלוונטיים', async () => {
    const events: string[] = [];
    // A unique channel per attempt, so a retry never reuses a subscribed channel.
    const channel = bob.client
      .channel(`test-availability-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'availability_blocks' }, (p) => events.push(p.eventType))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${bob.id}` }, () => events.push('notification'));
    try {
      await new Promise<void>((resolve, reject) => {
        channel.subscribe((s) => (s === 'SUBSCRIBED' ? resolve() : s === 'CHANNEL_ERROR' ? reject(new Error(s)) : null));
      });
      // Give the replication listener time to attach (slower on a freshly started stack).
      await sleep(process.env.CI ? 5000 : 1000);
      const d = freeDay();
      const { data: r } = await bob.client.rpc('submit_reservation_request', request(d, '10:00', '11:00'));
      await admin.rpc('approve_reservation', { p_id: r.id });
      await waitFor(async () => events.includes('INSERT') && events.includes('notification'), 30_000);
      expect(events).toContain('INSERT');
    } finally {
      await bob.client.removeChannel(channel);
    }
  });

  it('42. נתונים נשמרים אחרי יציאה וכניסה מחדש', async () => {
    await alice.client.auth.signOut();
    const fresh = await signIn(alice.email);
    const { data } = await fresh.from('reservations').select('id');
    expect(data!.length).toBeGreaterThan(3);
  });

  it('יומן הפעילות אינו ניתן לעריכה או למחיקה – גם לא בהרשאות שרת', async () => {
    const upd = await svc.from('audit_log').update({ action: 'x' }).gt('id', 0).select();
    expect(upd.error).not.toBeNull();
    const del = await svc.from('audit_log').delete().gt('id', 0).select();
    expect(del.error).not.toBeNull();
    expect(() => psql('delete from public.audit_log;')).toThrow(/אינו ניתן לעריכה/);
  });

  it('השבתת משתמש חוסמת את הגישה שלו מיד', async () => {
    await admin.rpc('set_user_active', { p_id: bob.id, p_active: false });
    const { data } = await bob.client.from('availability_blocks').select('*');
    expect(data).toEqual([]);
    const { error } = await bob.client.rpc('submit_reservation_request', request(freeDay(), '09:00', '10:00'));
    expect(error?.message).toContain('החשבון אינו פעיל');
    await admin.rpc('set_user_active', { p_id: bob.id, p_active: true });
  });
});

describe('התאמה בין הדפדפן לשרת', () => {
  it('כלל נרמול הטלפון זהה בצד הלקוח ובמסד הנתונים', async () => {
    const { normalizeIlPhone } = await import('../src/lib/phone');
    const inputs = ['050-123-4567', '+972 52 765 4321', '0527654321', '00972501234567', '972501234567', '(054) 111-2222', '02-1234567', '05012345', 'abc'];
    for (const p of inputs) {
      const { data, error } = await svc.rpc('normalize_il_phone', { p });
      expect(error).toBeNull();
      expect(normalizeIlPhone(p)).toBe(data);
    }
  });
});
