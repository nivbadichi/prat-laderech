// שמות בעברית וצבעים לכל סטטוס – מקום אחד לכל המסכים
import type { MaintenanceCategory, ReservationStatus, EmailStatus, EmailType } from './types';

export const RESERVATION_STATUS: Record<ReservationStatus, { label: string; tone: Tone }> = {
  pending: { label: 'ממתין לאישור', tone: 'pending' },
  approved: { label: 'אושר', tone: 'approved' },
  rejected: { label: 'נדחה', tone: 'rejected' },
  cancelled: { label: 'בוטל', tone: 'cancelled' },
};

export type Tone = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'maintenance' | 'info';

export const MAINTENANCE_CATEGORY: Record<MaintenanceCategory, string> = {
  periodic_service: 'טיפול תקופתי',
  inspection: 'בדיקת רכב',
  repair: 'תיקון',
  test: 'טסט',
  fueling: 'תדלוק',
  other: 'אחר',
};

export const EMAIL_STATUS: Record<EmailStatus, { label: string; tone: Tone }> = {
  pending: { label: 'ממתין', tone: 'pending' },
  processing: { label: 'בשליחה', tone: 'info' },
  sent: { label: 'נשלח', tone: 'approved' },
  failed: { label: 'נכשל', tone: 'rejected' },
};

export const EMAIL_TYPE: Record<EmailType, string> = {
  request_received: 'קבלת בקשה',
  approved: 'אישור',
  rejected: 'דחייה',
  cancelled: 'ביטול',
  updated: 'עדכון',
};

export const AUDIT_ACTION: Record<string, string> = {
  user_registered: 'הרשמת משתמש',
  user_approved: 'אישור משתמש',
  user_rejected: 'דחיית הרשמה',
  user_deactivated: 'השבתת משתמש',
  user_reactivated: 'הפעלת משתמש מחדש',
  user_updated: 'עדכון פרטי משתמש',
  role_changed: 'שינוי הרשאות',
  admin_bootstrapped: 'יצירת מנהל מערכת ראשוני',
  profile_updated: 'עדכון פרופיל אישי',
  password_changed: 'החלפת סיסמה',
  reservation_requested: 'בקשת שריון',
  reservation_approved: 'אישור הזמנה',
  reservation_rejected: 'דחיית הזמנה',
  reservation_cancelled: 'ביטול הזמנה',
  reservation_cancelled_by_user: 'ביטול בקשה על ידי המבקש',
  reservation_updated: 'עריכת הזמנה',
  reservation_direct_created: 'שריון ישיר',
  reservation_admin_notes: 'הערה ניהולית',
  maintenance_created: 'הוספת טיפול / חסימה',
  maintenance_updated: 'עריכת טיפול / חסימה',
  maintenance_cancelled: 'ביטול טיפול / חסימה',
  vehicle_settings_updated: 'שינוי הגדרות רכב',
  sms_queued: 'הודעת SMS נכנסה לתור',
  sms_sent: 'שליחת SMS',
  sms_failed: 'כישלון בשליחת SMS',
  sms_attempt_failed: 'ניסיון שליחת SMS נכשל (ינוסה שוב)',
  sms_retry: 'ניסיון חוזר לשליחת SMS',
  sms_skipped: 'SMS לא נשלח (אין טלפון או הסכמה)',
  email_queued: 'מייל נכנס לתור',
  email_sent: 'שליחת מייל',
  email_failed: 'כישלון בשליחת מייל',
  email_attempt_failed: 'ניסיון שליחת מייל נכשל (ינוסה שוב)',
  email_retry: 'ניסיון חוזר לשליחת מייל',
  email_skipped: 'מייל לא נשלח (אין משתמש רשום או הסכמה)',
};

export const auditLabel = (action: string) => AUDIT_ACTION[action] ?? action;

export const ENTITY_TYPE: Record<string, string> = {
  reservation: 'הזמנה',
  maintenance: 'טיפול',
  profile: 'משתמש',
  vehicle_settings: 'הגדרות רכב',
  sms: 'SMS',
  sms_outbox: 'SMS',
  email: 'מייל',
  email_outbox: 'מייל',
};
