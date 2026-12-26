import type { RestaurantRow } from './api'

/*
 * Plan status of a restaurant, shared by the owner's Account tab and Super Admin.
 * Nothing switches off by itself when a plan ends: the owner sees a reminder and the platform
 * admin decides when to pause the menu.
 */

export interface Plan {
  id: string
  name: string
  price_minor: number
  months: number
  includes_3d: boolean
  is_active: boolean
  sort: number
}

export interface Payment {
  id: string
  restaurant_id: string
  plan_id: string | null
  amount_minor: number
  method: 'upi' | 'cash' | 'bank' | 'other'
  reference: string
  note: string
  period_start: string
  period_end: string
  created_at: string
}

export interface PlatformSettings {
  upi_id: string
  payee_name: string
  whatsapp: string
}

export type PlanState = 'trial' | 'paid' | 'due_soon' | 'expired' | 'paused'

export interface PlanStatus {
  state: PlanState
  /** When the trial or the paid period ends */
  until: Date
  /** Whole days left (negative after the end) */
  days: number
}

type StatusFields = Pick<RestaurantRow, 'plan' | 'is_active' | 'trial_ends_at' | 'paid_until'>

const DAY = 86400000
export const DUE_SOON_DAYS = 7

export function planStatus(r: StatusFields, now = Date.now()): PlanStatus {
  const paid = r.paid_until ? Date.parse(r.paid_until) : 0
  const trial = Date.parse(r.trial_ends_at)
  const end = paid > 0 ? Math.max(paid, r.plan === 'trial' ? trial : 0) : trial
  const days = Math.ceil((end - now) / DAY)
  const until = new Date(end)
  if (!r.is_active) return { state: 'paused', until, days }
  if (end <= now) return { state: 'expired', until, days }
  if (paid > now && end === paid) return { state: days <= DUE_SOON_DAYS ? 'due_soon' : 'paid', until, days }
  return { state: 'trial', until, days }
}

export const STATE_LABEL: Record<PlanState, string> = {
  trial: 'Free trial',
  paid: 'Paid',
  due_soon: 'Renew soon',
  expired: 'Expired',
  paused: 'Paused',
}

export const STATE_COLOR: Record<PlanState, string> = {
  trial: '#c8a96a',
  paid: '#2e9e4f',
  due_soon: '#e0a100',
  expired: '#e2553f',
  paused: '#7d8a7f',
}

export const rupees = (minor: number) => `₹${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

export const shortDate = (d: Date | string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

export const planPeriod = (p: Pick<Plan, 'months'>) => (p.months === 1 ? 'month' : p.months === 12 ? 'year' : `${p.months} months`)

/** UPI payment link: opens GPay / PhonePe / Paytm with the amount filled in (also used for the QR). */
export function upiLink(s: PlatformSettings, amountMinor: number, note: string): string {
  const q = new URLSearchParams({ pa: s.upi_id.trim(), pn: s.payee_name.trim() || 'Menu3D', am: (amountMinor / 100).toFixed(2), cu: 'INR', tn: note.slice(0, 50) })
  return `upi://pay?${q.toString().replace(/\+/g, '%20')}`
}

/** WhatsApp chat with the platform owner, message filled in. */
export function whatsappLink(phone: string, text: string): string {
  const digits = phone.replace(/\D/g, '')
  const full = digits.length === 10 ? `91${digits}` : digits
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`
}

/** Groups payments by month (YYYY-MM) for the income summary. */
export function incomeByMonth(payments: Pick<Payment, 'amount_minor' | 'created_at'>[]): { month: string; total: number; count: number }[] {
  const map = new Map<string, { total: number; count: number }>()
  for (const p of payments) {
    const d = new Date(p.created_at)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const m = map.get(key) ?? { total: 0, count: 0 }
    m.total += p.amount_minor
    m.count++
    map.set(key, m)
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, v]) => ({ month, ...v }))
}
