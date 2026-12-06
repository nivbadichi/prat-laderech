-- =====================================================================
-- פרט לדרך – פונקציות עזר וטריגרים
-- =====================================================================

-- ---------------------------------------------------------------------
-- זהות והרשאות. SECURITY DEFINER כדי שמדיניות RLS על profiles
-- לא תקרא לעצמה ברקורסיה.
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.role = 'ADMIN' and p.active
  );
$$;

create or replace function public.is_active_user()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.active
  );
$$;

create or replace function private.require_admin()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception using message = 'פעולה זו מותרת למנהל המערכת בלבד', errcode = 'PT403';
  end if;
  return auth.uid();
end;
$$;

create or replace function private.require_active()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception using message = 'יש להתחבר למערכת', errcode = 'PT401';
  end if;
  if not public.is_active_user() then
    raise exception using message = 'החשבון אינו פעיל. יש להמתין לאישור מנהל המערכת', errcode = 'PT403';
  end if;
  return auth.uid();
end;
$$;

-- ---------------------------------------------------------------------
-- שעון ישראל
-- ---------------------------------------------------------------------
create or replace function private.local_now()
returns timestamp
language sql stable set search_path = ''
as $$ select (now() at time zone 'Asia/Jerusalem'); $$;

create or replace function private.fmt_date(d date)
returns text language sql immutable set search_path = ''
as $$ select to_char(d, 'DD/MM/YYYY'); $$;

create or replace function private.fmt_time(t time)
returns text language sql immutable set search_path = ''
as $$ select to_char(t, 'HH24:MI'); $$;

-- ---------------------------------------------------------------------
-- טלפון ישראלי: מחזיר +9725XXXXXXXX או NULL אם המספר אינו נייד תקין
-- ---------------------------------------------------------------------
create or replace function public.normalize_il_phone(p text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare d text;
begin
  if p is null then return null; end if;
  d := regexp_replace(p, '[^0-9+]', '', 'g');
  if d like '+972%' then d := substr(d, 5);
  elsif d like '00972%' then d := substr(d, 6);
  elsif d like '972%' and length(d) >= 12 then d := substr(d, 4);
  end if;
  d := regexp_replace(d, '^0', '');
  if d ~ '^5[0-9]{8}$' then return '+972' || d; end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- יומן פעילות והתראות
-- ---------------------------------------------------------------------
create or replace function private.audit(
  p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

create or replace function private.notify(
  p_user uuid, p_title text, p_message text, p_type text,
  p_reservation uuid default null, p_link text default null)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (user_id, title, message, type, reservation_id, link)
  select p_user, p_title, p_message, p_type, p_reservation, p_link
   where p_user is not null;
$$;

create or replace function private.notify_admins(
  p_title text, p_message text, p_type text,
  p_reservation uuid default null, p_link text default null)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.notifications (user_id, title, message, type, reservation_id, link)
  select p.id, p_title, p_message, p_type, p_reservation, p_link
    from public.profiles p
   where p.role = 'ADMIN' and p.active;
$$;

-- ---------------------------------------------------------------------
-- הנחיות החזרת הרכב – מקור אחד לעמוד ההנחיות ולהודעות ה-SMS
-- ---------------------------------------------------------------------
create or replace function public.return_guideline_lines()
returns text[]
language plpgsql stable security definer set search_path = ''
as $$
declare
  s public.vehicle_settings;
  lines text[];
  extra text;
begin
  select * into s from public.vehicle_settings where id = 1;
  lines := array[
    'להחזיר את הרכב למקום ההחזרה: ' || btrim(s.return_location),
    'להחזיר את הרכב עם ' || btrim(s.required_fuel_level) || ' (' || btrim(s.fuel_type) || ')',
    btrim(s.cleaning_instructions)
  ];
  foreach extra in array string_to_array(coalesce(s.additional_return_instructions, ''), E'\n') loop
    extra := btrim(extra);
    if extra <> '' then lines := lines || extra; end if;
  end loop;
  -- הסרת נקודה בסוף כדי שהעיצוב יהיה אחיד בכל מקום
  return array(select regexp_replace(l, '[.\s]+$', '') from unnest(lines) as l);
end;
$$;

-- ---------------------------------------------------------------------
-- תבניות SMS
-- ---------------------------------------------------------------------
create or replace function private.sms_segments(p text)
returns integer
language plpgsql immutable set search_path = ''
as $$
declare
  units integer;
  gsm boolean;
begin
  gsm := p ~ '^[A-Za-z0-9 \n\r@!"#%&''()*+,./:;<=>?_-]*$';
  -- תווים מחוץ ל-BMP (כמו אימוג'י) נספרים כשתי יחידות UCS-2
  units := char_length(p) + coalesce(
    (select count(*) from regexp_matches(p, '[\U00010000-\U0010FFFF]', 'g')), 0);
  if gsm then
    return case when units <= 160 then 1 else ceil(units / 153.0)::int end;
  end if;
  return case when units <= 70 then 1 else ceil(units / 67.0)::int end;
end;
$$;

create or replace function private.build_sms(
  p_type public.sms_message_type, r public.reservations, p_name text)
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
        'שלום %s, בקשתך לשריון רכב מחלקת פרט התקבלה וממתינה לאישור. מועד מבוקש: %s, %s. ' ||
        'שים לב: אין לראות בהודעה זו אישור לשימוש ברכב. נשלח לך SMS נוסף לאחר החלטת המנהל.',
        p_name, private.fmt_date(r.date),
        private.fmt_time(r.pickup_time) || '-' || private.fmt_time(r.return_time));
    when 'approved' then
      return format(
        E'שלום %s, הזמנתך לרכב מחלקת פרט אושרה! 🚗\nפרטי ההזמנה:\nתאריך: %s\nשעות: %s\n' ||
        E'השימוש ברכב חתום על שם: %s\nחשוב בהחזרת הרכב:%s\nנסיעה טובה ובטוחה!',
        p_name, private.fmt_date(r.date), slot, r.vehicle_signed_to_name, guide);
    when 'updated' then
      return format(
        E'שלום %s, פרטי הזמנתך לרכב מחלקת פרט עודכנו. 🚗\nהפרטים המעודכנים:\nתאריך: %s\nשעות: %s\n' ||
        E'השימוש ברכב חתום על שם: %s\nחשוב בהחזרת הרכב:%s\nנסיעה טובה ובטוחה!',
        p_name, private.fmt_date(r.date), slot, r.vehicle_signed_to_name, guide);
    when 'rejected' then
      return format(
        'שלום %s, בקשתך לשריון רכב מחלקת פרט לתאריך %s נדחתה. סיבה: %s. ' ||
        'לפרטים נוספים ניתן לפנות למנהל המערכת.',
        p_name, private.fmt_date(r.date), regexp_replace(btrim(r.rejection_reason), '[.\s]+$', ''));
    when 'cancelled' then
      return format(
        'שלום %s, הזמנתך לרכב מחלקת פרט לתאריך %s, %s בוטלה ואין להשתמש ברכב במועד זה.%s ' ||
        'לפרטים נוספים ניתן לפנות למנהל המערכת.',
        p_name, private.fmt_date(r.date), slot,
        case when nullif(btrim(r.cancellation_reason), '') is not null
             then ' סיבה: ' || regexp_replace(btrim(r.cancellation_reason), '[.\s]+$', '') || '.'
             else '' end);
  end case;
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- הפעלת שולח ההודעות מיד אחרי ההתחייבות (pg_net). אם pg_net או
-- ההגדרות חסרים – לא קורה דבר, ותזמון ה-cron יאסוף את ההודעה.
-- הבקשה ב-pg_net נשמרת בתור רק אם הטרנזקציה הושלמה.
-- ---------------------------------------------------------------------
create or replace function private.kick_dispatcher()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from private.app_config where key = 'dispatch_url';
  select value into v_secret from private.app_config where key = 'dispatch_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  begin
    execute 'select net.http_post(url := $1, headers := $2, body := $3)'
      using v_url,
            jsonb_build_object('Content-Type', 'application/json', 'x-dispatch-secret', v_secret),
            '{"source":"db"}'::jsonb;
  exception when others then
    null;
  end;
end;
$$;

-- ---------------------------------------------------------------------
-- הכנסת SMS לתור, באותה טרנזקציה של שינוי הסטטוס.
-- מפתח ה-idempotency מונע הודעה כפולה גם בלחיצה כפולה.
-- אם אין טלפון או אין הסכמה – ההודעה מדולגת ונרשמת ביומן.
-- ---------------------------------------------------------------------
create or replace function private.enqueue_sms(
  r public.reservations, p_type public.sms_message_type, p_key text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_phone text := r.phone;
  v_name text := r.requester_name;
  v_consent boolean := true;
  v_content text;
  v_id uuid;
begin
  if r.user_id is not null then
    select coalesce(p.phone, r.phone), p.sms_consent, p.full_name
      into v_phone, v_consent, v_name
      from public.profiles p where p.id = r.user_id;
  end if;

  if v_phone is null or not coalesce(v_consent, false) then
    perform private.audit('sms_skipped', 'reservation', r.id::text,
      jsonb_build_object('message_type', p_type,
                         'reason', case when v_phone is null then 'no_phone' else 'no_consent' end));
    return null;
  end if;

  v_content := private.build_sms(p_type, r, coalesce(v_name, r.requester_name));

  insert into public.sms_outbox (reservation_id, recipient_user_id, recipient_phone, message_type,
                                 message_content, segments, idempotency_key)
  values (r.id, r.user_id, v_phone, p_type, v_content, private.sms_segments(v_content), p_key)
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  if v_id is not null then
    perform private.audit('sms_queued', 'sms', v_id::text,
      jsonb_build_object('reservation_id', r.id, 'message_type', p_type));
    perform private.kick_dispatcher();
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- תקינות מועד ובדיקת התנגשות
-- ---------------------------------------------------------------------
create or replace function private.assert_valid_slot(p_date date, p_start time, p_end time)
returns void
language plpgsql stable set search_path = ''
as $$
declare
  v_now timestamp := private.local_now();
begin
  if p_date is null or p_start is null or p_end is null then
    raise exception using message = 'יש למלא תאריך, שעת איסוף ושעת החזרה', errcode = 'PT400';
  end if;
  if p_end <= p_start then
    raise exception using message = 'שעת ההחזרה חייבת להיות מאוחרת משעת האיסוף', errcode = 'PT400';
  end if;
  if p_date < v_now::date then
    raise exception using message = 'לא ניתן לבחור תאריך שכבר עבר', errcode = 'PT400';
  end if;
  if p_date = v_now::date and p_start <= v_now::time then
    raise exception using message = 'שעת האיסוף כבר עברה. יש לבחור שעה מאוחרת יותר', errcode = 'PT400';
  end if;
  if p_date > v_now::date + 366 then
    raise exception using message = 'ניתן לשריין עד שנה מראש', errcode = 'PT400';
  end if;
end;
$$;

-- מחזיר את פרטי החסימה המתנגשת (לשימוש מנהל בלבד), או NULL
create or replace function private.find_conflict(
  p_vehicle uuid, p_date date, p_start time, p_end time, p_ignore_block uuid default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
           'kind', b.kind,
           'date', b.day,
           'start_time', private.fmt_time(b.start_time),
           'end_time', private.fmt_time(b.end_time),
           'reservation_id', r.id,
           'requester_name', r.requester_name,
           'vehicle_signed_to_name', r.vehicle_signed_to_name,
           'maintenance_id', m.id,
           'maintenance_reason', m.reason)
    from public.availability_blocks b
    left join public.reservations r on r.occupancy_id = b.id
    left join public.maintenance m on m.occupancy_id = b.id
   where b.vehicle_id = p_vehicle
     and b.period && tsrange(p_date + p_start, p_date + p_end, '[)')
     and (p_ignore_block is null or b.id <> p_ignore_block)
   order by b.period
   limit 1;
$$;

create or replace function private.raise_conflict(p_message text, p_conflict jsonb)
returns void
language plpgsql set search_path = ''
as $$
begin
  raise exception using message = p_message, errcode = 'PT409',
    detail = coalesce(p_conflict::text, '{}'), hint = 'VEHICLE_CONFLICT';
end;
$$;

-- נעילת רשומת הרכב היחיד: כל פעולה שתופסת את הרכב עוברת כאן בתור
create or replace function private.lock_vehicle()
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  select id into v_id from public.vehicles limit 1 for update;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- טריגרים: סנכרון טבלת הזמינות
-- ---------------------------------------------------------------------
create or replace function private.sync_reservation_block()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'approved' then
    if new.occupancy_id is null then
      insert into public.availability_blocks (vehicle_id, kind, day, start_time, end_time)
      values (new.vehicle_id, 'reservation', new.date, new.pickup_time, new.return_time)
      returning id into new.occupancy_id;
    elsif tg_op = 'UPDATE'
      and (new.date, new.pickup_time, new.return_time)
          is distinct from (old.date, old.pickup_time, old.return_time) then
      update public.availability_blocks
         set day = new.date, start_time = new.pickup_time, end_time = new.return_time
       where id = new.occupancy_id;
    end if;
  elsif new.occupancy_id is not null then
    delete from public.availability_blocks where id = new.occupancy_id;
    new.occupancy_id := null;
  end if;
  return new;
end;
$$;

create trigger reservations_sync_block
  before insert or update on public.reservations
  for each row execute function private.sync_reservation_block();

create or replace function private.sync_maintenance_block()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'active' then
    if new.occupancy_id is null then
      insert into public.availability_blocks (vehicle_id, kind, day, start_time, end_time)
      values (new.vehicle_id, 'maintenance', new.date, new.start_time, new.end_time)
      returning id into new.occupancy_id;
    elsif tg_op = 'UPDATE'
      and (new.date, new.start_time, new.end_time)
          is distinct from (old.date, old.start_time, old.end_time) then
      update public.availability_blocks
         set day = new.date, start_time = new.start_time, end_time = new.end_time
       where id = new.occupancy_id;
    end if;
  elsif new.occupancy_id is not null then
    delete from public.availability_blocks where id = new.occupancy_id;
    new.occupancy_id := null;
  end if;
  return new;
end;
$$;

create trigger maintenance_sync_block
  before insert or update on public.maintenance
  for each row execute function private.sync_maintenance_block();

-- מחיקה פיזית (לא אפשרית דרך ה-API) – מנקה גם את החסימה
create or replace function private.delete_block_of_row()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.occupancy_id is not null then
    delete from public.availability_blocks where id = old.occupancy_id;
  end if;
  return old;
end;
$$;

create trigger reservations_delete_block before delete on public.reservations
  for each row execute function private.delete_block_of_row();
create trigger maintenance_delete_block before delete on public.maintenance
  for each row execute function private.delete_block_of_row();

-- ---------------------------------------------------------------------
-- טריגרים: updated_at, מספר גרסה והיסטוריית הזמנה
-- ---------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger maintenance_touch before update on public.maintenance
  for each row execute function private.touch_updated_at();
create trigger vehicle_settings_touch before update on public.vehicle_settings
  for each row execute function private.touch_updated_at();

create or replace function private.reservation_before_update()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  if (new.date, new.pickup_time, new.return_time)
     is distinct from (old.date, old.pickup_time, old.return_time) then
    new.revision := old.revision + 1;
  end if;
  return new;
end;
$$;

-- השם מתחיל ב-a כדי לרוץ לפני סנכרון החסימה (טריגרים רצים לפי סדר שם)
create trigger a_reservations_before_update before update on public.reservations
  for each row execute function private.reservation_before_update();

create or replace function private.reservation_history_log()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_type text;
  k text;
  ignored text[] := array['updated_at', 'occupancy_id', 'revision'];
  o jsonb := '{}'::jsonb;
  n jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.reservation_history (reservation_id, changed_by, change_type, new_values)
    values (new.id, auth.uid(), 'created',
            to_jsonb(new) - ignored - 'client_request_id');
    return new;
  end if;

  v_old := to_jsonb(old);
  v_new := to_jsonb(new);
  for k in select jsonb_object_keys(v_new) loop
    if not (k = any (ignored)) and (v_old -> k) is distinct from (v_new -> k) then
      o := o || jsonb_build_object(k, v_old -> k);
      n := n || jsonb_build_object(k, v_new -> k);
    end if;
  end loop;
  if n = '{}'::jsonb then
    return new;
  end if;
  v_type := case when new.status is distinct from old.status
                 then 'status_' || new.status::text else 'updated' end;
  insert into public.reservation_history (reservation_id, changed_by, change_type, old_values, new_values)
  values (new.id, auth.uid(), v_type, o, n);
  return new;
end;
$$;

create trigger reservations_history
  after insert or update on public.reservations
  for each row execute function private.reservation_history_log();

-- ---------------------------------------------------------------------
-- הגנה על תפקיד וסטטוס: רק מנהל (או תהליך שרת ללא משתמש) משנה אותם
-- ---------------------------------------------------------------------
create or replace function private.guard_profile_privileges()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (new.role, new.active, new.approval_status)
     is distinct from (old.role, old.active, old.approval_status)
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception using message = 'אין הרשאה לשנות תפקיד או סטטוס של משתמש', errcode = 'PT403';
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile_privileges();

-- ---------------------------------------------------------------------
-- יומן פעילות: לא ניתן לערוך או למחוק
-- ---------------------------------------------------------------------
create or replace function private.audit_log_immutable()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception using message = 'יומן הפעילות אינו ניתן לעריכה או למחיקה', errcode = 'PT403';
end;
$$;

create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function private.audit_log_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.audit_log_immutable();

-- ---------------------------------------------------------------------
-- הרשמה: יצירת פרופיל אוטומטית. התפקיד תמיד USER והחשבון לא פעיל,
-- בלי קשר למה שנשלח בנתוני ההרשמה.
-- ---------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_username text := lower(btrim(coalesce(meta ->> 'username', '')));
  v_name text := btrim(coalesce(meta ->> 'full_name', ''));
  v_phone text := public.normalize_il_phone(meta ->> 'phone');
  v_consent boolean := coalesce((meta ->> 'sms_consent')::boolean, false);
begin
  if v_username !~ '^[a-z0-9._-]{3,30}$' then
    raise exception using message = 'שם משתמש לא תקין', errcode = 'PT400';
  end if;
  if char_length(v_name) < 2 then
    raise exception using message = 'יש למלא שם מלא', errcode = 'PT400';
  end if;
  if (meta ->> 'phone') is not null and v_phone is null then
    raise exception using message = 'מספר הטלפון אינו מספר נייד ישראלי תקין', errcode = 'PT400';
  end if;

  insert into public.profiles (id, full_name, username, email, phone, sms_consent, sms_consent_at,
                               role, active, approval_status)
  values (new.id, v_name, v_username, lower(new.email), v_phone, v_consent,
          case when v_consent then now() end, 'USER', false, 'pending');

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (new.id, 'user_registered', 'profile', new.id::text,
          jsonb_build_object('username', v_username, 'sms_consent', v_consent));

  perform private.notify_admins(
    'משתמש חדש ממתין לאישור',
    v_name || ' (' || v_username || ') נרשם/ה למערכת וממתין/ה לאישור.',
    'user_registered', null, '/admin/users');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- שמירת הדוא"ל בפרופיל מסונכרן עם Supabase Auth
create or replace function private.sync_user_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email and new.email is not null then
    update public.profiles set email = lower(new.email) where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function private.sync_user_email();
