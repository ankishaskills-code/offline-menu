import type { ButtonHTMLAttributes, InputHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { useEffect, type ReactNode } from 'react'

/** Small form building blocks for the Admin panel (large touch targets for tablets). */

export function Page({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-4 border-b border-ink-700 px-8 py-5">
        <h1 className="flex-1 text-2xl font-semibold">{title}</h1>
        {actions}
      </header>
      <div className="scroll-y flex-1 px-8 py-6">{children}</div>
    </div>
  )
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mb-6 rounded-2xl bg-ink-800 p-6">
      <h2 className="text-lg font-semibold">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-cream/90">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-chili">{error}</span>}
    </label>
  )
}

const inputCls = 'w-full rounded-xl border border-ink-600 bg-ink-900 px-4 py-3 text-base text-cream outline-none placeholder:text-muted/60 focus:border-gold'

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputCls} ${props.className ?? ''}`} />
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={`${inputCls} resize-none ${props.className ?? ''}`} />
}

export function Select({ value, onChange, options, testId }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; testId?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} data-testid={testId}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

/** English + Hindi side by side, for any text the customer sees. */
export function Bilingual({ label, en, hi, onEn, onHi, multiline, required, testId, placeholderHi, max }: {
  label: string; max?: number; en: string; hi: string; onEn: (v: string) => void; onHi: (v: string) => void; multiline?: boolean; required?: boolean; testId?: string; placeholderHi?: string
}) {
  const C = multiline ? TextArea : TextInput
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field label={`${label} (English)${required ? ' *' : ''}`}>
        <C value={en} maxLength={max} onChange={(e: { target: { value: string } }) => onEn(e.target.value)} data-testid={testId ? `${testId}-en` : undefined} />
      </Field>
      <Field label={`${label} (हिंदी)`} hint="Optional. English is shown if empty.">
        <C value={hi} maxLength={max} lang="hi" placeholder={placeholderHi} onChange={(e: { target: { value: string } }) => onHi(e.target.value)} data-testid={testId ? `${testId}-hi` : undefined} />
      </Field>
    </div>
  )
}

export function Toggle({ checked, onChange, label, hint, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; testId?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-6 py-1 text-left" role="switch" aria-checked={checked} data-testid={testId}>
      <span>
        <span className="block text-base">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <Switch on={checked} />
    </button>
  )
}

export function Switch({ on }: { on: boolean }) {
  return (
    <span className={`relative inline-flex h-8 w-14 shrink-0 rounded-full transition-colors ${on ? 'bg-veg' : 'bg-ink-600'}`}>
      <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-7' : 'translate-x-1'}`} />
    </span>
  )
}

export function Button({ kind = 'primary', children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'secondary' | 'danger' | 'ghost' }) {
  const styles = {
    primary: 'bg-gold text-ink-950',
    secondary: 'bg-ink-700 text-cream',
    danger: 'bg-chili text-white',
    ghost: 'text-cream/80',
  }[kind]
  return (
    <button type="button" {...rest} className={`rounded-xl px-5 py-3 text-base font-semibold transition-opacity disabled:opacity-40 ${styles} ${className}`}>
      {children}
    </button>
  )
}

export function Segmented<T extends string | number>({ value, options, onChange, testId }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testId?: string }) {
  return (
    <div className="inline-flex flex-wrap rounded-xl bg-ink-900 p-1" data-testid={testId}>
      {options.map((o) => (
        <button
          type="button"
          key={String(o.value)}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-4 py-2.5 text-sm font-medium ${value === o.value ? 'bg-cream text-ink-950' : 'text-cream/80'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Confirmation dialog. Nothing destructive happens without it. */
export function Confirm({ title, message, confirmLabel = 'Delete', danger = true, onConfirm, onCancel }: {
  title: string; message: string; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onCancel: () => void
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onCancel])
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-6" onClick={onCancel} data-testid="confirm">
      <div className="w-full max-w-md rounded-2xl bg-ink-800 p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-xl font-semibold">{title}</h3>
        <p className="mt-2 text-muted">{message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <Button kind="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button kind={danger ? 'danger' : 'primary'} onClick={onConfirm} data-testid="confirm-ok">
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

export function Toast({ message, kind = 'ok' }: { message: string; kind?: 'ok' | 'error' }) {
  return (
    <div className={`fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-full px-6 py-3 text-sm font-semibold shadow-xl animate-fade-in ${kind === 'ok' ? 'bg-veg text-white' : 'bg-chili text-white'}`} data-testid="toast">
      {message}
    </div>
  )
}

/** Rupees field that stores paise (minor units) as an integer. */
export function priceToMinor(text: string): number | null {
  const t = text.replace(/,/g, '').trim()
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  return Math.round(parseFloat(t) * 100)
}
export const minorToPrice = (m: number) => (m % 100 === 0 ? String(m / 100) : (m / 100).toFixed(2))
