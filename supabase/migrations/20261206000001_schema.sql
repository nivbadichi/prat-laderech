-- =====================================================================
-- פרט לדרך – מבנה הנתונים
-- טבלאות, סוגים, אילוצים ואינדקסים.
-- כל הזמנים נשמרים כשעון קיר של ישראל (Asia/Jerusalem): ההזמנות הן
-- ביום אחד בלבד ואינן חוצות חצות, ולכן תאריך + שעה מקומית מספיקים.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- סכמה פנימית: לא נחשפת דרך ה-API של Supabase
create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- סוגים
-- ---------------------------------------------------------------------
create type public.app_role as enum ('USER', 'ADMIN');
create type public.approval_status as enum ('pending', 'approved', 'rejected');
create type public.reservation_status as enum ('pending', 'approved', 'rejected', 'cancelled');
create type public.reservation_source as enum ('request', 'direct');
create type public.maintenance_category as enum
  ('periodic_service', 'inspection', 'repair', 'test', 'fueling', 'other');
create type public.maintenance_status as enum ('active', 'cancelled');
create type public.block_kind as enum ('reservation', 'maintenance');
create type public.sms_status as enum ('pending', 'processing', 'sent', 'failed');
create type public.sms_message_type as enum
  ('request_received', 'approved', 'rejected', 'cancelled', 'updated');
create type public.push_status as enum ('pending', 'sent', 'skipped', 'failed');

-- ---------------------------------------------------------------------
-- משתמשים
-- ---------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  full_name        text not null check (char_length(btrim(full_name)) between 2 and 80),
  username         text not null check (username ~ '^[a-z0-9._-]{3,30}$'),
  email            text not null check (position('@' in email) > 1),
  phone            text check (phone is null or phone ~ '^\+9725[0-9]{8}$'),
  sms_consent      boolean not null default false,
  sms_consent_at   timestamptz,
  must_change_password boolean not null default false,
  role             public.app_role not null default 'USER',
  active           boolean not null default false,
  approval_status  public.approval_status not null default 'pending',
  approval_note    text,
  decided_at       timestamptz,
  decided_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));
create unique index profiles_email_key on public.profiles (lower(email));
create index profiles_pending_idx on public.profiles (created_at) where approval_status = 'pending';

-- ---------------------------------------------------------------------
-- הרכב (רכב יחיד) – משמש גם כרשומת הנעילה של תהליכי השריון
-- ---------------------------------------------------------------------
create table public.vehicles (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  plate_number  text,
  is_singleton  boolean not null default true unique check (is_singleton),
  created_at    timestamptz not null default now()
);
insert into public.vehicles (name) values ('רכב מחלקת פרט');

create table public.vehicle_settings (
  id                              smallint primary key default 1 check (id = 1),
  return_location                 text not null default 'חניית מחלקת פרט'
                                  check (char_length(btrim(return_location)) between 2 and 120),
  fuel_type                       text not null default 'סולר'
                                  check (char_length(btrim(fuel_type)) between 2 and 40),
  required_fuel_level             text not null default 'מיכל מלא'
                                  check (char_length(btrim(required_fuel_level)) between 2 and 60),
  cleaning_instructions           text not null default 'להחזיר את הרכב נקי ומסודר'
                                  check (char_length(btrim(cleaning_instructions)) between 2 and 200),
  additional_return_instructions  text not null default
    E'לוודא שהרכב נעול ושכל הציוד הוחזר למקומו\nבמקרה של תקלה, נזק או בעיה ברכב – לעדכן את האחראי בהקדם'
                                  check (char_length(additional_return_instructions) <= 1000),
  updated_at                      timestamptz not null default now(),
  updated_by                      uuid references public.profiles (id) on delete set null
);
insert into public.vehicle_settings (id) values (1);

-- ---------------------------------------------------------------------
-- זמינות: כל חסימה מאושרת של הרכב (הזמנה מאושרת או טיפול) היא שורה כאן.
-- אין כאן שום פרט אישי. אילוץ ההחרגה מבטיח ברמת מסד הנתונים
-- ששתי חסימות לעולם אינן חופפות, גם אם כל בדיקה אחרת נכשלה.
-- הטווח חצי-פתוח [) ולכן הזמנה שמסתיימת ב-10:00 והזמנה שמתחילה ב-10:00 אינן מתנגשות.
-- ---------------------------------------------------------------------
create table public.availability_blocks (
  id          uuid primary key default gen_random_uuid(),
  vehicle_id  uuid not null references public.vehicles (id),
  kind        public.block_kind not null,
  day         date not null,
  start_time  time not null,
  end_time    time not null,
  period      tsrange generated always as (tsrange(day + start_time, day + end_time, '[)')) stored,
  created_at  timestamptz not null default now(),
  constraint availability_blocks_time_order check (end_time > start_time),
  constraint availability_no_overlap exclude using gist (vehicle_id with =, period with &&)
);
create index availability_blocks_day_idx on public.availability_blocks (day);

-- ---------------------------------------------------------------------
-- בקשות והזמנות
-- ---------------------------------------------------------------------
create table public.reservations (
  id                      uuid primary key default gen_random_uuid(),
  vehicle_id              uuid not null references public.vehicles (id),
  user_id                 uuid references public.profiles (id) on delete set null,
  created_by              uuid references public.profiles (id) on delete set null,
  source                  public.reservation_source not null default 'request',
  requester_name          text not null check (char_length(btrim(requester_name)) between 2 and 80),
  phone                   text check (phone is null or phone ~ '^\+9725[0-9]{8}$'),
  vehicle_signed_to_name  text not null check (char_length(btrim(vehicle_signed_to_name)) between 2 and 80),
  date                    date not null,
  pickup_time             time not null,
  return_time             time not null,
  purpose                 text not null check (char_length(btrim(purpose)) between 2 and 300),
  approver_name           text not null check (char_length(btrim(approver_name)) between 2 and 80),
  approver_rank_role      text not null check (char_length(btrim(approver_rank_role)) between 2 and 80),
  notes                   text check (notes is null or char_length(notes) <= 1000),
  admin_notes             text check (admin_notes is null or char_length(admin_notes) <= 2000),
  status                  public.reservation_status not null default 'pending',
  rejection_reason        text,
  cancellation_reason     text,
  submitted_at            timestamptz not null default now(),
  decided_at              timestamptz,
  decided_by              uuid references public.profiles (id) on delete set null,
  cancelled_at            timestamptz,
  cancelled_by            uuid references public.profiles (id) on delete set null,
  revision                integer not null default 1,
  client_request_id       uuid,
  occupancy_id            uuid unique references public.availability_blocks (id) deferrable initially deferred,
  updated_at              timestamptz not null default now(),
  constraint reservations_time_order check (return_time > pickup_time),
  constraint reservations_rejection_reason
    check (status <> 'rejected' or char_length(btrim(coalesce(rejection_reason, ''))) >= 2),
  constraint reservations_client_request_unique unique (user_id, client_request_id)
);
create index reservations_user_idx on public.reservations (user_id, date desc);
create index reservations_status_date_idx on public.reservations (status, date);
create index reservations_date_idx on public.reservations (date);

-- היסטוריית השינויים של כל הזמנה (נכתבת בטריגר בלבד)
create table public.reservation_history (
  id              bigint generated always as identity primary key,
  reservation_id  uuid not null references public.reservations (id) on delete cascade,
  changed_by      uuid,
  change_type     text not null,
  old_values      jsonb,
  new_values      jsonb,
  created_at      timestamptz not null default now()
);
create index reservation_history_res_idx on public.reservation_history (reservation_id, created_at);

-- ---------------------------------------------------------------------
-- טיפולים, בדיקות וחסימות
-- ---------------------------------------------------------------------
create table public.maintenance (
  id            uuid primary key default gen_random_uuid(),
  vehicle_id    uuid not null references public.vehicles (id),
  category      public.maintenance_category not null default 'other',
  reason        text not null check (char_length(btrim(reason)) between 2 and 200),
  date          date not null,
  start_time    time not null,
  end_time      time not null,
  notes         text check (notes is null or char_length(notes) <= 1000),
  status        public.maintenance_status not null default 'active',
  occupancy_id  uuid unique references public.availability_blocks (id) deferrable initially deferred,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references public.profiles (id) on delete set null,
  updated_at    timestamptz not null default now(),
  cancelled_by  uuid references public.profiles (id) on delete set null,
  cancelled_at  timestamptz,
  constraint maintenance_time_order check (end_time > start_time)
);
create index maintenance_date_idx on public.maintenance (date);

-- ---------------------------------------------------------------------
-- התראות פנימיות ומנויי Web Push
-- ---------------------------------------------------------------------
create table public.notifications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  title           text not null,
  message         text not null,
  type            text not null,
  link            text,
  reservation_id  uuid references public.reservations (id) on delete set null,
  read            boolean not null default false,
  push_status     public.push_status not null default 'pending',
  created_at      timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_push_idx on public.notifications (created_at) where push_status = 'pending';

create table public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  endpoint      text not null unique check (endpoint ~ '^https://'),
  p256dh        text not null,
  auth          text not null,
  user_agent    text,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------
-- תור הודעות SMS ויומן ניסיונות השליחה
-- ---------------------------------------------------------------------
create table public.sms_outbox (
  id                   uuid primary key default gen_random_uuid(),
  reservation_id       uuid references public.reservations (id) on delete set null,
  recipient_user_id    uuid references public.profiles (id) on delete set null,
  recipient_phone      text not null check (recipient_phone ~ '^\+9725[0-9]{8}$'),
  message_type         public.sms_message_type not null,
  message_content      text not null,
  segments             integer not null default 1,
  idempotency_key      text not null unique,
  status               public.sms_status not null default 'pending',
  attempt_count        integer not null default 0,
  max_attempts         integer not null default 5,
  next_attempt_at      timestamptz not null default now(),
  locked_at            timestamptz,
  last_error           text,
  provider             text,
  provider_message_id  text,
  created_at           timestamptz not null default now(),
  sent_at              timestamptz
);
create index sms_outbox_due_idx on public.sms_outbox (next_attempt_at) where status = 'pending';
create index sms_outbox_created_idx on public.sms_outbox (created_at desc);

create table public.sms_attempts (
  id                   bigint generated always as identity primary key,
  outbox_id            uuid not null references public.sms_outbox (id) on delete cascade,
  attempt_no           integer not null,
  started_at           timestamptz not null default now(),
  finished_at          timestamptz,
  success              boolean,
  provider             text,
  provider_message_id  text,
  error                text
);
create index sms_attempts_outbox_idx on public.sms_attempts (outbox_id, attempt_no);

-- ---------------------------------------------------------------------
-- יומן פעילות – Append-only
-- ---------------------------------------------------------------------
create table public.audit_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid,
  action       text not null,
  entity_type  text not null,
  entity_id    text,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_entity_idx on public.audit_log (entity_type, entity_id);
create index audit_log_actor_idx on public.audit_log (actor_id, created_at desc);

-- ---------------------------------------------------------------------
-- הגדרות שרת פנימיות וניסיונות התחברות (לא נחשפות ל-API)
-- ---------------------------------------------------------------------
create table private.app_config (
  key    text primary key,
  value  text not null
);

create table private.login_attempts (
  id          bigint generated always as identity primary key,
  identifier  text not null,
  ip          text,
  success     boolean not null,
  created_at  timestamptz not null default now()
);
create index login_attempts_identifier_idx on private.login_attempts (identifier, created_at desc);
create index login_attempts_ip_idx on private.login_attempts (ip, created_at desc);

-- ---------------------------------------------------------------------
-- תצוגת הזמינות הציבורית: תאריך, שעות, סוג החסימה וסטטוס בלבד.
-- security_invoker: נקראת בהרשאות המשתמש, כלומר דרך מדיניות ה-RLS של availability_blocks.
-- ---------------------------------------------------------------------
create view public.public_availability with (security_invoker = true) as
  select day as date,
         start_time,
         end_time,
         kind as block_type,
         'unavailable'::text as availability_status
    from public.availability_blocks;
