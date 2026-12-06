import { AlertTriangle } from 'lucide-react';
import type { Conflict } from '../../lib/types';
import { fmtDateLong } from '../../lib/time';

/** פרטי ההתנגשות – מוצגים למנהל בלבד (השרת שולח אותם רק לפעולות מנהל) */
export function ConflictBox({ message, conflict }: { message: string; conflict: Conflict | null }) {
  return (
    <div role="alert" className="rounded-xl border border-rejected/25 bg-rejected-bg p-4 text-rejected">
      <p className="flex items-start gap-2 font-semibold">
        <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
        {message}
      </p>
      {conflict && (
        <div className="mt-2 rounded-lg bg-white/70 p-3 text-[15px] text-ink">
          <p className="text-sm text-ink-soft">מתנגש עם:</p>
          <p className="mt-0.5 font-medium">
            {conflict.kind === 'maintenance' ? `טיפול / חסימה: ${conflict.maintenance_reason ?? ''}` : `הזמנה מאושרת של ${conflict.requester_name ?? ''}`}
          </p>
          <p className="mt-0.5">
            {fmtDateLong(conflict.date)}, <span className="ltr">{conflict.start_time}–{conflict.end_time}</span>
          </p>
          {conflict.kind === 'reservation' && conflict.vehicle_signed_to_name && (
            <p className="mt-0.5 text-sm text-ink-soft">חתום על שם {conflict.vehicle_signed_to_name}</p>
          )}
          <p className="mt-2 text-sm text-ink-soft">כדי להמשיך יש קודם לערוך או לבטל את ההזמנה או הטיפול המתנגשים.</p>
        </div>
      )}
    </div>
  );
}
