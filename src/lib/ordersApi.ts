import { SUPABASE_KEY, SUPABASE_URL } from './cloud'

/*
 * Orders in the cloud (SaaS). Guests and kitchen screens don't sign in: they call these checked
 * database functions with a plain fetch (no Supabase library, so the guest page stays small).
 * Prices and dish names are taken from the restaurant's published menu on the server.
 */

export type CloudOrderStatus = 'new' | 'accepted' | 'ready' | 'served' | 'rejected'

export interface CloudOrderLine {
  id: string
  name: string
  qty: number
  price: number
  note: string
}

export interface CloudOrder {
  id: string
  number: number
  table: string
  items: CloudOrderLine[]
  total: number
  note: string
  status: CloudOrderStatus
  created_at: string
  updated_at: string
  /** Only in the answer to the guest who placed it */
  token?: string
}

export const OPEN_ORDER: CloudOrderStatus[] = ['new', 'accepted', 'ready']

/** Error codes the database functions raise. */
export type OrderErrorCode = 'not_found' | 'ordering_off' | 'no_table' | 'bad_items' | 'busy' | 'too_many' | 'unknown_item' | 'sold_out' | 'bad_qty' | 'bad_key' | 'bad_status' | 'network'

export class OrderApiError extends Error {
  readonly code: OrderErrorCode
  constructor(code: OrderErrorCode) {
    super(code)
    this.code = code
  }
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      cache: 'no-store',
    })
  } catch {
    throw new OrderApiError('network')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = (body as { message?: string } | null)?.message ?? ''
    throw new OrderApiError((/^[a-z_]+$/.test(msg) ? msg : 'network') as OrderErrorCode)
  }
  return body as T
}

export const placeOrder = (slug: string, table: string, items: { id: string; qty: number; note?: string }[], note: string) =>
  rpc<CloudOrder>('place_order', { p_slug: slug, p_table: table, p_items: items, p_note: note })

export const orderStatus = (id: string, token: string) => rpc<CloudOrder | null>('order_status', { p_id: id, p_token: token })

export const kitchenOrders = (slug: string, key: string, since: string | null) =>
  rpc<{ now: string; orders: CloudOrder[] }>('kitchen_orders', { p_slug: slug, p_key: key, p_since: since })

export const kitchenUpdate = (slug: string, key: string, id: string, status: CloudOrderStatus) =>
  rpc<CloudOrder>('kitchen_update', { p_slug: slug, p_key: key, p_id: id, p_status: status })

/** The link a kitchen phone or tablet opens (no login; the key is the secret). */
export function kitchenLink(slug: string, key: string): string {
  const u = new URL(`${import.meta.env.BASE_URL}kitchen/`, window.location.origin)
  u.searchParams.set('r', slug)
  u.hash = `k=${key}`
  return u.href
}
