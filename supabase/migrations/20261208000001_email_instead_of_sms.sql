-- =====================================================================
-- מעבר מ-SMS למייל (08/12/2026)
-- SMS עלה כ-7 ש"ח להזמנה, ולכן ההודעות לעובד (בקשה התקבלה, אושרה, נדחתה,
-- בוטלה, עודכנה) נשלחות עכשיו במייל מחשבון ה-Gmail של האפליקציה, לכתובת
-- שבפרופיל. ההתראות באתר ובטלפון (Web Push) לא השתנו.
-- התור, הניסיונות החוזרים והמניעה של שליחה כפולה נשארו כפי שהיו –
-- רק הערוץ השתנה: הטבלאות והפונקציות עוברות לשמות email_*.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. הסרת פונקציות ה-SMS (נוצרות מחדש למטה בשמות של מייל)
-- ---------------------------------------------------------------------
drop function if exists private.enqueue_sms(public.reservations, public.sms_message_type, text);
drop function if exists private.build_sms(public.sms_message_type, public.reservations, text);
drop function if exists private.sms_segments(text);
drop function if exists public.retry_sms(uuid);
drop function if exists public.sms_claim_batch(integer);
drop function if exists public.sms_complete(uuid, boolean, text, text, text, boolean);
drop function if exists public.sms_mark_unconfigured();

-- ---------------------------------------------------------------------
-- 2. הטבלאות והסוגים: שינוי שם, ונמען לפי כתובת מייל במקום טלפון
-- ---------------------------------------------------------------------
alter type public.sms_status rename to email_status;
alter type public.sms_message_type rename to email_message_type;

alter table public.sms_outbox rename to email_outbox;
alter table public.sms_attempts rename to email_attempts;

alter table public.email_outbox rename constraint sms_outbox_pkey to email_outbox_pkey;
alter table public.email_outbox rename constraint sms_outbox_idempotency_key_key to email_outbox_idempotency_key_key;
alter table public.email_outbox rename constraint sms_outbox_reservation_id_fkey to email_outbox_reservation_id_fkey;
alter table public.email_outbox rename constraint sms_outbox_recipient_user_id_fkey to email_outbox_recipient_user_id_fkey;
alter table public.email_attempts rename constraint sms_attempts_pkey to email_attempts_pkey;
alter table public.email_attempts rename constraint sms_attempts_outbox_id_fkey to email_attempts_outbox_id_fkey;
alter index public.sms_outbox_due_idx rename to email_outbox_due_idx;
alter index public.sms_outbox_created_idx rename to email_outbox_created_idx;
alter index public.sms_attempts_outbox_idx rename to email_attempts_outbox_idx;

alter policy sms_outbox_select_admin on public.email_outbox rename to email_outbox_select_admin;
alter policy sms_attempts_select_admin on public.email_attempts rename to email_attempts_select_admin;

alter table public.email_outbox add column recipient_email text, add column subject text;
-- שורות ישנות (אם יש) מקבלות את הכתובת מהפרופיל, כדי שהעמודות יוכלו להיות חובה
update public.email_outbox o
   set recipient_email = coalesce((select p.email from public.profiles p where p.id = o.recipient_user_id),
                                  'unknown@invalid'),
       subject = '(הודעת SMS מלפני המעבר למייל)';
alter table public.email_outbox
  alter column recipient_email set not null,
  alter column subject set not null,
  add constraint email_outbox_recipient_email_check check (position('@' in recipient_email) > 1),
  drop column recipient_phone,
  drop column segments;

comment on table public.email_outbox is 'תור המיילים לעובדים על ההזמנות שלהם, עם ניסיונות חוזרים ומפתח נגד שליחה כפולה';
comment on table public.email_attempts is 'יומן ניסיונות השליחה של כל מייל';

-- ---------------------------------------------------------------------
-- 3. תבניות המייל: נושא וגוף (טקסט פשוט; השולח עוטף אותו גם ב-HTML)
-- ---------------------------------------------------------------------
create or replace function private.email_subject(p_type public.email_message_type, r public.reservations)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  slot text := private.fmt_date(r.date) || ', ' || private.fmt_time(r.pickup_time) || '–' || private.fmt_time(r.return_time);
begin
  return case p_type
    when 'request_received' then 'בקשתך לרכב התקבלה וממתינה לאישור (' || slot || ')'
    when 'approved' then 'הזמנת הרכב אושרה – ' || slot
    when 'updated' then 'פרטי הזמנת הרכב עודכנו – ' || slot
    when 'rejected' then 'בקשתך לרכב ל-' || private.fmt_date(r.date) || ' נדחתה'
    when 'cancelled' then 'הזמנת הרכב ל-' || slot || ' בוטלה'
  end;
end;
$$;

create or replace function private.build_email(
  p_type public.email_message_type, r public.reservations, p_name text)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  guide text := '';
  line text;
  i integer := 0;
  slot text := private.fmt_time(r.pickup_time) || '–' || private.fmt_time(r.return_time);
begin
  if p_type in ('approved', 'updated') then
    foreach line in array public.return_guideline_lines() loop
      i := i + 1;
      guide := guide || E'\n' || i || '. ' || line || '.';
    end loop;
  end if;

  case p_type
    when 'request_received' then
      return format(
        E'שלום %s,\nבקשתך לשריון רכב מחלקת פרט התקבלה וממתינה לאישור.\nמועד מבוקש: %s, %s.\n\n' ||
        'שים לב: אין לראות בהודעה זו אישור לשימוש ברכב. מייל נוסף יישלח אליך לאחר החלטת המנהל.',
        p_name, private.fmt_date(r.date), slot);
    when 'approved' then
      return format(
        E'שלום %s,\nהזמנתך לרכב מחלקת פרט אושרה! 🚗\n\nפרטי ההזמנה:\nתאריך: %s\nשעות: %s\n' ||
        E'השימוש ברכב חתום על שם: %s\n\nחשוב בהחזרת הרכב:%s\n\nנסיעה טובה ובטוחה!',
        p_name, private.fmt_date(r.date), slot, r.vehicle_signed_to_name, guide);
    when 'updated' then
      return format(
        E'שלום %s,\nפרטי הזמנתך לרכב מחלקת פרט עודכנו. 🚗\n\nהפרטים המעודכנים:\nתאריך: %s\nשעות: %s\n' ||
        E'השימוש ברכב חתום על שם: %s\n\nחשוב בהחזרת הרכב:%s\n\nנסיעה טובה ובטוחה!',
        p_name, private.fmt_date(r.date), slot, r.vehicle_signed_to_name, guide);
    when 'rejected' then
      return format(
        E'שלום %s,\nבקשתך לשריון רכב מחלקת פרט לתאריך %s נדחתה.\nסיבה: %s.\n\n' ||
        'לפרטים נוספים ניתן לפנות למנהל המערכת.',
        p_name, private.fmt_date(r.date), regexp_replace(btrim(r.rejection_reason), '[.\s]+$', ''));
    when 'cancelled' then
      return format(
        E'שלום %s,\nהזמנתך לרכב מחלקת פרט לתאריך %s, %s בוטלה, ואין להשתמש ברכב במועד זה.%s\n\n' ||
        'לפרטים נוספים ניתן לפנות למנהל המערכת.',
        p_name, private.fmt_date(r.date), slot,
        case when nullif(btrim(r.cancellation_reason), '') is not null
             then E'\nסיבה: ' || regexp_replace(btrim(r.cancellation_reason), '[.\s]+$', '') || '.'
             else '' end);
  end case;
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. הכנסת מייל לתור, באותה טרנזקציה של שינוי הסטטוס.
-- מפתח ה-idempotency מונע מייל כפול גם בלחיצה כפולה.
-- אין משתמש רשום (שריון ישיר בלי משתמש) או אין הסכמה – המייל מדולג ונרשם ביומן.
-- ---------------------------------------------------------------------
create or replace function private.enqueue_email(
  r public.reservations, p_type public.email_message_type, p_key text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text;
  v_name text := r.requester_name;
  v_consent boolean := false;
  v_id uuid;
begin
  if r.user_id is not null then
    select p.email, p.sms_consent, p.full_name
      into v_email, v_consent, v_name
      from public.profiles p where p.id = r.user_id;
  end if;

  if v_email is null or not coalesce(v_consent, false) then
    perform private.audit('email_skipped', 'reservation', r.id::text,
      jsonb_build_object('message_type', p_type,
                         'reason', case when v_email is null then 'no_email' else 'no_consent' end));
    return null;
  end if;

  insert into public.email_outbox (reservation_id, recipient_user_id, recipient_email, message_type,
                                   subject, message_content, idempotency_key)
  values (r.id, r.user_id, v_email, p_type, private.email_subject(p_type, r),
          private.build_email(p_type, r, coalesce(v_name, r.requester_name)), p_key)
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  if v_id is not null then
    perform private.audit('email_queued', 'email', v_id::text,
      jsonb_build_object('reservation_id', r.id, 'message_type', p_type));
    perform private.kick_dispatcher();
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. מנהל: שליחה חוזרת של מייל שנכשל. רק בסטטוס "נכשל", ולכן לחיצה
-- כפולה לא יוצרת שתי שליחות: השנייה תמצא אותו כבר בסטטוס "ממתין".
-- ---------------------------------------------------------------------
create or replace function public.retry_email(p_id uuid)
returns public.email_outbox
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  o public.email_outbox;
begin
  update public.email_outbox
     set status = 'pending', next_attempt_at = now(), max_attempts = attempt_count + 3,
         locked_at = null, last_error = null
   where id = p_id and status = 'failed'
  returning * into o;
  if not found then
    raise exception using message = 'ניתן לשלוח שוב רק מייל שנכשל', errcode = 'PT409';
  end if;
  perform private.audit('email_retry', 'email', o.id::text,
    jsonb_build_object('reservation_id', o.reservation_id, 'message_type', o.message_type));
  perform private.kick_dispatcher();
  return o;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. שרת בלבד (service_role): שולח ההודעות
-- ---------------------------------------------------------------------
create or replace function public.email_claim_batch(p_limit integer default 10)
returns setof public.email_outbox
language plpgsql security definer set search_path = ''
as $$
declare
  o public.email_outbox;
begin
  -- מייל שנתקע ב"בשליחה" (השולח נקטע): לא שולחים שוב אוטומטית, כי ייתכן
  -- שהוא כבר יצא. מסמנים "נכשל" והמנהל מחליט.
  for o in
    update public.email_outbox
       set status = 'failed', locked_at = null,
           last_error = 'תוצאת השליחה אינה ידועה (השליחה נקטעה). כדאי לבדוק עם הנמען לפני שליחה חוזרת'
     where status = 'processing' and locked_at < now() - interval '5 minutes'
    returning *
  loop
    update public.email_attempts set finished_at = now(), success = false, error = o.last_error
     where outbox_id = o.id and attempt_no = o.attempt_count and finished_at is null;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
    values (null, 'email_failed', 'email', o.id::text, jsonb_build_object('reason', 'stale_processing'));
  end loop;

  for o in
    with due as (
      select id from public.email_outbox
       where status = 'pending' and next_attempt_at <= now()
       order by created_at
       for update skip locked
       limit greatest(1, least(p_limit, 50)))
    update public.email_outbox s
       set status = 'processing', locked_at = now(), attempt_count = s.attempt_count + 1
      from due
     where s.id = due.id
    returning s.*
  loop
    insert into public.email_attempts (outbox_id, attempt_no) values (o.id, o.attempt_count);
    return next o;
  end loop;
  return;
end;
$$;

create or replace function public.email_complete(
  p_id uuid, p_success boolean, p_provider text, p_provider_message_id text, p_error text,
  p_retryable boolean default true)
returns public.email_outbox
language plpgsql security definer set search_path = ''
as $$
declare
  o public.email_outbox;
begin
  select * into o from public.email_outbox where id = p_id for update;
  if not found or o.status <> 'processing' then
    return o;
  end if;

  update public.email_attempts
     set finished_at = now(), success = p_success, provider = p_provider,
         provider_message_id = p_provider_message_id, error = left(p_error, 1000)
   where outbox_id = o.id and attempt_no = o.attempt_count;

  if p_success then
    update public.email_outbox
       set status = 'sent', sent_at = now(), locked_at = null, last_error = null,
           provider = p_provider, provider_message_id = p_provider_message_id
     where id = p_id returning * into o;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
    values (null, 'email_sent', 'email', o.id::text,
            jsonb_build_object('reservation_id', o.reservation_id, 'message_type', o.message_type,
                               'provider', p_provider, 'provider_message_id', p_provider_message_id));
  elsif o.attempt_count >= o.max_attempts or not coalesce(p_retryable, true) then
    update public.email_outbox
       set status = 'failed', locked_at = null, last_error = left(p_error, 1000), provider = p_provider
     where id = p_id returning * into o;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
    values (null, 'email_failed', 'email', o.id::text,
            jsonb_build_object('reservation_id', o.reservation_id, 'message_type', o.message_type,
                               'error', left(p_error, 300), 'attempts', o.attempt_count));
    perform private.notify_admins('שליחת מייל נכשלה',
      'המייל אל ' || o.recipient_email || ' לא נשלח אחרי ' || o.attempt_count
        || ' ניסיונות. אפשר לשלוח שוב מעמוד המיילים.',
      'email_failed', o.reservation_id, '/admin/emails');
  else
    update public.email_outbox
       set status = 'pending', locked_at = null, last_error = left(p_error, 1000), provider = p_provider,
           next_attempt_at = now() + (power(2, o.attempt_count) * interval '1 minute')
     where id = p_id returning * into o;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
    values (null, 'email_attempt_failed', 'email', o.id::text,
            jsonb_build_object('error', left(p_error, 300), 'attempt', o.attempt_count));
  end if;
  return o;
end;
$$;

-- שליחת המיילים לא הוגדרה (חסרה סיסמת האפליקציה): לא משאירים מיילים לחכות
-- שבועות (הם היו יוצאים כולם בבת אחת). מסמנים "נכשל" עם סיבה ברורה.
create or replace function public.email_mark_unconfigured()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  with f as (
    update public.email_outbox
       set status = 'failed',
           last_error = 'שליחת המיילים עדיין לא הוגדרה (חסרה סיסמת האפליקציה של Gmail). לאחר ההגדרה אפשר לשלוח שוב מעמוד המיילים'
     where status = 'pending'
    returning id)
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  select null, 'email_failed', 'email', id::text, '{"reason":"provider_not_configured"}'::jsonb from f;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. פעולות ההזמנה: אותן פונקציות, רק עם מייל במקום SMS
-- ---------------------------------------------------------------------
create or replace function public.submit_reservation_request(
  p_date date,
  p_pickup_time time,
  p_return_time time,
  p_purpose text,
  p_approver_name text,
  p_approver_rank_role text,
  p_notes text default null,
  p_client_request_id uuid default null)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_active();
  p public.profiles;
  r public.reservations;
  v_vehicle uuid;
  v_purpose text := private.required_text(p_purpose, 'מטרת הנסיעה', 300);
  v_approver text := private.required_text(p_approver_name, 'שם הגורם המאשר', 80);
  v_rank text := private.required_text(p_approver_rank_role, 'דרגה / תפקיד של הגורם המאשר', 80);
  v_notes text := private.optional_text(p_notes, 'הערות', 1000);
begin
  -- לחיצה כפולה: אותה בקשה חוזרת עם אותו מזהה – מחזירים את הקיימת
  if p_client_request_id is not null then
    select * into r from public.reservations
     where user_id = v_uid and client_request_id = p_client_request_id;
    if found then return r; end if;
  end if;

  select * into p from public.profiles where id = v_uid;
  if p.phone is null then
    raise exception using message = 'יש להגדיר מספר טלפון נייד תקין בפרופיל לפני שליחת בקשה', errcode = 'PT400';
  end if;
  if not p.sms_consent then  -- הסכמה לקבלת הודעות תפעוליות (השם נשאר מימי ה-SMS)
    raise exception using message = 'יש לאשר בפרופיל קבלת הודעות תפעוליות במייל לפני שליחת בקשה', errcode = 'PT400';
  end if;

  perform private.assert_valid_slot(p_date, p_pickup_time, p_return_time);

  if (select count(*) from public.reservations
       where user_id = v_uid and status = 'pending' and date >= private.local_now()::date) >= 5 then
    raise exception using
      message = 'יש לך כבר 5 בקשות ממתינות. ניתן להגיש בקשה נוספת אחרי שהמנהל יחליט על הקיימות',
      errcode = 'PT429';
  end if;

  select id into v_vehicle from public.vehicles limit 1;

  -- מועד שכבר תפוס בוודאות: לא שולחים בקשה חסרת סיכוי (בלי לחשוף מי תפס)
  if exists (select 1 from public.availability_blocks b
              where b.vehicle_id = v_vehicle
                and b.period && tsrange(p_date + p_pickup_time, p_date + p_return_time, '[)')) then
    raise exception using message = 'הרכב כבר תפוס במועד הזה. יש לבחור מועד אחר', errcode = 'PT409';
  end if;

  insert into public.reservations (
    vehicle_id, user_id, created_by, source, requester_name, phone, vehicle_signed_to_name,
    date, pickup_time, return_time, purpose, approver_name, approver_rank_role, notes, client_request_id)
  values (
    v_vehicle, v_uid, v_uid, 'request', p.full_name, p.phone, p.full_name,
    p_date, p_pickup_time, p_return_time, v_purpose, v_approver, v_rank, v_notes, p_client_request_id)
  on conflict on constraint reservations_client_request_unique do nothing
  returning * into r;

  if r.id is null then
    select * into r from public.reservations
     where user_id = v_uid and client_request_id = p_client_request_id;
    return r;
  end if;

  perform private.audit('reservation_requested', 'reservation', r.id::text,
    jsonb_build_object('date', r.date, 'pickup_time', r.pickup_time, 'return_time', r.return_time));
  perform private.notify_admins('בקשת שריון חדשה',
    p.full_name || ' ביקש/ה את הרכב ל-' || private.slot_text(r.date, r.pickup_time, r.return_time) || '.',
    'reservation_requested', r.id, '/admin/requests');
  perform private.notify(v_uid, 'הבקשה התקבלה',
    'הבקשה ל-' || private.slot_text(r.date, r.pickup_time, r.return_time)
      || ' ממתינה לאישור המנהל. זה עדיין לא אישור לשימוש ברכב.',
    'reservation_received', r.id, '/reservations');
  perform private.enqueue_email(r, 'request_received', 'request_received:' || r.id);
  return r;
end;
$$;

create or replace function public.approve_reservation(p_id uuid)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  r public.reservations;
  v_conflict jsonb;
  c_msg constant text := 'לא ניתן לאשר את ההזמנה – הרכב כבר משוריין במועד הזה.';
begin
  perform private.lock_vehicle();
  r := private.get_reservation_for_update(p_id);

  if r.status = 'approved' then
    raise exception using message = 'ההזמנה כבר אושרה', errcode = 'PT409', hint = 'ALREADY_DECIDED';
  end if;
  if r.status <> 'pending' then
    raise exception using message = 'לא ניתן לאשר בקשה בסטטוס "' || private.status_he(r.status) || '"',
      errcode = 'PT409', hint = 'ALREADY_DECIDED';
  end if;
  if (r.date + r.pickup_time) <= private.local_now() then
    raise exception using message = 'מועד הבקשה כבר עבר ולא ניתן לאשר אותה', errcode = 'PT400';
  end if;

  -- בדיקה מחודשת של הזמינות בפועל, תחת הנעילה
  v_conflict := private.find_conflict(r.vehicle_id, r.date, r.pickup_time, r.return_time);
  if v_conflict is not null then
    perform private.raise_conflict(c_msg, v_conflict);
  end if;

  begin
    update public.reservations
       set status = 'approved', decided_at = now(), decided_by = v_admin
     where id = p_id
    returning * into r;
  exception when exclusion_violation then
    perform private.raise_conflict(c_msg,
      private.find_conflict(r.vehicle_id, r.date, r.pickup_time, r.return_time));
  end;

  perform private.audit('reservation_approved', 'reservation', r.id::text,
    jsonb_build_object('date', r.date, 'pickup_time', r.pickup_time, 'return_time', r.return_time));
  perform private.notify(r.user_id, 'ההזמנה אושרה 🚗',
    'הזמנתך ל-' || private.slot_text(r.date, r.pickup_time, r.return_time)
      || ' אושרה. הוראות ההחזרה נשלחו אליך במייל ומופיעות גם בעמוד ההנחיות.',
    'reservation_approved', r.id, '/reservations');
  perform private.enqueue_email(r, 'approved', 'approved:' || r.id || ':' || r.revision);
  return r;
end;
$$;

create or replace function public.reject_reservation(p_id uuid, p_reason text)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  r public.reservations;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if char_length(v_reason) < 2 then
    raise exception using message = 'חובה להזין סיבת דחייה', errcode = 'PT400';
  end if;
  if char_length(v_reason) > 300 then
    raise exception using message = 'סיבת הדחייה ארוכה מדי (עד 300 תווים)', errcode = 'PT400';
  end if;

  r := private.get_reservation_for_update(p_id);
  if r.status <> 'pending' then
    raise exception using message = 'ניתן לדחות רק בקשה שממתינה לאישור', errcode = 'PT409',
      hint = 'ALREADY_DECIDED';
  end if;

  update public.reservations
     set status = 'rejected', rejection_reason = v_reason, decided_at = now(), decided_by = v_admin
   where id = p_id
  returning * into r;

  perform private.audit('reservation_rejected', 'reservation', r.id::text,
    jsonb_build_object('reason', v_reason));
  perform private.notify(r.user_id, 'הבקשה נדחתה',
    'הבקשה ל-' || private.slot_text(r.date, r.pickup_time, r.return_time) || ' נדחתה. סיבה: ' || v_reason,
    'reservation_rejected', r.id, '/reservations');
  perform private.enqueue_email(r, 'rejected', 'rejected:' || r.id);
  return r;
end;
$$;

create or replace function public.cancel_reservation(p_id uuid, p_reason text default null)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  r public.reservations;
  v_reason text := private.optional_text(p_reason, 'סיבת הביטול', 300);
begin
  r := private.get_reservation_for_update(p_id);
  if r.status <> 'approved' then
    raise exception using
      message = 'ניתן לבטל רק הזמנה שאושרה. בקשה ממתינה יש לדחות', errcode = 'PT409',
      hint = 'ALREADY_DECIDED';
  end if;

  update public.reservations
     set status = 'cancelled', cancellation_reason = v_reason, cancelled_at = now(), cancelled_by = v_admin
   where id = p_id
  returning * into r;

  perform private.audit('reservation_cancelled', 'reservation', r.id::text,
    jsonb_build_object('reason', v_reason));
  perform private.notify(r.user_id, 'ההזמנה בוטלה',
    'הזמנתך ל-' || private.slot_text(r.date, r.pickup_time, r.return_time) || ' בוטלה על ידי מנהל המערכת.'
      || coalesce(' סיבה: ' || v_reason, ''),
    'reservation_cancelled', r.id, '/reservations');
  perform private.enqueue_email(r, 'cancelled', 'cancelled:' || r.id);
  return r;
end;
$$;

create or replace function public.update_reservation(
  p_id uuid,
  p_date date,
  p_pickup_time time,
  p_return_time time,
  p_purpose text,
  p_vehicle_signed_to_name text,
  p_approver_name text,
  p_approver_rank_role text,
  p_notes text default null,
  p_admin_notes text default null,
  p_requester_name text default null,
  p_phone text default null)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  r public.reservations;
  v_old public.reservations;
  v_conflict jsonb;
  v_time_changed boolean;
  v_signed text := private.required_text(p_vehicle_signed_to_name, 'שם החותם על הרכב', 80);
  v_phone text;
  c_msg constant text := 'לא ניתן לשמור את השינוי – הרכב כבר משוריין במועד הזה.';
begin
  perform private.lock_vehicle();
  v_old := private.get_reservation_for_update(p_id);
  if v_old.status not in ('pending', 'approved') then
    raise exception using message = 'לא ניתן לערוך הזמנה בסטטוס "' || private.status_he(v_old.status) || '"',
      errcode = 'PT409';
  end if;

  v_time_changed := (p_date, p_pickup_time, p_return_time)
                    is distinct from (v_old.date, v_old.pickup_time, v_old.return_time);
  if v_time_changed then
    perform private.assert_valid_slot(p_date, p_pickup_time, p_return_time);
    if v_old.status = 'approved' then
      v_conflict := private.find_conflict(v_old.vehicle_id, p_date, p_pickup_time, p_return_time,
                                          v_old.occupancy_id);
      if v_conflict is not null then
        perform private.raise_conflict(c_msg, v_conflict);
      end if;
    end if;
  end if;

  if nullif(btrim(coalesce(p_phone, '')), '') is null then
    v_phone := v_old.phone;
  else
    v_phone := public.normalize_il_phone(p_phone);
    if v_phone is null then
      raise exception using message = 'מספר הטלפון אינו מספר נייד ישראלי תקין', errcode = 'PT400';
    end if;
  end if;

  begin
    update public.reservations
       set date = p_date, pickup_time = p_pickup_time, return_time = p_return_time,
           purpose = private.required_text(p_purpose, 'מטרת הנסיעה', 300),
           vehicle_signed_to_name = v_signed,
           approver_name = private.required_text(p_approver_name, 'שם הגורם המאשר', 80),
           approver_rank_role = private.required_text(p_approver_rank_role, 'דרגה / תפקיד', 80),
           notes = private.optional_text(p_notes, 'הערות', 1000),
           admin_notes = private.optional_text(p_admin_notes, 'הערות ניהוליות', 2000),
           requester_name = coalesce(private.optional_text(p_requester_name, 'שם המבקש', 80), requester_name),
           phone = v_phone
     where id = p_id
    returning * into r;
  exception when exclusion_violation then
    perform private.raise_conflict(c_msg,
      private.find_conflict(v_old.vehicle_id, p_date, p_pickup_time, p_return_time, v_old.occupancy_id));
  end;

  perform private.audit('reservation_updated', 'reservation', r.id::text,
    jsonb_build_object('time_changed', v_time_changed,
                       'from', private.slot_text(v_old.date, v_old.pickup_time, v_old.return_time),
                       'to', private.slot_text(r.date, r.pickup_time, r.return_time),
                       'signed_to_changed', v_old.vehicle_signed_to_name is distinct from r.vehicle_signed_to_name));

  if v_time_changed or v_old.vehicle_signed_to_name is distinct from r.vehicle_signed_to_name then
    perform private.notify(r.user_id, 'פרטי ההזמנה עודכנו',
      'המועד המעודכן: ' || private.slot_text(r.date, r.pickup_time, r.return_time) || '.',
      'reservation_updated', r.id, '/reservations');
    if r.status = 'approved' then
      perform private.enqueue_email(r, 'updated',
        'updated:' || r.id || ':' || r.revision || ':' || md5(r.vehicle_signed_to_name));
    end if;
  end if;
  return r;
end;
$$;

create or replace function public.create_direct_reservation(
  p_user_id uuid,
  p_requester_name text,
  p_phone text,
  p_vehicle_signed_to_name text,
  p_date date,
  p_pickup_time time,
  p_return_time time,
  p_purpose text,
  p_approver_name text,
  p_approver_rank_role text,
  p_notes text default null,
  p_admin_notes text default null,
  p_client_request_id uuid default null)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_vehicle uuid;
  p public.profiles;
  r public.reservations;
  v_name text;
  v_phone text;
  v_conflict jsonb;
  c_msg constant text := 'לא ניתן ליצור את השריון – הרכב כבר משוריין במועד הזה.';
begin
  v_vehicle := private.lock_vehicle();

  if p_client_request_id is not null then
    select * into r from public.reservations
     where created_by = v_admin and client_request_id = p_client_request_id;
    if found then return r; end if;
  end if;

  perform private.assert_valid_slot(p_date, p_pickup_time, p_return_time);

  if p_user_id is not null then
    select * into p from public.profiles where id = p_user_id;
    if not found then
      raise exception using message = 'המשתמש שנבחר לא נמצא', errcode = 'PT404';
    end if;
  end if;

  v_name := coalesce(private.optional_text(p_requester_name, 'שם המבקש', 80), p.full_name);
  if v_name is null or char_length(v_name) < 2 then
    raise exception using message = 'יש למלא את שם המבקש', errcode = 'PT400';
  end if;

  if nullif(btrim(coalesce(p_phone, '')), '') is null then
    v_phone := p.phone;
  else
    v_phone := public.normalize_il_phone(p_phone);
    if v_phone is null then
      raise exception using message = 'מספר הטלפון אינו מספר נייד ישראלי תקין', errcode = 'PT400';
    end if;
  end if;

  v_conflict := private.find_conflict(v_vehicle, p_date, p_pickup_time, p_return_time);
  if v_conflict is not null then
    perform private.raise_conflict(c_msg, v_conflict);
  end if;

  begin
    insert into public.reservations (
      vehicle_id, user_id, created_by, source, requester_name, phone, vehicle_signed_to_name,
      date, pickup_time, return_time, purpose, approver_name, approver_rank_role, notes, admin_notes,
      status, decided_at, decided_by, client_request_id)
    values (
      v_vehicle, p_user_id, v_admin, 'direct', v_name, v_phone,
      coalesce(private.optional_text(p_vehicle_signed_to_name, 'שם החותם על הרכב', 80), v_name),
      p_date, p_pickup_time, p_return_time,
      private.required_text(p_purpose, 'מטרת הנסיעה', 300),
      private.required_text(p_approver_name, 'שם הגורם המאשר', 80),
      private.required_text(p_approver_rank_role, 'דרגה / תפקיד', 80),
      private.optional_text(p_notes, 'הערות', 1000),
      private.optional_text(p_admin_notes, 'הערות ניהוליות', 2000),
      'approved', now(), v_admin, p_client_request_id)
    returning * into r;
  exception when exclusion_violation then
    perform private.raise_conflict(c_msg,
      private.find_conflict(v_vehicle, p_date, p_pickup_time, p_return_time));
  end;

  perform private.audit('reservation_direct_created', 'reservation', r.id::text,
    jsonb_build_object('date', r.date, 'pickup_time', r.pickup_time, 'return_time', r.return_time,
                       'user_id', r.user_id, 'signed_to', r.vehicle_signed_to_name));
  perform private.notify(r.user_id, 'נוצר עבורך שריון רכב 🚗',
    'מנהל המערכת שריין עבורך את הרכב ל-' || private.slot_text(r.date, r.pickup_time, r.return_time) || '.',
    'reservation_approved', r.id, '/reservations');
  perform private.enqueue_email(r, 'approved', 'approved:' || r.id || ':' || r.revision);
  return r;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. הרשאות
-- ---------------------------------------------------------------------
revoke execute on function public.retry_email(uuid) from public, anon;
revoke execute on function public.email_claim_batch(integer) from public, anon, authenticated;
revoke execute on function public.email_complete(uuid, boolean, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.email_mark_unconfigured() from public, anon, authenticated;
revoke execute on function private.enqueue_email(public.reservations, public.email_message_type, text) from public, anon, authenticated;
revoke execute on function private.build_email(public.email_message_type, public.reservations, text) from public, anon, authenticated;
revoke execute on function private.email_subject(public.email_message_type, public.reservations) from public, anon, authenticated;

grant execute on function public.retry_email(uuid) to authenticated;
grant execute on function public.email_claim_batch(integer) to service_role;
grant execute on function public.email_complete(uuid, boolean, text, text, text, boolean) to service_role;
grant execute on function public.email_mark_unconfigured() to service_role;
