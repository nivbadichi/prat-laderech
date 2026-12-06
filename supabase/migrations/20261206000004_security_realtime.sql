-- =====================================================================
-- פרט לדרך – אבטחה: Row Level Security, הרשאות, Realtime ותזמון
-- עיקרון: משתמשי הדפדפן קוראים רק מה שמותר להם, ולא כותבים ישירות
-- לאף טבלה. כל שינוי עובר דרך פעולות השרת (RPC) שבודקות הרשאות.
-- =====================================================================

-- ---------------------------------------------------------------------
-- הפעלת RLS על כל הטבלאות
-- ---------------------------------------------------------------------
alter table public.profiles             enable row level security;
alter table public.vehicles             enable row level security;
alter table public.vehicle_settings     enable row level security;
alter table public.availability_blocks  enable row level security;
alter table public.reservations         enable row level security;
alter table public.reservation_history  enable row level security;
alter table public.maintenance          enable row level security;
alter table public.notifications        enable row level security;
alter table public.push_subscriptions   enable row level security;
alter table public.sms_outbox           enable row level security;
alter table public.sms_attempts         enable row level security;
alter table public.audit_log            enable row level security;

-- ---------------------------------------------------------------------
-- מדיניות קריאה (אין מדיניות כתיבה בכלל – כתיבה רק דרך RPC)
-- ---------------------------------------------------------------------

-- פרופיל: כל אחד רואה את עצמו (גם לפני אישור, כדי לדעת שהוא ממתין); מנהל רואה הכול
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_select_admin on public.profiles
  for select to authenticated using (public.is_admin());

create policy vehicles_select_active on public.vehicles
  for select to authenticated using (public.is_active_user());

create policy vehicle_settings_select_active on public.vehicle_settings
  for select to authenticated using (public.is_active_user());

-- זמינות: ללא פרטים אישיים, לכל משתמש פעיל
create policy availability_select_active on public.availability_blocks
  for select to authenticated using (public.is_active_user());

-- הזמנות: משתמש פעיל רואה רק את שלו; מנהל רואה הכול
create policy reservations_select_own on public.reservations
  for select to authenticated using (user_id = auth.uid() and public.is_active_user());
create policy reservations_select_admin on public.reservations
  for select to authenticated using (public.is_admin());

create policy reservation_history_select_admin on public.reservation_history
  for select to authenticated using (public.is_admin());

create policy maintenance_select_admin on public.maintenance
  for select to authenticated using (public.is_admin());

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = auth.uid() and public.is_active_user());

create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());

create policy sms_outbox_select_admin on public.sms_outbox
  for select to authenticated using (public.is_admin());
create policy sms_attempts_select_admin on public.sms_attempts
  for select to authenticated using (public.is_admin());

create policy audit_log_select_admin on public.audit_log
  for select to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- הרשאות טבלאות: anon לא מקבל דבר; authenticated – קריאה בלבד (מסוננת ב-RLS)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on
  public.profiles, public.vehicles, public.vehicle_settings, public.availability_blocks,
  public.reservations, public.reservation_history, public.maintenance, public.notifications,
  public.push_subscriptions, public.sms_outbox, public.sms_attempts, public.audit_log,
  public.public_availability
to authenticated;

-- יומן הפעילות: גם service_role לא עורך ולא מוחק (בנוסף לטריגר)
revoke update, delete, truncate on public.audit_log from service_role;

-- ---------------------------------------------------------------------
-- הרשאות פונקציות: ברירת המחדל של Postgres נותנת EXECUTE לכולם.
-- מבטלים את כולן ומחזירים רק את מה שצריך.
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

-- מדיניות ה-RLS קוראות לפונקציות האלה בהרשאות המשתמש
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_active_user() to authenticated;

-- משתמש מחובר
grant execute on function public.submit_reservation_request(date, time, time, text, text, text, text, uuid) to authenticated;
grant execute on function public.cancel_my_request(uuid) to authenticated;
grant execute on function public.update_my_profile(text, text, boolean) to authenticated;
grant execute on function public.mark_password_changed() to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated;
grant execute on function public.return_guideline_lines() to authenticated;
grant execute on function public.normalize_il_phone(text) to authenticated;

-- מנהל (כל פונקציה בודקת בעצמה שהקורא מנהל)
grant execute on function public.approve_reservation(uuid) to authenticated;
grant execute on function public.reject_reservation(uuid, text) to authenticated;
grant execute on function public.cancel_reservation(uuid, text) to authenticated;
grant execute on function public.update_reservation(uuid, date, time, time, text, text, text, text, text, text, text, text) to authenticated;
grant execute on function public.set_reservation_admin_notes(uuid, text) to authenticated;
grant execute on function public.create_direct_reservation(uuid, text, text, text, date, time, time, text, text, text, text, text, uuid) to authenticated;
grant execute on function public.create_maintenance(public.maintenance_category, text, date, time, time, text) to authenticated;
grant execute on function public.update_maintenance(uuid, public.maintenance_category, text, date, time, time, text) to authenticated;
grant execute on function public.cancel_maintenance(uuid) to authenticated;
grant execute on function public.approve_user(uuid) to authenticated;
grant execute on function public.reject_user(uuid, text) to authenticated;
grant execute on function public.set_user_active(uuid, boolean) to authenticated;
grant execute on function public.set_user_role(uuid, public.app_role) to authenticated;
grant execute on function public.admin_update_user(uuid, text, text, boolean) to authenticated;
grant execute on function public.update_vehicle_settings(text, text, text, text, text) to authenticated;
grant execute on function public.retry_sms(uuid) to authenticated;

-- שרת בלבד (Edge Functions עם מפתח service_role)
grant execute on function public.sms_claim_batch(integer) to service_role;
grant execute on function public.sms_complete(uuid, boolean, text, text, text, boolean) to service_role;
grant execute on function public.sms_mark_unconfigured() to service_role;
grant execute on function public.push_claim_batch(integer) to service_role;
grant execute on function public.push_skip_pending() to service_role;
grant execute on function public.push_subscription_result(uuid, boolean) to service_role;
grant execute on function public.auth_login_guard(text, text) to service_role;
grant execute on function public.auth_login_record(text, text, boolean) to service_role;
grant execute on function public.auth_resolve_email(text) to service_role;
grant execute on function public.bootstrap_admin(uuid) to service_role;
grant execute on function public.is_admin() to service_role;

-- מדיניות ה-RLS והפונקציות הפנימיות מפעילות פונקציות מ-private
-- (הסכמה אינה חשופה ב-API, ולכן אין גישה ישירה אליה מהדפדפן)
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Realtime: עדכונים חיים. Supabase מסנן כל אירוע לפי מדיניות ה-RLS
-- של המנוי, כך שמשתמש מקבל רק שינויים שמותר לו לראות.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.availability_blocks, public.reservations, public.notifications,
      public.maintenance, public.profiles, public.sms_outbox;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- תזמון: pg_net מפעיל את שולח ההודעות מיד אחרי שינוי, ו-pg_cron
-- מפעיל אותו כל דקה (ניסיונות חוזרים). לא פעיל עד שמגדירים את כתובת
-- הפונקציה ואת הסוד ב-private.app_config (ראו supabase/setup/dispatch.sql).
-- ---------------------------------------------------------------------
do $$
begin
  begin
    create extension if not exists pg_net;
  exception when others then
    raise notice 'pg_net לא זמין: %', sqlerrm;
  end;
  begin
    create extension if not exists pg_cron;
    perform cron.schedule('prat-laderech-dispatch', '* * * * *', 'select private.kick_dispatcher()');
  exception when others then
    raise notice 'pg_cron לא זמין: %', sqlerrm;
  end;
end;
$$;
