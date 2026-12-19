import type { Database } from '../data/database'
import { saveSetting, type Settings } from '../data/settings'
import { lan, LanError } from '../native/lan'
import { listOrders, updateOrder, type Order, type OrderStatus } from './orders'
import { PROTOCOL_VERSION, type OrderPayload, type Reply } from './protocol'

/** Table tablet: sends orders to the kitchen and follows their progress. */

type Send = (host: string, body: string) => Promise<string>
const defaultSend: Send = (host, body) => lan.send(host, body)

export class KitchenLinkError extends Error {
  readonly reason: 'not_paired' | 'unreachable' | 'bad_key' | 'rejected'
  constructor(reason: KitchenLinkError['reason'], message: string) {
    super(message)
    this.reason = reason
  }
}

async function call(host: string, key: string, payload: object, send: Send): Promise<Reply> {
  let text: string
  try {
    text = await send(host, JSON.stringify({ v: PROTOCOL_VERSION, key, ...payload }))
  } catch (err) {
    throw new KitchenLinkError('unreachable', err instanceof LanError ? err.message : 'The kitchen tablet cannot be reached.')
  }
  const r = JSON.parse(text) as Reply
  if (!r.ok && r.error === 'bad_key') throw new KitchenLinkError('bad_key', 'The pairing key is wrong. Pair this tablet with the kitchen again.')
  if (!r.ok) throw new KitchenLinkError('rejected', `The kitchen refused the message (${r.error}).`)
  return r
}

/** Checks a kitchen address + key (used when pairing). */
export async function pingKitchen(host: string, key: string, send: Send = defaultSend) {
  const r = await call(host, key, { type: 'ping' }, send)
  if (!('kitchenId' in r)) throw new KitchenLinkError('rejected', 'Unexpected answer from the kitchen.')
  return r
}

/**
 * The kitchen's address can change (the router gives out new ones). If it can't be reached,
 * look for the paired kitchen on the network and remember its new address.
 */
async function withRediscovery<T>(db: Database, s: Settings, fn: (host: string) => Promise<T>): Promise<T> {
  try {
    return await fn(s['lan.kitchenHost'])
  } catch (err) {
    if (!(err instanceof KitchenLinkError) || err.reason !== 'unreachable' || !s['lan.kitchenId']) throw err
    const found = (await lan.discover().catch(() => [])).find((k) => k.info.kitchenId === s['lan.kitchenId'])
    if (!found || found.host === s['lan.kitchenHost']) throw err
    await saveSetting(db, 'lan.kitchenHost', found.host)
    s['lan.kitchenHost'] = found.host
    return fn(found.host)
  }
}

export function toPayload(o: Order): OrderPayload {
  return {
    id: o.id, tableLabel: o.tableLabel, deviceId: o.deviceId, note: o.note, currencySymbol: o.currencySymbol, createdAt: o.createdAt,
    lines: o.lines.map((l) => ({ itemId: l.itemId, name: l.name, priceMinor: l.priceMinor, qty: l.qty, note: l.note })),
  }
}

/** Sends one order. On failure the order stays "sending" with the reason, and is retried later. */
export async function sendOrder(db: Database, s: Settings, o: Order, send: Send = defaultSend): Promise<boolean> {
  if (!s['lan.kitchenHost'] || !s['lan.kitchenKey']) {
    await updateOrder(db, o.id, { status: 'sending', lastError: 'This tablet is not paired with a kitchen tablet.' })
    return false
  }
  try {
    const r = await withRediscovery(db, s, (host) => call(host, s['lan.kitchenKey'], { type: 'order', order: toPayload(o) }, send))
    if (!('kitchenNo' in r)) throw new KitchenLinkError('rejected', 'Unexpected answer from the kitchen.')
    await updateOrder(db, o.id, { status: r.status as OrderStatus, kitchenNo: r.kitchenNo, lastError: '', sentAt: new Date().toISOString() })
    return true
  } catch (err) {
    await updateOrder(db, o.id, { status: 'sending', lastError: err instanceof Error ? err.message : String(err) })
    return false
  }
}

/**
 * One round of background work: retry unsent orders, then ask the kitchen how the
 * sent ones are doing. Returns true if anything changed.
 */
export async function syncWithKitchen(db: Database, s: Settings, send: Send = defaultSend): Promise<boolean> {
  let changed = false
  const since = new Date(Date.now() - 12 * 3_600_000).toISOString()
  for (const o of await listOrders(db, { side: 'table', statuses: ['sending'], since })) {
    changed = (await sendOrder(db, s, o, send)) || changed
  }
  const following = await listOrders(db, { side: 'table', statuses: ['sent', 'preparing', 'ready'], since })
  if (!following.length || !s['lan.kitchenHost']) return changed
  try {
    const r = await withRediscovery(db, s, (host) => call(host, s['lan.kitchenKey'], { type: 'status', ids: following.map((o) => o.id) }, send))
    if ('statuses' in r) {
      for (const o of following) {
        const k = r.statuses[o.id]
        if (k && k.status !== o.status) {
          await updateOrder(db, o.id, { status: k.status as OrderStatus })
          changed = true
        }
      }
    }
  } catch {
    // kitchen not reachable right now; try again next round
  }
  return changed
}
