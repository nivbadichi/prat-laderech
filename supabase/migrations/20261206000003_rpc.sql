-- =====================================================================
-- פרט לדרך – פעולות שרת (RPC)
-- כל פעולה רגישה עוברת כאן. כל פעולה בודקת הרשאות בעצמה, ופעולות
-- שתופסות את הרכב נועלות קודם את רשומת הרכב היחיד (SELECT … FOR UPDATE),
-- ולכן שתי פעולות מקבילות לעולם אינן בודקות זמינות באותו רגע.
-- =====================================================================

-- ---------------------------------------------------------------------
-- עזר: אימות שדות טקסט
-- ---------------------------------------------------------------------
create or replace function private.required_text(p_value text, p_label text, p_max integer)
returns text
language plpgsql immutable set search_path = ''
as $$
declare v text := btrim(coalesce(p_value, ''));
begin
  if char_length(v) < 2 then
    raise exception using message = 'יש למלא ' || p_label, errcode = 'PT400';
  end if;
  if char_length(v) > p_max then
    raise exception using message = p_label || ' ארוך מדי (עד ' || p_max || ' תווים)', errcode = 'PT400';
  end if;
  return v;
end;
$$;

create or replace function private.optional_text(p_value text, p_label text, p_max integer)
returns text
language plpgsql immutable set search_path = ''
as $$
declare v text := nullif(btrim(coalesce(p_value, '')), '');
begin
  if v is not null and char_length(v) > p_max then
    raise exception using message = p_label || ' ארוך מדי (עד ' || p_max || ' תווים)', errcode = 'PT400';
  end if;
  return v;
end;
$$;

create or replace function private.slot_text(p_date date, p_start time, p_end time)
returns text language sql immutable set search_path = ''
as $$ select private.fmt_date(p_date) || ', ' || private.fmt_time(p_start) || '–' || private.fmt_time(p_end); $$;

create or replace function private.status_he(p public.reservation_status)
returns text language sql immutable set search_path = ''
as $$
  select case p when 'pending' then 'ממתין לאישור' when 'approved' then 'אושר'
                when 'rejected' then 'נדחה' else 'בוטל' end;
$$;

create or replace function private.get_reservation_for_update(p_id uuid)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare r public.reservations;
begin
  select * into r from public.reservations where id = p_id for update;
  if not found then
    raise exception using message = 'ההזמנה לא נמצאה', errcode = 'PT404';
  end if;
  return r;
end;
$$;

-- =====================================================================
-- משתמש רגיל
-- =====================================================================

-- הגשת בקשת שריון. השם והטלפון נלקחים מהפרופיל ולא מהדפדפן.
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
  if not p.sms_consent then
    raise exception using message = 'יש לאשר בפרופיל קבלת הודעות SMS תפעוליות לפני שליחת בקשה', errcode = 'PT400';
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
  perform private.enqueue_sms(r, 'request_received', 'request_received:' || r.id);
  return r;
end;
$$;

-- ביטול בקשה שעדיין ממתינה (ללא SMS)
create or replace function public.cancel_my_request(p_id uuid)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_active();
  r public.reservations;
begin
  select * into r from public.reservations where id = p_id and user_id = v_uid for update;
  if not found then
    raise exception using message = 'הבקשה לא נמצאה', errcode = 'PT404';
  end if;
  if r.status <> 'pending' then
    raise exception using
      message = 'ניתן לבטל רק בקשה שממתינה לאישור. לביטול הזמנה שאושרה יש לפנות למנהל המערכת',
      errcode = 'PT409';
  end if;

  update public.reservations
     set status = 'cancelled', cancelled_at = now(), cancelled_by = v_uid,
         cancellation_reason = 'בוטל על ידי המבקש'
   where id = p_id
  returning * into r;

  perform private.audit('reservation_cancelled_by_user', 'reservation', r.id::text, '{}'::jsonb);
  perform private.notify_admins('בקשה בוטלה',
    r.requester_name || ' ביטל/ה את הבקשה ל-' || private.slot_text(r.date, r.pickup_time, r.return_time) || '.',
    'reservation_cancelled', r.id, '/admin/requests');
  return r;
end;
$$;

-- עדכון פרטים אישיים מותרים בלבד
create or replace function public.update_my_profile(p_full_name text, p_phone text, p_sms_consent boolean)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_active();
  v_phone text := public.normalize_il_phone(p_phone);
  p public.profiles;
  v_old public.profiles;
begin
  if v_phone is null then
    raise exception using message = 'מספר הטלפון אינו מספר נייד ישראלי תקין', errcode = 'PT400';
  end if;
  select * into v_old from public.profiles where id = v_uid;
  update public.profiles
     set full_name = private.required_text(p_full_name, 'שם מלא', 80),
         phone = v_phone,
         sms_consent = coalesce(p_sms_consent, false),
         sms_consent_at = case when coalesce(p_sms_consent, false) and not v_old.sms_consent then now()
                               when not coalesce(p_sms_consent, false) then null
                               else v_old.sms_consent_at end
   where id = v_uid
  returning * into p;
  perform private.audit('profile_updated', 'profile', v_uid::text,
    jsonb_build_object('phone_changed', v_old.phone is distinct from p.phone,
                       'name_changed', v_old.full_name is distinct from p.full_name,
                       'sms_consent', p.sms_consent));
  return p;
end;
$$;

-- אחרי החלפת סיסמה מוצלחת ב-Supabase Auth
create or replace function public.mark_password_changed()
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception using message = 'יש להתחבר למערכת', errcode = 'PT401';
  end if;
  update public.profiles set must_change_password = false where id = v_uid;
  perform private.audit('password_changed', 'profile', v_uid::text, '{}'::jsonb);
end;
$$;

create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := private.require_active();
  v_count integer;
begin
  update public.notifications
     set read = true
   where user_id = v_uid and not read and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := private.require_active();
begin
  if p_endpoint !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception using message = 'פרטי המנוי להתראות אינם תקינים', errcode = 'PT400';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300))
  on conflict (endpoint) do update
     set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent;
end;
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- =====================================================================
-- מנהל: בקשות והזמנות
-- =====================================================================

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
      || ' אושרה. הוראות ההחזרה נשלחו אליך ב-SMS ומופיעות גם בעמוד ההנחיות.',
    'reservation_approved', r.id, '/reservations');
  perform private.enqueue_sms(r, 'approved', 'approved:' || r.id || ':' || r.revision);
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
  perform private.enqueue_sms(r, 'rejected', 'rejected:' || r.id);
  return r;
end;
$$;

-- ביטול הזמנה שאושרה (בקשה ממתינה נדחית, לא מבוטלת)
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
  perform private.enqueue_sms(r, 'cancelled', 'cancelled:' || r.id);
  return r;
end;
$$;

-- עריכת הזמנה. שינוי מועד של הזמנה מאושרת נבדק מחדש תחת הנעילה.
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
      perform private.enqueue_sms(r, 'updated',
        'updated:' || r.id || ':' || r.revision || ':' || md5(r.vehicle_signed_to_name));
    end if;
  end if;
  return r;
end;
$$;

-- הערות ניהוליות בלבד, בלי לגעת בשאר הפרטים
create or replace function public.set_reservation_admin_notes(p_id uuid, p_admin_notes text)
returns public.reservations
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  r public.reservations;
begin
  update public.reservations
     set admin_notes = private.optional_text(p_admin_notes, 'הערות ניהוליות', 2000)
   where id = p_id
  returning * into r;
  if not found then
    raise exception using message = 'ההזמנה לא נמצאה', errcode = 'PT404';
  end if;
  perform private.audit('reservation_admin_notes', 'reservation', r.id::text, '{}'::jsonb);
  return r;
end;
$$;

-- שריון ישיר על ידי מנהל, באותן בדיקות בדיוק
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
  perform private.enqueue_sms(r, 'approved', 'approved:' || r.id || ':' || r.revision);
  return r;
end;
$$;

-- =====================================================================
-- מנהל: טיפולים וחסימות
-- =====================================================================

create or replace function public.create_maintenance(
  p_category public.maintenance_category,
  p_reason text,
  p_date date,
  p_start_time time,
  p_end_time time,
  p_notes text default null)
returns public.maintenance
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_vehicle uuid;
  m public.maintenance;
  v_conflict jsonb;
  c_msg constant text :=
    'לא ניתן להוסיף את החסימה – הרכב כבר משוריין במועד הזה. יש לערוך או לבטל קודם את ההזמנה המתנגשת.';
begin
  v_vehicle := private.lock_vehicle();
  perform private.assert_valid_slot(p_date, p_start_time, p_end_time);

  v_conflict := private.find_conflict(v_vehicle, p_date, p_start_time, p_end_time);
  if v_conflict is not null then
    perform private.raise_conflict(c_msg, v_conflict);
  end if;

  begin
    insert into public.maintenance (vehicle_id, category, reason, date, start_time, end_time, notes,
                                    created_by, updated_by)
    values (v_vehicle, coalesce(p_category, 'other'), private.required_text(p_reason, 'סיבת החסימה', 200),
            p_date, p_start_time, p_end_time, private.optional_text(p_notes, 'הערות', 1000),
            v_admin, v_admin)
    returning * into m;
  exception when exclusion_violation then
    perform private.raise_conflict(c_msg, private.find_conflict(v_vehicle, p_date, p_start_time, p_end_time));
  end;

  perform private.audit('maintenance_created', 'maintenance', m.id::text,
    jsonb_build_object('category', m.category, 'reason', m.reason, 'date', m.date,
                       'start_time', m.start_time, 'end_time', m.end_time));
  return m;
end;
$$;

create or replace function public.update_maintenance(
  p_id uuid,
  p_category public.maintenance_category,
  p_reason text,
  p_date date,
  p_start_time time,
  p_end_time time,
  p_notes text default null)
returns public.maintenance
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_old public.maintenance;
  m public.maintenance;
  v_conflict jsonb;
  c_msg constant text :=
    'לא ניתן לשמור את החסימה – הרכב כבר משוריין במועד הזה. יש לערוך או לבטל קודם את ההזמנה המתנגשת.';
begin
  perform private.lock_vehicle();
  select * into v_old from public.maintenance where id = p_id for update;
  if not found then
    raise exception using message = 'החסימה לא נמצאה', errcode = 'PT404';
  end if;
  if v_old.status <> 'active' then
    raise exception using message = 'לא ניתן לערוך חסימה שבוטלה', errcode = 'PT409';
  end if;

  if (p_date, p_start_time, p_end_time) is distinct from (v_old.date, v_old.start_time, v_old.end_time) then
    perform private.assert_valid_slot(p_date, p_start_time, p_end_time);
    v_conflict := private.find_conflict(v_old.vehicle_id, p_date, p_start_time, p_end_time, v_old.occupancy_id);
    if v_conflict is not null then
      perform private.raise_conflict(c_msg, v_conflict);
    end if;
  end if;

  begin
    update public.maintenance
       set category = coalesce(p_category, category),
           reason = private.required_text(p_reason, 'סיבת החסימה', 200),
           date = p_date, start_time = p_start_time, end_time = p_end_time,
           notes = private.optional_text(p_notes, 'הערות', 1000),
           updated_by = v_admin
     where id = p_id
    returning * into m;
  exception when exclusion_violation then
    perform private.raise_conflict(c_msg,
      private.find_conflict(v_old.vehicle_id, p_date, p_start_time, p_end_time, v_old.occupancy_id));
  end;

  perform private.audit('maintenance_updated', 'maintenance', m.id::text,
    jsonb_build_object('from', private.slot_text(v_old.date, v_old.start_time, v_old.end_time),
                       'to', private.slot_text(m.date, m.start_time, m.end_time),
                       'reason', m.reason));
  return m;
end;
$$;

create or replace function public.cancel_maintenance(p_id uuid)
returns public.maintenance
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  m public.maintenance;
begin
  update public.maintenance
     set status = 'cancelled', cancelled_at = now(), cancelled_by = v_admin, updated_by = v_admin
   where id = p_id and status = 'active'
  returning * into m;
  if not found then
    raise exception using message = 'החסימה לא נמצאה או שכבר בוטלה', errcode = 'PT404';
  end if;
  perform private.audit('maintenance_cancelled', 'maintenance', m.id::text,
    jsonb_build_object('reason', m.reason, 'date', m.date));
  return m;
end;
$$;

-- =====================================================================
-- מנהל: משתמשים
-- =====================================================================

create or replace function public.approve_user(p_id uuid)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  p public.profiles;
begin
  update public.profiles
     set approval_status = 'approved', active = true, decided_at = now(), decided_by = v_admin,
         approval_note = null
   where id = p_id and approval_status <> 'approved'
  returning * into p;
  if not found then
    raise exception using message = 'המשתמש לא נמצא או שכבר אושר', errcode = 'PT409';
  end if;
  perform private.audit('user_approved', 'profile', p.id::text, jsonb_build_object('username', p.username));
  perform private.notify(p.id, 'החשבון אושר',
    'ברוך/ה הבא/ה לפרט לדרך! מעכשיו אפשר לבדוק זמינות ולהגיש בקשות לשריון הרכב.', 'user_approved', null, '/');
  return p;
end;
$$;

create or replace function public.reject_user(p_id uuid, p_reason text default null)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  p public.profiles;
begin
  if p_id = v_admin then
    raise exception using message = 'לא ניתן לדחות את החשבון שלך', errcode = 'PT400';
  end if;
  update public.profiles
     set approval_status = 'rejected', active = false, decided_at = now(), decided_by = v_admin,
         approval_note = private.optional_text(p_reason, 'הסיבה', 300)
   where id = p_id and approval_status = 'pending'
  returning * into p;
  if not found then
    raise exception using message = 'ניתן לדחות רק הרשמה שממתינה לאישור', errcode = 'PT409';
  end if;
  perform private.audit('user_rejected', 'profile', p.id::text,
    jsonb_build_object('username', p.username, 'reason', p.approval_note));
  return p;
end;
$$;

create or replace function public.set_user_active(p_id uuid, p_active boolean)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  p public.profiles;
begin
  if p_id = v_admin then
    raise exception using message = 'לא ניתן להשבית את החשבון שלך', errcode = 'PT400';
  end if;
  update public.profiles set active = p_active
   where id = p_id and approval_status = 'approved' and active is distinct from p_active
  returning * into p;
  if not found then
    raise exception using message = 'לא ניתן לשנות את סטטוס המשתמש', errcode = 'PT409';
  end if;
  perform private.audit(case when p_active then 'user_reactivated' else 'user_deactivated' end,
    'profile', p.id::text, jsonb_build_object('username', p.username));
  return p;
end;
$$;

create or replace function public.set_user_role(p_id uuid, p_role public.app_role)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_old public.profiles;
  p public.profiles;
begin
  if p_id = v_admin then
    raise exception using message = 'לא ניתן לשנות את התפקיד של עצמך', errcode = 'PT400';
  end if;
  select * into v_old from public.profiles where id = p_id for update;
  if not found then
    raise exception using message = 'המשתמש לא נמצא', errcode = 'PT404';
  end if;
  if v_old.approval_status <> 'approved' then
    raise exception using message = 'יש לאשר את המשתמש לפני שינוי תפקיד', errcode = 'PT409';
  end if;
  if v_old.role = p_role then
    return v_old;
  end if;
  update public.profiles set role = p_role where id = p_id returning * into p;
  perform private.audit('role_changed', 'profile', p.id::text,
    jsonb_build_object('username', p.username, 'from', v_old.role, 'to', p.role));
  perform private.notify(p.id, 'ההרשאות שלך עודכנו',
    case when p.role = 'ADMIN' then 'קיבלת הרשאות מנהל מערכת.' else 'הרשאות הניהול הוסרו מהחשבון שלך.' end,
    'role_changed', null, '/');
  return p;
end;
$$;

create or replace function public.admin_update_user(
  p_id uuid, p_full_name text, p_phone text, p_sms_consent boolean)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_phone text;
  v_old public.profiles;
  p public.profiles;
begin
  select * into v_old from public.profiles where id = p_id for update;
  if not found then
    raise exception using message = 'המשתמש לא נמצא', errcode = 'PT404';
  end if;
  if nullif(btrim(coalesce(p_phone, '')), '') is null then
    v_phone := null;
  else
    v_phone := public.normalize_il_phone(p_phone);
    if v_phone is null then
      raise exception using message = 'מספר הטלפון אינו מספר נייד ישראלי תקין', errcode = 'PT400';
    end if;
  end if;
  update public.profiles
     set full_name = private.required_text(p_full_name, 'שם מלא', 80),
         phone = v_phone,
         sms_consent = coalesce(p_sms_consent, false),
         sms_consent_at = case when coalesce(p_sms_consent, false) and not v_old.sms_consent then now()
                               when not coalesce(p_sms_consent, false) then null
                               else v_old.sms_consent_at end
   where id = p_id
  returning * into p;
  perform private.audit('user_updated', 'profile', p.id::text,
    jsonb_build_object('username', p.username,
                       'name_changed', v_old.full_name is distinct from p.full_name,
                       'phone_changed', v_old.phone is distinct from p.phone,
                       'sms_consent', p.sms_consent));
  return p;
end;
$$;

-- =====================================================================
-- מנהל: הגדרות הרכב
-- =====================================================================

create or replace function public.update_vehicle_settings(
  p_return_location text,
  p_fuel_type text,
  p_required_fuel_level text,
  p_cleaning_instructions text,
  p_additional_return_instructions text)
returns public.vehicle_settings
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_old public.vehicle_settings;
  s public.vehicle_settings;
begin
  select * into v_old from public.vehicle_settings where id = 1 for update;
  update public.vehicle_settings
     set return_location = private.required_text(p_return_location, 'מקום ההחזרה', 120),
         fuel_type = private.required_text(p_fuel_type, 'סוג הדלק', 40),
         required_fuel_level = private.required_text(p_required_fuel_level, 'מצב הדלק הנדרש', 60),
         cleaning_instructions = private.required_text(p_cleaning_instructions, 'הנחיות הניקיון', 200),
         additional_return_instructions = coalesce(
           private.optional_text(p_additional_return_instructions, 'הנחיות נוספות', 1000), ''),
         updated_by = v_admin
   where id = 1
  returning * into s;
  perform private.audit('vehicle_settings_updated', 'vehicle_settings', '1',
    jsonb_build_object('before', to_jsonb(v_old) - 'updated_at' - 'updated_by',
                       'after', to_jsonb(s) - 'updated_at' - 'updated_by'));
  return s;
end;
$$;

-- =====================================================================
-- מנהל: הודעות SMS
-- =====================================================================

-- שליחה חוזרת של הודעה שנכשלה. רק הודעה בסטטוס "נכשל", ולכן לחיצה
-- כפולה לא יוצרת שתי שליחות: השנייה תמצא אותה כבר בסטטוס "ממתין".
create or replace function public.retry_sms(p_id uuid)
returns public.sms_outbox
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  o public.sms_outbox;
begin
  update public.sms_outbox
     set status = 'pending', next_attempt_at = now(), max_attempts = attempt_count + 3,
         locked_at = null, last_error = null
   where id = p_id and status = 'failed'
  returning * into o;
  if not found then
    raise exception using message = 'ניתן לשלוח שוב רק הודעה שנכשלה', errcode = 'PT409';
  end if;
  perform private.audit('sms_retry', 'sms', o.id::text,
    jsonb_build_object('reservation_id', o.reservation_id, 'message_type', o.message_type));
  perform private.kick_dispatcher();
  return o;
end;
$$;

-- =====================================================================
-- שרת בלבד (service_role): שולח ההודעות
-- =====================================================================

create or replace function public.sms_claim_batch(p_limit integer default 10)
returns setof public.sms_outbox
language plpgsql security definer set search_path = ''
as $$
declare
  o public.sms_outbox;
begin
  -- הודעה שנתקעה ב"בשליחה" (השולח נקטע): לא שולחים שוב אוטומטית, כי ייתכן
  -- שהספק כבר מסר אותה. מסמנים "נכשל" והמנהל מחליט.
  for o in
    update public.sms_outbox
       set status = 'failed', locked_at = null,
           last_error = 'תוצאת השליחה אינה ידועה (השליחה נקטעה). יש לבדוק מול ספק ה-SMS לפני שליחה חוזרת'
     where status = 'processing' and locked_at < now() - interval '5 minutes'
    returning *
  loop
    update public.sms_attempts set finished_at = now(), success = false, error = o.last_error
     where outbox_id = o.id and attempt_no = o.attempt_count and finished_at is null;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
    values (null, 'sms_failed', 'sms', o.id::text, jsonb_build_object('reason', 'stale_processing'));
  end loop;

  for o in
    with due as (
      select id from public.sms_outbox
       where status = 'pending' and next_attempt_at <= now()
       order by created_at
       for update skip locked
       limit greatest(1, least(p_limit, 50)))
    update public.sms_outbox s
       set status = 'processing', locked_at = now(), attempt_count = s.attempt_count + 1
      from due
     where s.id = due.id
    returning s.*
  loop
    insert into public.sms_attempts (outbox_id, attempt_no) values (o.id, o.attempt_count);
    return next o;
  end loop;
  return;
end;
$$;

create or replace function public.sms_complete(
  p_id uuid, p_success boolean, p_provider text, p_provider_message_id text, p_error text,
  p_retryable boolean default true)
returns public.sms_outbox
language plpgsql security definer set search_path = ''
as $$
declare
  o public.sms_outbox;
begin
  select * into o from public.sms_outbox where id = p_id for update;
  if not found or o.status <> 'processing' then
    return o;
  end if;

  update public.sms_attempts
     set finished_at = now(), success = p_success, provider = p_provider,
         provider_message_id = p_provider_message_id, error = left(p_error, 1000)
   where outbox_id = o.id and attempt_no = o.attempt_count;

  if p_success then
    update public.sms_outbox
       set status = 'sent', sent_at = now(), locked_at = null, last_error = null,
           provider = p_provider, provider_message_id = p_provider_message_id
     where id = p_id returning * into o;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
    values (null, 'sms_sent', 'sms', o.id::text,
            jsonb_build_object('reservation_id', o.reservation_id, 'message_type', o.message_type,
                               'provider', p_provider, 'provider_message_id', p_provider_message_id));
  elsif o.attempt_count >= o.max_attempts or not coalesce(p_retryable, true) then
    update public.sms_outbox
       set status = 'failed', locked_at = null, last_error = left(p_error, 1000), provider = p_provider
     where id = p_id returning * into o;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
    values (null, 'sms_failed', 'sms', o.id::text,
            jsonb_build_object('reservation_id', o.reservation_id, 'message_type', o.message_type,
                               'error', left(p_error, 300), 'attempts', o.attempt_count));
    perform private.notify_admins('שליחת SMS נכשלה',
      'הודעה ל-' || o.recipient_phone || ' לא נשלחה אחרי ' || o.attempt_count
        || ' ניסיונות. אפשר לשלוח שוב מעמוד הודעות ה-SMS.',
      'sms_failed', o.reservation_id, '/admin/sms');
  else
    update public.sms_outbox
       set status = 'pending', locked_at = null, last_error = left(p_error, 1000), provider = p_provider,
           next_attempt_at = now() + (power(2, o.attempt_count) * interval '1 minute')
     where id = p_id returning * into o;
    insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
    values (null, 'sms_attempt_failed', 'sms', o.id::text,
            jsonb_build_object('error', left(p_error, 300), 'attempt', o.attempt_count));
  end if;
  return o;
end;
$$;

-- אין ספק SMS מוגדר: לא משאירים הודעות לחכות שבועות (הן היו יוצאות
-- כולן בבת אחת כשהספק יוגדר). מסמנים "נכשל" עם סיבה ברורה.
create or replace function public.sms_mark_unconfigured()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  with f as (
    update public.sms_outbox
       set status = 'failed',
           last_error = 'ספק SMS לא הוגדר. לאחר ההגדרה אפשר לשלוח שוב מעמוד הודעות ה-SMS'
     where status = 'pending'
    returning id)
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  select null, 'sms_failed', 'sms', id::text, '{"reason":"provider_not_configured"}'::jsonb from f;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Web Push: לוקח התראות שטרם נשלחו ומחזיר אותן יחד עם המנויים
create or replace function public.push_claim_batch(p_limit integer default 20)
returns table (notification_id uuid, user_id uuid, title text, message text, link text,
               subscription_id uuid, endpoint text, p256dh text, auth text)
language plpgsql security definer set search_path = ''
as $$
declare n public.notifications;
begin
  -- התראה ישנה לא נשלחת כ-Push באיחור
  update public.notifications set push_status = 'skipped'
   where push_status = 'pending' and created_at < now() - interval '1 hour';

  for n in
    select * from public.notifications
     where push_status = 'pending'
     order by created_at
     for update skip locked
     limit greatest(1, least(p_limit, 100))
  loop
    if not exists (select 1 from public.push_subscriptions s where s.user_id = n.user_id) then
      update public.notifications set push_status = 'skipped' where id = n.id;
      continue;
    end if;
    update public.notifications set push_status = 'sent' where id = n.id;
    return query
      select n.id, n.user_id, n.title, n.message, n.link, s.id, s.endpoint, s.p256dh, s.auth
        from public.push_subscriptions s where s.user_id = n.user_id;
  end loop;
end;
$$;

create or replace function public.push_skip_pending()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  update public.notifications set push_status = 'skipped' where push_status = 'pending';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.push_subscription_result(p_subscription_id uuid, p_gone boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_gone then
    delete from public.push_subscriptions where id = p_subscription_id;
  else
    update public.push_subscriptions set last_used_at = now() where id = p_subscription_id;
  end if;
end;
$$;

-- =====================================================================
-- שרת בלבד: התחברות עם שם משתמש והקמת מנהל ראשוני
-- =====================================================================

-- מחזיר true אם מותר לנסות להתחבר (הגבלת ניסיונות לפי מזהה ולפי כתובת)
create or replace function public.auth_login_guard(p_identifier text, p_ip text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select count(*) from private.login_attempts
           where identifier = lower(btrim(p_identifier)) and not success
             and created_at > now() - interval '15 minutes') < 5
     and (select count(*) from private.login_attempts
           where ip = p_ip and not success
             and created_at > now() - interval '15 minutes') < 30;
$$;

create or replace function public.auth_login_record(p_identifier text, p_ip text, p_success boolean)
returns void
language sql security definer set search_path = ''
as $$
  insert into private.login_attempts (identifier, ip, success)
  values (lower(btrim(p_identifier)), left(p_ip, 64), p_success);
  delete from private.login_attempts where created_at < now() - interval '2 days';
$$;

create or replace function public.auth_resolve_email(p_username text)
returns text
language sql stable security definer set search_path = ''
as $$
  select email from public.profiles where lower(username) = lower(btrim(p_username)) limit 1;
$$;

-- הופך משתמש שנוצר בסקריפט ההקמה למנהל. נכשל אם כבר יש מנהל פעיל.
create or replace function public.bootstrap_admin(p_user_id uuid)
returns public.profiles
language plpgsql security definer set search_path = ''
as $$
declare p public.profiles;
begin
  if exists (select 1 from public.profiles where role = 'ADMIN' and active and id <> p_user_id) then
    raise exception using message = 'כבר קיים מנהל מערכת פעיל. מנהלים נוספים נוצרים מתוך מסך ניהול המשתמשים',
      errcode = 'PT409';
  end if;
  update public.profiles
     set role = 'ADMIN', active = true, approval_status = 'approved', decided_at = now(),
         must_change_password = true
   where id = p_user_id
  returning * into p;
  if not found then
    raise exception using message = 'המשתמש לא נמצא', errcode = 'PT404';
  end if;
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (null, 'admin_bootstrapped', 'profile', p.id::text,
          jsonb_build_object('username', p.username, 'via', 'seed_script'));
  return p;
end;
$$;
