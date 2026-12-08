// הגדרות הרכב: מקור אחד להנחיות ההחזרה, גם בעמוד ההנחיות וגם במיילים לעובדים.
import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Save, Settings } from 'lucide-react';
import { Button, Card, CardHeader, ErrorBox, Field, Input, PageHeader, Textarea } from '../../components/ui';
import { LoadingCar } from '../../components/Road';
import { GuidelinesList } from '../../components/Guidelines';
import { useSettings } from '../../lib/queries';
import { rpc } from '../../lib/rpc';
import { errorMessage } from '../../lib/errors';
import { fmtDateTime } from '../../lib/time';
import type { VehicleSettings } from '../../lib/types';

type Form = Pick<VehicleSettings, 'return_location' | 'fuel_type' | 'required_fuel_level' | 'cleaning_instructions' | 'additional_return_instructions'>;

export default function SettingsPage() {
  const q = useSettings();
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});

  useEffect(() => {
    if (q.data && !form) {
      const { return_location, fuel_type, required_fuel_level, cleaning_instructions, additional_return_instructions } = q.data;
      setForm({ return_location, fuel_type, required_fuel_level, cleaning_instructions, additional_return_instructions });
    }
  }, [q.data, form]);

  const save = useMutation({
    mutationFn: (v: Form) =>
      rpc<VehicleSettings>('update_vehicle_settings', {
        p_return_location: v.return_location.trim(),
        p_fuel_type: v.fuel_type.trim(),
        p_required_fuel_level: v.required_fuel_level.trim(),
        p_cleaning_instructions: v.cleaning_instructions.trim(),
        p_additional_return_instructions: v.additional_return_instructions.trim(),
      }),
    onSuccess: () => {
      toast.success('ההגדרות נשמרו. ההנחיות באתר ובמיילים הבאים עודכנו.');
      qc.invalidateQueries({ queryKey: ['settings'] });
      qc.invalidateQueries({ queryKey: ['guidelines'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (q.isPending || (!form && !q.isError)) return <LoadingCar />;
  if (q.isError || !form) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setForm((p) => (p ? { ...p, [k]: e.target.value } : p));
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form || save.isPending) return;
    const errs: Partial<Record<keyof Form, string>> = {};
    if (form.return_location.trim().length < 2) errs.return_location = 'יש לכתוב את מיקום ההחזרה';
    if (form.fuel_type.trim().length < 2) errs.fuel_type = 'יש לכתוב את סוג הדלק';
    if (form.required_fuel_level.trim().length < 2) errs.required_fuel_level = 'יש לכתוב את מצב המיכל הנדרש';
    if (form.cleaning_instructions.trim().length < 2) errs.cleaning_instructions = 'יש לכתוב הנחיית ניקיון';
    setErrors(errs);
    if (!Object.keys(errs).length) save.mutate(form);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="הגדרות רכב" sub="ההנחיות כאן מופיעות בעמוד ההנחיות, בכרטיס ההזמנה המאושרת ובמייל שנשלח לעובד עם כל אישור." />
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem] lg:items-start">
        <Card>
          <CardHeader title="הנחיות החזרת הרכב" icon={<Settings className="size-5" aria-hidden />} sub={q.data.updated_at ? <>עודכן לאחרונה: <span className="ltr">{fmtDateTime(q.data.updated_at)}</span></> : undefined} />
          <form onSubmit={submit} noValidate className="grid gap-4 p-4 sm:p-5">
            <Field label="מיקום החזרה" htmlFor="s-loc" error={errors.return_location} hint="לדוגמה: חניית מחלקת פרט">
              <Input id="s-loc" maxLength={200} value={form.return_location} onChange={set('return_location')} invalid={!!errors.return_location} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="סוג דלק" htmlFor="s-fuel" error={errors.fuel_type}>
                <Input id="s-fuel" maxLength={50} value={form.fuel_type} onChange={set('fuel_type')} invalid={!!errors.fuel_type} />
              </Field>
              <Field label="מצב מיכל נדרש בהחזרה" htmlFor="s-level" error={errors.required_fuel_level}>
                <Input id="s-level" maxLength={50} value={form.required_fuel_level} onChange={set('required_fuel_level')} invalid={!!errors.required_fuel_level} />
              </Field>
            </div>
            <Field label="הנחיות ניקיון" htmlFor="s-clean" error={errors.cleaning_instructions}>
              <Textarea id="s-clean" rows={2} maxLength={500} value={form.cleaning_instructions} onChange={set('cleaning_instructions')} invalid={!!errors.cleaning_instructions} />
            </Field>
            <Field label="הנחיות נוספות" htmlFor="s-more" optional hint="כל שורה תוצג כהנחיה נפרדת.">
              <Textarea id="s-more" rows={4} maxLength={1500} value={form.additional_return_instructions} onChange={set('additional_return_instructions')} />
            </Field>
            <div>
              <Button type="submit" loading={save.isPending} icon={<Save className="size-4" aria-hidden />}>שמירת ההגדרות</Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="כך זה מוצג כרגע" sub="באתר ובהודעת האישור. מתעדכן אחרי שמירה." />
          <div className="p-4 sm:p-5">
            <GuidelinesList dense />
          </div>
        </Card>
      </div>
    </div>
  );
}
