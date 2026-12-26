import { sb } from '../owner/api'
import type { Payment, Plan, PlatformSettings } from '../owner/plan'

/** Super Admin (platform owner) calls. The database refuses them for anyone else. */

export interface AdminRestaurant {
  id: string
  slug: string
  name: string
  plan: string
  is_active: boolean
  paused_reason: string
  allow_3d: boolean
  trial_ends_at: string
  paid_until: string | null
  published_at: string | null
  created_at: string
  owner_email: string | null
  items: number
  last_payment: { amount: number; at: string } | null
  paid_total: number
}

const fail = (what: string, err: { message: string } | null) => {
  if (err) throw new Error(`${what}: ${err.message}`)
}

export async function adminRestaurants(): Promise<AdminRestaurant[]> {
  const { data, error } = await sb.rpc('admin_restaurants')
  fail('Could not load restaurants', error)
  return (data ?? []) as AdminRestaurant[]
}

export async function allPlans(): Promise<Plan[]> {
  const { data, error } = await sb.from('plans').select('*').order('sort')
  fail('Could not load plans', error)
  return (data ?? []) as Plan[]
}

export async function savePlan(p: Plan, isNew: boolean): Promise<void> {
  const row = { id: p.id, name: p.name, price_minor: p.price_minor, months: p.months, includes_3d: p.includes_3d, is_active: p.is_active, sort: p.sort }
  const { error } = isNew ? await sb.from('plans').insert(row) : await sb.from('plans').update(row).eq('id', p.id)
  fail('Could not save the plan', error)
}

export async function allPayments(): Promise<Payment[]> {
  const { data, error } = await sb.from('payments').select('*').order('created_at', { ascending: false }).limit(500)
  fail('Could not load payments', error)
  return (data ?? []) as Payment[]
}

export async function recordPayment(a: { restaurant: string; plan: string; amount: number; method: Payment['method']; reference: string; note: string }) {
  const { data, error } = await sb.rpc('admin_record_payment', {
    p_restaurant: a.restaurant, p_plan: a.plan, p_amount: a.amount, p_method: a.method, p_reference: a.reference, p_note: a.note,
  })
  fail('Could not record the payment', error)
  return data as { id: string; period_start: string; period_end: string }
}

export async function deletePayment(id: string): Promise<void> {
  const { error } = await sb.rpc('admin_delete_payment', { p_payment: id })
  fail('Could not delete the payment', error)
}

export async function updateRestaurant(id: string, patch: Partial<Pick<AdminRestaurant, 'is_active' | 'paused_reason' | 'allow_3d' | 'trial_ends_at' | 'plan'>>) {
  const { error } = await sb.rpc('admin_update_restaurant', { p_restaurant: id, p_patch: patch })
  fail('Could not change the restaurant', error)
}

/**
 * Pause: the menu goes offline for guests (its published file is moved aside) and the owner
 * cannot publish. Resume puts the same file back, so nothing has to be published again.
 */
export async function pauseRestaurant(r: AdminRestaurant, reason: string): Promise<void> {
  await updateRestaurant(r.id, { is_active: false, paused_reason: reason })
  const { error } = await sb.storage.from('menu').move(`published/${r.slug}/menu.json`, `paused/${r.slug}/menu.json`)
  // A menu that was never published has no file to move
  if (error && !/not.?found|does not exist/i.test(error.message)) throw new Error(`Paused, but the menu is still visible: ${error.message}`)
}

export async function resumeRestaurant(r: AdminRestaurant): Promise<void> {
  const { error } = await sb.storage.from('menu').move(`paused/${r.slug}/menu.json`, `published/${r.slug}/menu.json`)
  if (error && !/not.?found|does not exist/i.test(error.message)) throw new Error(`Could not put the menu back: ${error.message}`)
  await updateRestaurant(r.id, { is_active: true, paused_reason: '' })
}

export async function loadSettings(): Promise<PlatformSettings> {
  const { data, error } = await sb.from('platform_settings').select('upi_id, payee_name, whatsapp').eq('id', 1).single()
  fail('Could not load settings', error)
  return data as PlatformSettings
}

export async function saveSettings(s: PlatformSettings): Promise<void> {
  const { error } = await sb.from('platform_settings').update({ ...s, updated_at: new Date().toISOString() }).eq('id', 1)
  fail('Could not save settings', error)
}
