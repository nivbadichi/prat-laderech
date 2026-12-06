// טיפולים, בדיקות וחסימות: הרכב לא זמין בשעות האלה. החפיפה נבדקת בשרת, בנעילה.
import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, Pencil, Plus, Save, Wrench } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Modal, Notice, PageHeader, Segmented, Select, Textarea, Input } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { DataTable } from '../../components/DataTable';
import { TimeRange } from '../../components/ReservationCard';
import { SlotFields, type Slot } from '../../components/SlotFields';
import { ConflictBox } from '../../components/admin/ConflictBox';
import { useBlocks, useMaintenance } from '../../lib/queries';
import { rpc } from '../../lib/rpc';
import { AppError, errorMessage, toAppError } from '../../lib/errors';
import { MAINTENANCE_CATEGORY } from '../../lib/labels';
import { fmtDateLong, hhmm, todayIL, validateSlot } from '../../lib/time';
import type { Maintenance, MaintenanceCategory } from '../../lib/types';

const SLOT_LABELS = { date: 'תאריך', start: 'שעת התחלה', end: 'שעת סיום' };

export default function MaintenancePage() {
  const [scope, setScope] = useState<'upcoming' | 'all'>('upcoming');
  const q = useMaintenance(scope, { from: todayIL() });
  const [editing, setEditing] = useState<Maintenance | 'new' | null>(null);
  const [cancelling, setCancelling] = useState<Maintenance | null>(null);
  const rows = q.data ?? [];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="טיפולים וחסימות"
        sub="טיפול, טסט, תיקון או כל סיבה אחרת שבה הרכב לא זמין. בזמן חסימה אי אפשר לאשר הזמנה."
        action={<Button icon={<Plus className="size-5" aria-hidden />} onClick={() => setEditing('new')}>חסימה חדשה</Button>}
      />
      <Segmented
        label="אילו חסימות להציג"
        value={scope}
        onChange={setScope}
        options={[{ value: 'upcoming', label: 'קרובות' }, { value: 'all', label: 'הכול, כולל עבר ומבוטלות' }]}
      />

      {q.isPending ? (
        <LoadingCar />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <DataTable
          rows={rows}
          rowKey={(m) => m.id}
          empty={
            <Card>
              <EmptyState icon={<Wrench className="size-10" />} title={scope === 'upcoming' ? 'אין טיפולים או חסימות קרובים' : 'עדיין לא נוספו טיפולים או חסימות'}>
                כשהרכב יוצא לטיפול או לטסט, כדאי לחסום את השעות מראש.
              </EmptyState>
            </Card>
          }
          cols={[
            { key: 'date', header: 'מועד', primary: true, className: 'w-[24%]', cell: (m) => <>{fmtDateLong(m.date)}<div className="text-sm font-normal text-ink-soft"><TimeRange start={m.start_time} end={m.end_time} /></div></> },
            { key: 'cat', header: 'סוג', cell: (m) => <Badge tone="maintenance">{MAINTENANCE_CATEGORY[m.category]}</Badge> },
            { key: 'reason', header: 'סיבה', className: 'w-[28%]', cell: (m) => m.reason },
            { key: 'notes', header: 'הערות', cell: (m) => m.notes || <span className="text-ink-faint">—</span> },
            { key: 'status', header: 'סטטוס', cell: (m) => (m.status === 'active' ? (m.date < todayIL() ? 'הסתיים' : 'פעיל') : <Badge tone="cancelled">בוטל</Badge>) },
          ]}
          actionsWidth="w-32"
          actions={(m, mode) =>
            m.status === 'active' && m.date >= todayIL() ? (
              <div className={mode === 'table' ? 'flex flex-col gap-1.5' : 'flex flex-wrap gap-1.5'}>
                <Button size="sm" variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing(m)}>עריכה</Button>
                <Button size="sm" variant="danger" icon={<Ban className="size-4" aria-hidden />} onClick={() => setCancelling(m)}>ביטול</Button>
              </div>
            ) : null
          }
        />
      )}

      {editing && <MaintenanceForm item={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {cancelling && <CancelMaintenance item={cancelling} onClose={() => setCancelling(null)} />}
    </div>
  );
}

function invalidateAll(qc: ReturnType<typeof useQueryClient>) {
  ['maintenance', 'blocks'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

function MaintenanceForm({ item, onClose }: { item?: Maintenance; onClose: () => void }) {
  const qc = useQueryClient();
  const [category, setCategory] = useState<MaintenanceCategory>(item?.category ?? 'periodic_service');
  const [reason, setReason] = useState(item?.reason ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [slot, setSlot] = useState<Slot>(
    item ? { date: item.date, pickup: hhmm(item.start_time), ret: hhmm(item.end_time) } : { date: todayIL(), pickup: '', ret: '' },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<AppError | null>(null);
  const blocks = useBlocks(slot.date || todayIL(), slot.date || todayIL(), Boolean(slot.date));

  const save = useMutation({
    mutationFn: () => {
      const args = {
        p_category: category,
        p_reason: reason.trim(),
        p_date: slot.date,
        p_start_time: slot.pickup,
        p_end_time: slot.ret,
        p_notes: notes.trim() || null,
      };
      return item ? rpc<Maintenance>('update_maintenance', { p_id: item.id, ...args }) : rpc<Maintenance>('create_maintenance', args);
    },
    onSuccess: () => {
      toast.success(item ? 'החסימה עודכנה' : 'החסימה נוספה ללוח');
      invalidateAll(qc);
      onClose();
    },
    onError: (e) => setFailure(toAppError(e)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (save.isPending) return;
    setFailure(null);
    const errs: Record<string, string> = {};
    const slotErr = validateSlot(slot.date, slot.pickup, slot.ret);
    if (slotErr) {
      const text = slotErr
        .replace('לשריין', 'לחסום')
        .replace(/שעת (ה)?איסוף/g, 'שעת $1התחלה')
        .replace(/שעת (ה)?החזרה/g, (_m, h) => (h ? 'שעת הסיום' : 'שעת סיום'));
      errs[/^יש למלא/.test(slotErr) ? 'date' : /החזרה/.test(slotErr) ? 'ret' : /איסוף/.test(slotErr) ? 'pickup' : 'date'] = text;
    }
    if (reason.trim().length < 2) errs.reason = 'יש לכתוב את סיבת החסימה';
    setErrors(errs);
    if (!Object.keys(errs).length) save.mutate();
  }

  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title={item ? 'עריכת חסימה' : 'חסימה חדשה'}
      description="בשעות האלה הרכב יוצג כלא זמין, ולא ניתן יהיה לאשר הזמנה חופפת."
      footer={
        <>
          <Button type="submit" form="maintenance-form" loading={save.isPending} icon={<Save className="size-4" aria-hidden />}>{item ? 'שמירה' : 'הוספת החסימה'}</Button>
          <Button variant="secondary" onClick={onClose}>ביטול</Button>
        </>
      }
    >
      <form id="maintenance-form" onSubmit={submit} noValidate className="grid gap-4 pt-1">
        {failure &&
          (failure.conflict ? (
            <ConflictBox message="אי אפשר לחסום את השעות האלה: יש בהן הזמנה מאושרת או חסימה אחרת. יש לערוך או לבטל אותה קודם." conflict={failure.conflict} />
          ) : (
            <Notice tone="rejected">{failure.message}</Notice>
          ))}
        <Field label="סוג" htmlFor="m-cat">
          <Select id="m-cat" value={category} onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}>
            {(Object.keys(MAINTENANCE_CATEGORY) as MaintenanceCategory[]).map((k) => (
              <option key={k} value={k}>{MAINTENANCE_CATEGORY[k]}</option>
            ))}
          </Select>
        </Field>
        <Field label="סיבה" htmlFor="m-reason" error={errors.reason}>
          <Input id="m-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} invalid={!!errors.reason} placeholder="לדוגמה: טיפול 30,000 במוסך" />
        </Field>
        <SlotFields value={slot} onChange={setSlot} errors={errors} blocks={blocks.data} labels={SLOT_LABELS} />
        <Field label="הערות" htmlFor="m-notes" optional>
          <Textarea id="m-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}

function CancelMaintenance({ item, onClose }: { item: Maintenance; onClose: () => void }) {
  const qc = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => rpc('cancel_maintenance', { p_id: item.id }),
    onSuccess: () => {
      toast.success('החסימה בוטלה והרכב שוחרר בשעות האלה');
      invalidateAll(qc);
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title="לבטל את החסימה?"
      description={`${fmtDateLong(item.date)}, ${hhmm(item.start_time)}–${hhmm(item.end_time)}`}
      footer={
        <>
          <Button variant="danger" loading={cancel.isPending} onClick={() => cancel.mutate()}>כן, לבטל את החסימה</Button>
          <Button variant="secondary" onClick={onClose}>השאר</Button>
        </>
      }
    >
      <p className="text-[15px] text-ink-soft">{item.reason}. אחרי הביטול אפשר יהיה לשריין את הרכב בשעות האלה.</p>
    </Modal>
  );
}
