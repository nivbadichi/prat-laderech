// רכיבי הממשק המשותפים: כפתורים, כרטיסיות, שדות טופס, תגיות סטטוס וחלוניות.
import {
  forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from 'react';
import { Link } from 'react-router';
import * as Dialog from '@radix-ui/react-dialog';
import clsx from 'clsx';
import { Loader2, X } from 'lucide-react';
import type { Tone } from '../lib/labels';

// ------------------------------------------------------------------ Button
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
type Size = 'md' | 'lg' | 'sm';

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-strong active:bg-brand-strong shadow-sm',
  secondary: 'bg-white text-ink border border-line-strong hover:bg-cloud active:bg-cloud',
  ghost: 'text-brand hover:bg-brand-soft active:bg-brand-soft',
  danger: 'bg-white text-rejected border border-rejected/30 hover:bg-rejected-bg active:bg-rejected-bg',
  success: 'bg-approved text-white hover:bg-[#125e35] active:bg-[#125e35] shadow-sm',
};
const sizes: Record<Size, string> = {
  sm: 'min-h-10 px-3 text-sm gap-1.5',
  md: 'min-h-11 px-4 text-[15px] gap-2',
  lg: 'min-h-13 px-5 text-base gap-2',
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        'inline-flex items-center justify-center rounded-xl font-medium whitespace-nowrap',
        'transition-[background-color,transform,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
        'disabled:opacity-55 disabled:active:scale-100 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export function ButtonLink({ to, variant = 'primary', size = 'md', icon, block, className, children }: {
  to: string; variant?: Variant; size?: Size; icon?: ReactNode; block?: boolean; className?: string; children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className={clsx(
        'inline-flex items-center justify-center rounded-xl font-medium transition-[background-color,transform] duration-150 active:scale-[0.97]',
        variants[variant], sizes[size], block && 'w-full', className,
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

// -------------------------------------------------------------------- Card
export function Card({ className, children, as: As = 'section' }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'article' | 'li' }) {
  return <As className={clsx('rounded-2xl border border-line/70 bg-surface shadow-card', className)}>{children}</As>;
}

export function CardHeader({ title, icon, action, sub }: { title: ReactNode; icon?: ReactNode; action?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-[17px] font-semibold text-ink">
          {icon && <span className="text-brand">{icon}</span>}
          {title}
        </h2>
        {sub && <p className="mt-0.5 text-sm text-ink-soft">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

// ------------------------------------------------------------- PageHeader
export function PageHeader({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {sub && <p className="mt-1 text-[15px] text-ink-soft">{sub}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </header>
  );
}

// ------------------------------------------------------------------ Fields
export function Field({ label, hint, error, children, htmlFor, optional }: {
  label: string; hint?: ReactNode; error?: string | null; children: ReactNode; htmlFor?: string; optional?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[15px] font-medium text-ink">
        {label}
        {optional && <span className="ms-1.5 text-sm font-normal text-ink-faint">(לא חובה)</span>}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-rejected">{error}</p>
      ) : hint ? (
        <p className="text-sm text-ink-soft">{hint}</p>
      ) : null}
    </div>
  );
}

const control =
  'w-full rounded-xl border bg-white px-3.5 text-ink placeholder:text-ink-faint ' +
  'transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-brand focus:ring-3 focus:ring-brand/15 ' +
  'disabled:bg-cloud disabled:text-ink-soft';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return (
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={clsx(control, 'h-12', invalid ? 'border-rejected' : 'border-line-strong', className)}
        {...rest}
      />
    );
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className, invalid, rows = 3, ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        rows={rows}
        aria-invalid={invalid || undefined}
        className={clsx(control, 'py-3 leading-relaxed', invalid ? 'border-rejected' : 'border-line-strong', className)}
        {...rest}
      />
    );
  },
);

const chevron =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%234a6178' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")";

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  function Select({ className, invalid, children, ...rest }, ref) {
    return (
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={clsx(control, 'h-12 appearance-none bg-[length:16px] bg-[left_0.9rem_center] bg-no-repeat ps-10', invalid ? 'border-rejected' : 'border-line-strong', className)}
        style={{ backgroundImage: chevron }}
        {...rest}
      >
        {children}
      </select>
    );
  },
);

export function Checkbox({ checked, onChange, children, id }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; id?: string }) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <label htmlFor={cid} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-cloud/60 p-3.5">
      <input
        id={cid}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-5 shrink-0 accent-brand"
      />
      <span className="text-[15px] leading-relaxed text-ink">{children}</span>
    </label>
  );
}

// ------------------------------------------------------------------- Badge
const toneClass: Record<Tone, { box: string; dot: string }> = {
  pending: { box: 'bg-pending-bg text-pending', dot: 'bg-pending-dot' },
  approved: { box: 'bg-approved-bg text-approved', dot: 'bg-approved-dot' },
  rejected: { box: 'bg-rejected-bg text-rejected', dot: 'bg-rejected-dot' },
  maintenance: { box: 'bg-rejected-bg text-rejected', dot: 'bg-rejected-dot' },
  cancelled: { box: 'bg-cancelled-bg text-cancelled', dot: 'bg-cancelled-dot' },
  info: { box: 'bg-brand-soft text-brand-strong', dot: 'bg-brand' },
};
export const toneDot = (t: Tone) => toneClass[t].dot;
export const toneBox = (t: Tone) => toneClass[t].box;

export function Badge({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium leading-none', toneClass[tone].box, className)}>
      <span className={clsx('size-1.5 rounded-full', toneClass[tone].dot)} aria-hidden />
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ States
export function Spinner({ label = 'טוען…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-10 text-ink-soft">
      <Loader2 className="size-5 animate-spin text-brand" aria-hidden />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {icon && <div className="mb-3 text-sky">{icon}</div>}
      <p className="font-medium text-ink">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-ink-soft">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'לא הצלחנו לטעון את הנתונים.';
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rejected/20 bg-rejected-bg px-4 py-3 text-[15px] text-rejected">
      <span>{msg}</span>
      {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>נסו שוב</Button>}
    </div>
  );
}

export function Notice({ tone = 'info', icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={clsx('flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[15px] leading-relaxed', toneClass[tone].box, className)}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** שורת "תווית: ערך" בפרטי הזמנה */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
      <dt className="shrink-0 text-sm text-ink-soft sm:w-44">{label}</dt>
      <dd className="min-w-0 break-words text-[15px] text-ink">{children}</dd>
    </div>
  );
}

// ------------------------------------------------------------------- Modal
// בטלפון: גיליון שעולה מלמטה. במחשב: חלונית במרכז.
export function Modal({ open, onOpenChange, title, description, children, footer, wide }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay fixed inset-0 z-50 bg-ink/35" />
        <Dialog.Content
          dir="rtl"
          className={clsx(
            'modal-content fixed z-50 flex max-h-[92dvh] w-full flex-col bg-surface shadow-float outline-none',
            'inset-x-0 bottom-0 rounded-t-3xl',
            'sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl',
            wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
          )}
        >
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden />
          <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
            <div className="min-w-0">
              <Dialog.Title className="text-lg font-semibold text-ink">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="mt-0.5 text-sm text-ink-soft">{description}</Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">{title}</Dialog.Description>
              )}
            </div>
            <Dialog.Close className="-me-2 -mt-1 grid size-10 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-cloud" aria-label="סגירה">
              <X className="size-5" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">{children}</div>
          {footer && (
            <div className="flex flex-wrap-reverse gap-2 border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl bg-cloud p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            'min-h-10 min-w-11 rounded-lg px-3.5 text-sm font-medium transition-[background-color,color] duration-150',
            value === o.value ? 'bg-white text-ink shadow-sm' : 'text-ink-soft hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
