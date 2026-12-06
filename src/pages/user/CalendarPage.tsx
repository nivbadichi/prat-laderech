// לוח שנה: חודש / שבוע / יום. משתמש רגיל רואה חסימות בלי פרטים + ההזמנות שלו; מנהל רואה הכול.
import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Plus, Wrench } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { Button, ButtonLink, Card, ErrorBox, InfoRow, Modal, PageHeader, Segmented, toneBox, toneDot } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { StatusBadge, TimeRange } from '../../components/ReservationCard';
import { ReservationAdminModal } from '../../components/admin/ReservationAdminModal';
import { useAdminReservations, useBlocks, useMaintenance, useMyReservations } from '../../lib/queries';
import {
  DAY_LETTERS, addDays, addMonths, dayName, fmtDate, fmtDateLong, hhmm, monthGrid, monthTitle, sameMonth, startOfWeek, toMinutes, todayIL,
} from '../../lib/time';
import { MAINTENANCE_CATEGORY, type Tone } from '../../lib/labels';
import type { Maintenance, Reservation } from '../../lib/types';

type View = 'month' | 'week' | 'day';

type CalEvent = {
  id: string;
  date: string;
  start: string;
  end: string;
  tone: Tone;
  title: string;
  reservation?: Reservation;
  maintenance?: Maintenance;
  blocked?: boolean;
};

function useEvents(from: string, to: string): { events: CalEvent[]; loading: boolean; error: unknown; retry: () => void } {
  const { profile, isAdmin } = useAuth();
  const blocks = useBlocks(from, to, !isAdmin);
  const mine = useMyReservations(isAdmin ? undefined : profile?.id);
  const all = useAdminReservations('range', { from, to, enabled: isAdmin });
  const maint = useMaintenance('range', { from, to, enabled: isAdmin });

  return useMemo(() => {
    const events: CalEvent[] = [];
    if (isAdmin) {
      for (const r of all.data ?? []) {
        events.push({
          id: r.id, date: r.date, start: r.pickup_time, end: r.return_time,
          tone: r.status === 'approved' ? 'approved' : 'pending',
          title: r.vehicle_signed_to_name, reservation: r,
        });
      }
      for (const m of maint.data ?? []) {
        events.push({ id: m.id, date: m.date, start: m.start_time, end: m.end_time, tone: 'maintenance', title: m.reason, maintenance: m });
      }
    } else {
      const own = (mine.data ?? []).filter((r) => r.date >= from && r.date <= to && (r.status === 'pending' || r.status === 'approved'));
      const ownKeys = new Set(own.filter((r) => r.status === 'approved').map((r) => `${r.date}|${hhmm(r.pickup_time)}|${hhmm(r.return_time)}`));
      for (const r of own) {
        events.push({
          id: r.id, date: r.date, start: r.pickup_time, end: r.return_time,
          tone: r.status === 'approved' ? 'approved' : 'pending',
          title: r.status === 'approved' ? 'ההזמנה שלי' : 'הבקשה שלי (ממתינה)', reservation: r,
        });
      }
      for (const b of blocks.data ?? []) {
        if (b.kind === 'reservation' && ownKeys.has(`${b.day}|${hhmm(b.start_time)}|${hhmm(b.end_time)}`)) continue;
        events.push({
          id: b.id, date: b.day, start: b.start_time, end: b.end_time,
          tone: b.kind === 'maintenance' ? 'maintenance' : 'approved',
          title: b.kind === 'maintenance' ? 'טיפול / תחזוקה' : 'משוריין', blocked: true,
        });
      }
    }
    events.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    const q = isAdmin ? [all, maint] : [blocks, mine];
    return {
      events,
      loading: q.some((x) => x.isPending && x.fetchStatus !== 'idle'),
      error: q.find((x) => x.isError)?.error ?? null,
      retry: () => q.forEach((x) => x.refetch()),
    };
  }, [isAdmin, all, maint, blocks, mine, from, to]);
}

export default function CalendarPage() {
  const { isAdmin } = useAuth();
  const today = todayIL();
  const [view, setView] = useState<View>('month');
  const [cursor, setCursor] = useState(today);
  const [selected, setSelected] = useState(today);
  const [open, setOpen] = useState<CalEvent | null>(null);

  const range = useMemo(() => {
    if (view === 'month') {
      const g = monthGrid(cursor);
      return { from: g[0], to: g[41] };
    }
    if (view === 'week') {
      const s = startOfWeek(cursor);
      return { from: s, to: addDays(s, 6) };
    }
    return { from: cursor, to: cursor };
  }, [view, cursor]);

  const { events, loading, error, retry } = useEvents(range.from, range.to);
  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [events]);

  const step = (dir: 1 | -1) => {
    if (view === 'month') setCursor(addMonths(cursor, dir));
    else if (view === 'week') setCursor(addDays(cursor, 7 * dir));
    else {
      setCursor(addDays(cursor, dir));
      setSelected(addDays(cursor, dir));
    }
  };

  const title =
    view === 'month' ? monthTitle(cursor)
    : view === 'week' ? `${fmtDate(range.from).slice(0, 5)} – ${fmtDate(range.to)}`
    : fmtDateLong(cursor);

  return (
    <div>
      <PageHeader
        title="לוח שנה"
        sub={isAdmin ? 'כל ההזמנות, הבקשות הממתינות והטיפולים.' : 'מתי הרכב תפוס, וההזמנות שלך.'}
        action={isAdmin
          ? <ButtonLink to="/admin/bookings" icon={<Plus className="size-5" aria-hidden />}>שריון ישיר</ButtonLink>
          : <ButtonLink to="/new" icon={<Plus className="size-5" aria-hidden />}>בקשה חדשה</ButtonLink>}
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="תצוגת לוח השנה"
          value={view}
          onChange={(v) => {
            setView(v);
            setCursor(v === 'month' ? cursor : selected);
          }}
          options={[{ value: 'month', label: 'חודש' }, { value: 'week', label: 'שבוע' }, { value: 'day', label: 'יום' }]}
        />
        <div className="flex items-center gap-1">
          <button onClick={() => step(-1)} aria-label="הקודם" className="grid size-11 place-items-center rounded-xl text-ink-soft hover:bg-cloud">
            <ChevronRight className="size-5" aria-hidden />
          </button>
          <p className="min-w-36 text-center font-semibold text-ink" aria-live="polite">{title}</p>
          <button onClick={() => step(1)} aria-label="הבא" className="grid size-11 place-items-center rounded-xl text-ink-soft hover:bg-cloud">
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <Button size="sm" variant="secondary" onClick={() => { setCursor(today); setSelected(today); }}>היום</Button>
        </div>
      </div>

      <Legend admin={isAdmin} />

      {error ? <ErrorBox error={error} onRetry={retry} /> : null}
      {loading && events.length === 0 ? (
        <LoadingCar />
      ) : view === 'month' ? (
        <>
          <MonthView cursor={cursor} selected={selected} today={today} byDay={byDay} onSelect={setSelected} onOpen={setOpen} />
          <DayList date={selected} events={byDay.get(selected) ?? []} onOpen={setOpen} admin={isAdmin} />
        </>
      ) : view === 'week' ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 7 }, (_, i) => addDays(range.from, i)).map((d) => (
            <DayList key={d} date={d} events={byDay.get(d) ?? []} onOpen={setOpen} admin={isAdmin} compact today={d === today} />
          ))}
        </div>
      ) : (
        <DayTimeline date={cursor} events={byDay.get(cursor) ?? []} onOpen={setOpen} />
      )}

      <EventModal event={open} onClose={() => setOpen(null)} admin={isAdmin} />
    </div>
  );
}

function Legend({ admin }: { admin: boolean }) {
  const items: [Tone, string][] = [
    ['approved', 'הזמנה מאושרת'],
    ['pending', admin ? 'בקשה ממתינה' : 'הבקשה שלי ממתינה'],
    ['maintenance', 'טיפול / חסימה'],
  ];
  return (
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft" aria-label="מקרא צבעים">
      {items.map(([t, l]) => (
        <li key={t} className="flex items-center gap-1.5"><span className={clsx('size-2.5 rounded-full', toneDot(t))} aria-hidden />{l}</li>
      ))}
      <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full border border-line-strong bg-white" aria-hidden />פנוי</li>
    </ul>
  );
}

function MonthView({ cursor, selected, today, byDay, onSelect, onOpen }: {
  cursor: string; selected: string; today: string; byDay: Map<string, CalEvent[]>; onSelect: (d: string) => void; onOpen: (e: CalEvent) => void;
}) {
  const grid = monthGrid(cursor);
  return (
    <Card as="div" className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-line bg-cloud/50 text-center text-[13px] font-medium text-ink-soft">
        {DAY_LETTERS.map((d) => <div key={d} className="py-2">{d}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {grid.map((d, i) => {
          const evs = byDay.get(d) ?? [];
          const out = !sameMonth(d, cursor);
          const isSel = d === selected;
          return (
            <div
              key={d}
              className={clsx('relative min-h-16 border-line p-1 sm:min-h-24 sm:p-1.5', i % 7 !== 6 && 'border-e', i < 35 && 'border-b', out && 'bg-canvas/70')}
            >
              <button
                onClick={() => onSelect(d)}
                aria-pressed={isSel}
                aria-label={`${fmtDateLong(d)}${evs.length === 1 ? ', אירוע אחד' : evs.length ? `, ${evs.length} אירועים` : ', פנוי'}`}
                className="absolute inset-0 rounded-none focus-visible:outline-offset-[-2px]"
              />
              <span
                className={clsx(
                  'relative grid size-7 place-items-center rounded-full text-sm tabular-nums pointer-events-none',
                  isSel ? 'bg-brand font-semibold text-white' : d === today ? 'font-semibold text-brand ring-1 ring-brand/40' : out ? 'text-ink-faint' : 'text-ink',
                )}
              >
                {Number(d.slice(8))}
              </span>
              {/* טלפון: נקודות צבע */}
              <div className="pointer-events-none relative mt-1 flex flex-wrap gap-1 px-0.5 sm:hidden">
                {evs.slice(0, 4).map((e) => <span key={e.id} className={clsx('size-1.5 rounded-full', toneDot(e.tone))} />)}
              </div>
              {/* מחשב: אירועים קצרים */}
              <div className="relative mt-1 hidden flex-col gap-0.5 sm:flex">
                {evs.slice(0, 2).map((e) => (
                  <button key={e.id} onClick={() => onOpen(e)} className={clsx('truncate rounded-md px-1.5 py-0.5 text-start text-xs', toneBox(e.tone))}>
                    <span className="ltr">{hhmm(e.start)}</span> {e.title}
                  </button>
                ))}
                {evs.length > 2 && <span className="pointer-events-none px-1 text-xs text-ink-soft">+{evs.length - 2} נוספים</span>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function DayList({ date, events, onOpen, admin, compact, today }: {
  date: string; events: CalEvent[]; onOpen: (e: CalEvent) => void; admin: boolean; compact?: boolean; today?: boolean;
}) {
  return (
    <Card as="div" className={compact ? 'p-3.5 sm:p-4' : 'mt-4 p-4 sm:p-5'}>
      <h2 className={clsx('font-semibold', today ? 'text-brand' : 'text-ink')}>
        {compact ? `יום ${dayName(date)} ${fmtDate(date).slice(0, 5)}` : fmtDateLong(date)}
        {today && <span className="ms-2 text-sm font-normal">· היום</span>}
      </h2>
      {events.length === 0 ? (
        <p className="mt-1.5 text-sm text-ink-soft">הרכב פנוי כל היום{admin ? '' : ' (נכון לעכשיו)'}.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {events.map((e) => (
            <li key={e.id}>
              <EventRow e={e} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function EventRow({ e, onOpen }: { e: CalEvent; onOpen: (e: CalEvent) => void }) {
  return (
    <button onClick={() => onOpen(e)} className={clsx('flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-start transition-opacity duration-150 hover:opacity-85', toneBox(e.tone))}>
      <span className="ltr shrink-0 text-[15px] font-medium tabular-nums">{hhmm(e.start)}–{hhmm(e.end)}</span>
      <span className="min-w-0 flex-1 truncate text-[15px]">{e.title}</span>
      {e.maintenance && <Wrench className="size-4 shrink-0" aria-hidden />}
    </button>
  );
}

const HOUR_PX = 44;
function DayTimeline({ date, events, onOpen }: { date: string; events: CalEvent[]; onOpen: (e: CalEvent) => void }) {
  const first = Math.min(6, ...events.map((e) => Math.floor(toMinutes(e.start) / 60)));
  const last = Math.max(23, ...events.map((e) => Math.ceil(toMinutes(e.end) / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  return (
    <Card as="div" className="p-3 sm:p-4">
      <h2 className="mb-2 font-semibold text-ink">{fmtDateLong(date)}</h2>
      {events.length === 0 && <p className="mb-2 text-sm text-ink-soft">הרכב פנוי כל היום.</p>}
      <div className="relative" style={{ height: hours.length * HOUR_PX }}>
        {hours.map((h, i) => (
          <div key={h} className="absolute inset-x-0 flex items-start gap-2 border-t border-line/80" style={{ top: i * HOUR_PX }}>
            <span className="ltr -mt-2.5 w-11 shrink-0 bg-surface text-xs tabular-nums text-ink-faint">{String(h).padStart(2, '0')}:00</span>
          </div>
        ))}
        {events.map((e) => {
          const top = ((toMinutes(e.start) - first * 60) / 60) * HOUR_PX;
          const height = Math.max(28, ((toMinutes(e.end) - toMinutes(e.start)) / 60) * HOUR_PX - 2);
          return (
            <button
              key={e.id}
              onClick={() => onOpen(e)}
              className={clsx('absolute start-14 end-0 overflow-hidden rounded-xl border border-white px-3 py-1.5 text-start shadow-sm', toneBox(e.tone))}
              style={{ top, height }}
            >
              <span className="ltr block text-sm font-medium tabular-nums">{hhmm(e.start)}–{hhmm(e.end)}</span>
              <span className="block truncate text-sm">{e.title}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function EventModal({ event, onClose, admin }: { event: CalEvent | null; onClose: () => void; admin: boolean }) {
  if (event?.reservation && admin) {
    return <ReservationAdminModal reservation={event.reservation} open onOpenChange={(v) => !v && onClose()} />;
  }
  const e = event;
  return (
    <Modal
      open={Boolean(e)}
      onOpenChange={(v) => !v && onClose()}
      title={e?.maintenance ? 'טיפול / חסימה' : e?.reservation ? (e.reservation.status === 'approved' ? 'ההזמנה שלי' : 'הבקשה שלי') : 'הרכב לא זמין'}
      description={e ? `${fmtDateLong(e.date)}, ${hhmm(e.start)}–${hhmm(e.end)}` : undefined}
      footer={admin && e?.maintenance ? <ButtonLink to="/admin/maintenance" variant="secondary">לניהול טיפולים</ButtonLink> : undefined}
    >
      {e?.reservation ? (
        <dl className="divide-y divide-line">
          <InfoRow label="סטטוס"><StatusBadge status={e.reservation.status} /></InfoRow>
          <InfoRow label="שעות"><TimeRange start={e.reservation.pickup_time} end={e.reservation.return_time} /></InfoRow>
          <InfoRow label="מטרת הנסיעה">{e.reservation.purpose}</InfoRow>
          <InfoRow label="חתום על שם">{e.reservation.vehicle_signed_to_name}</InfoRow>
        </dl>
      ) : e?.maintenance ? (
        <dl className="divide-y divide-line">
          <InfoRow label="סוג">{MAINTENANCE_CATEGORY[e.maintenance.category]}</InfoRow>
          <InfoRow label="סיבה">{e.maintenance.reason}</InfoRow>
          {e.maintenance.notes && <InfoRow label="הערות">{e.maintenance.notes}</InfoRow>}
        </dl>
      ) : (
        <p className="text-[15px] text-ink-soft">
          {e?.tone === 'maintenance' ? 'הרכב בטיפול או בחסימת תחזוקה בשעות האלה.' : 'הרכב משוריין בשעות האלה.'} אפשר לבחור מועד אחר.
        </p>
      )}
    </Modal>
  );
}
