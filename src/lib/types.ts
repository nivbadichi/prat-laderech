// מבנה השורות כפי שהן מגיעות מ-Supabase (ראו supabase/migrations)

export type Role = 'USER' | 'ADMIN';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected';
export type ReservationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type MaintenanceCategory = 'periodic_service' | 'inspection' | 'repair' | 'test' | 'fueling' | 'other';
export type EmailStatus = 'pending' | 'processing' | 'sent' | 'failed';
export type EmailType = 'request_received' | 'approved' | 'rejected' | 'cancelled' | 'updated';

export type Profile = {
  id: string;
  full_name: string;
  username: string;
  email: string;
  phone: string | null;
  /** הסכמה לקבלת הודעות תפעוליות במייל (השם נשאר מימי ה-SMS) */
  sms_consent: boolean;
  sms_consent_at: string | null;
  must_change_password: boolean;
  role: Role;
  active: boolean;
  approval_status: ApprovalStatus;
  approval_note: string | null;
  decided_at: string | null;
  decided_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Reservation = {
  id: string;
  vehicle_id: string;
  user_id: string | null;
  created_by: string | null;
  source: 'request' | 'direct';
  requester_name: string;
  phone: string | null;
  vehicle_signed_to_name: string;
  date: string;
  pickup_time: string;
  return_time: string;
  purpose: string;
  approver_name: string;
  approver_rank_role: string;
  notes: string | null;
  admin_notes: string | null;
  status: ReservationStatus;
  rejection_reason: string | null;
  cancellation_reason: string | null;
  submitted_at: string;
  decided_at: string | null;
  decided_by: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  revision: number;
  updated_at: string;
};

export type Block = {
  id: string;
  kind: 'reservation' | 'maintenance';
  day: string;
  start_time: string;
  end_time: string;
};

export type Maintenance = {
  id: string;
  category: MaintenanceCategory;
  reason: string;
  date: string;
  start_time: string;
  end_time: string;
  notes: string | null;
  status: 'active' | 'cancelled';
  created_by: string | null;
  created_at: string;
  updated_at: string;
  cancelled_at: string | null;
};

export type AppNotification = {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  link: string | null;
  reservation_id: string | null;
  read: boolean;
  created_at: string;
};

export type EmailMessage = {
  id: string;
  reservation_id: string | null;
  recipient_user_id: string | null;
  recipient_email: string;
  message_type: EmailType;
  subject: string;
  message_content: string;
  status: EmailStatus;
  attempt_count: number;
  max_attempts: number;
  next_attempt_at: string;
  last_error: string | null;
  provider: string | null;
  provider_message_id: string | null;
  created_at: string;
  sent_at: string | null;
};

export type EmailAttempt = {
  id: number;
  outbox_id: string;
  attempt_no: number;
  started_at: string;
  finished_at: string | null;
  success: boolean | null;
  provider: string | null;
  error: string | null;
};

export type AuditEntry = {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

export type VehicleSettings = {
  id: number;
  return_location: string;
  fuel_type: string;
  required_fuel_level: string;
  cleaning_instructions: string;
  additional_return_instructions: string;
  updated_at: string;
  updated_by: string | null;
};

export type Conflict = {
  kind: 'reservation' | 'maintenance';
  date: string;
  start_time: string;
  end_time: string;
  reservation_id: string | null;
  requester_name: string | null;
  vehicle_signed_to_name: string | null;
  maintenance_id: string | null;
  maintenance_reason: string | null;
};
