import type { Database, Tx } from '../data/database'
import { nowIso, uuid } from '../lib/util'

export type OrderStatus = 'awaiting_staff' | 'confirmed' | 'sending' | 'sent' | 'preparing' | 'ready' | 'served' | 'cancelled'
export type OrderSide = 'table' | 'kitchen'

export interface OrderLine {
  itemId: string | null
  name: string
  priceMinor: number
  qty: number
  note: string
}

export interface Order {
  id: string
  side: OrderSide
  orderNo: number
  kitchenNo: number | null
  tableLabel: string
  deviceId: string
  visitId: string
  status: OrderStatus
  note: string
  subtotalMinor: number
  currencySymbol: string
  lastError: string
  createdAt: string
  updatedAt: string
  confirmedAt: string | null
  sentAt: string | null
  lines: OrderLine[]
}

export class OrderError extends Error {}

export interface CartLine {
  itemId: string
  qty: number
  note: string
}

export const MAX_QTY = 20
export const MAX_LINES = 60

/** Statuses that are still "in progress" for the guests. */
export const OPEN_STATUSES: OrderStatus[] = ['awaiting_staff', 'confirmed', 'sending', 'sent', 'preparing', 'ready']

const nextNo = async (tx: Tx, side: OrderSide, col: 'order_no' | 'kitchen_no') => {
  // Numbers restart every day, like paper order slips
  const today = new Date().toISOString().slice(0, 10)
  const r = await tx.get<{ m: number | null }>(`SELECT MAX(${col}) AS m FROM orders WHERE side = ? AND substr(created_at, 1, 10) = ?`, [side, today])
  return Number(r?.m ?? 0) + 1
}

/**
 * Turns the guests' cart into an order on this (table) tablet. Names and prices are copied
 * from the menu now, so later menu edits don't change an order already placed.
 */
export async function createTableOrder(
  db: Database,
  input: { lines: CartLine[]; note: string; tableLabel: string; deviceId: string; visitId: string; currencySymbol: string; status: 'awaiting_staff' | 'sending' },
): Promise<Order> {
  const lines = input.lines.filter((l) => l.qty > 0)
  if (!lines.length) throw new OrderError('The order is empty.')
  if (lines.length > MAX_LINES) throw new OrderError('Too many dishes in one order.')
  const id = uuid()
  const now = nowIso()
  await db.transaction(async (tx) => {
    let subtotal = 0
    const rows: OrderLine[] = []
    for (const l of lines) {
      if (!Number.isInteger(l.qty) || l.qty < 1 || l.qty > MAX_QTY) throw new OrderError(`Quantity must be between 1 and ${MAX_QTY}.`)
      const it = await tx.get<{ name: string; price_minor: number; is_available: number; is_active: number }>(
        'SELECT name, price_minor, is_available, is_active FROM items WHERE id = ?',
        [l.itemId],
      )
      if (!it || !Number(it.is_active)) throw new OrderError('A dish in the order is no longer on the menu.')
      if (!Number(it.is_available)) throw new OrderError(`${it.name} is not available right now.`)
      rows.push({ itemId: l.itemId, name: it.name, priceMinor: Number(it.price_minor), qty: l.qty, note: l.note.trim().slice(0, 120) })
      subtotal += Number(it.price_minor) * l.qty
    }
    const no = await nextNo(tx, 'table', 'order_no')
    await tx.run(
      `INSERT INTO orders (id, side, order_no, table_label, device_id, visit_id, status, note, subtotal_minor, currency_symbol, created_at, updated_at)
       VALUES (?, 'table', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, no, input.tableLabel, input.deviceId, input.visitId, input.status, input.note.trim().slice(0, 200), subtotal, input.currencySymbol, now, now],
    )
    await insertLines(tx, id, rows)
  })
  return (await getOrder(db, id))!
}

async function insertLines(tx: Tx, orderId: string, lines: OrderLine[]) {
  for (const [k, l] of lines.entries()) {
    await tx.run('INSERT INTO order_items (order_id, item_id, name_snapshot, price_minor_snapshot, qty, note, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      orderId, l.itemId, l.name, l.priceMinor, l.qty, l.note, k,
    ])
  }
}

/** Kitchen side: stores an order that arrived from a table. Safe to call twice with the same order. */
export async function receiveKitchenOrder(
  db: Database,
  o: { id: string; tableLabel: string; deviceId: string; note: string; currencySymbol: string; createdAt: string; lines: OrderLine[] },
): Promise<{ kitchenNo: number; status: OrderStatus; isNew: boolean }> {
  return db.transaction(async (tx) => {
    const existing = await tx.get<{ kitchen_no: number; status: OrderStatus }>("SELECT kitchen_no, status FROM orders WHERE id = ? AND side = 'kitchen'", [o.id])
    if (existing) return { kitchenNo: Number(existing.kitchen_no), status: existing.status, isNew: false }
    const no = await nextNo(tx, 'kitchen', 'kitchen_no')
    const now = nowIso()
    const subtotal = o.lines.reduce((s, l) => s + l.priceMinor * l.qty, 0)
    await tx.run(
      `INSERT INTO orders (id, side, order_no, kitchen_no, table_label, device_id, status, note, subtotal_minor, currency_symbol, created_at, updated_at, sent_at)
       VALUES (?, 'kitchen', ?, ?, ?, ?, 'sent', ?, ?, ?, ?, ?, ?)`,
      [o.id, no, no, o.tableLabel, o.deviceId, o.note, subtotal, o.currencySymbol, now, now, now],
    )
    await insertLines(tx, o.id, o.lines)
    return { kitchenNo: no, status: 'sent' as OrderStatus, isNew: true }
  })
}

export async function updateOrder(
  db: Database,
  id: string,
  patch: Partial<{ status: OrderStatus; kitchenNo: number | null; lastError: string; confirmedAt: string; sentAt: string }>,
): Promise<void> {
  const cols: string[] = []
  const vals: (string | number | null)[] = []
  const set = (c: string, v: string | number | null | undefined) => {
    if (v === undefined) return
    cols.push(`${c} = ?`)
    vals.push(v)
  }
  set('status', patch.status)
  set('kitchen_no', patch.kitchenNo)
  set('last_error', patch.lastError)
  set('confirmed_at', patch.confirmedAt)
  set('sent_at', patch.sentAt)
  if (!cols.length) return
  await db.transaction((tx) => tx.run(`UPDATE orders SET ${cols.join(', ')}, updated_at = ? WHERE id = ?`, [...vals, nowIso(), id]))
}

export async function deleteOrder(db: Database, id: string) {
  await db.transaction((tx) => tx.run('DELETE FROM orders WHERE id = ?', [id]))
}

type Row = Record<string, unknown>
const toOrder = (r: Row, lines: OrderLine[]): Order => ({
  id: String(r.id), side: r.side as OrderSide, orderNo: Number(r.order_no), kitchenNo: r.kitchen_no == null ? null : Number(r.kitchen_no),
  tableLabel: String(r.table_label), deviceId: String(r.device_id), visitId: String(r.visit_id), status: r.status as OrderStatus,
  note: String(r.note), subtotalMinor: Number(r.subtotal_minor), currencySymbol: String(r.currency_symbol), lastError: String(r.last_error),
  createdAt: String(r.created_at), updatedAt: String(r.updated_at), confirmedAt: (r.confirmed_at as string) ?? null, sentAt: (r.sent_at as string) ?? null, lines,
})

export async function listOrders(db: Database, where: { side: OrderSide; statuses?: OrderStatus[]; visitId?: string; since?: string; ids?: string[] }): Promise<Order[]> {
  const conds = ['side = ?']
  const params: string[] = [where.side]
  if (where.statuses?.length) {
    conds.push(`status IN (${where.statuses.map(() => '?').join(',')})`)
    params.push(...where.statuses)
  }
  if (where.visitId !== undefined) {
    conds.push('visit_id = ?')
    params.push(where.visitId)
  }
  if (where.since) {
    conds.push('created_at >= ?')
    params.push(where.since)
  }
  if (where.ids) {
    if (!where.ids.length) return []
    conds.push(`id IN (${where.ids.map(() => '?').join(',')})`)
    params.push(...where.ids)
  }
  const rows = await db.query<Row>(`SELECT * FROM orders WHERE ${conds.join(' AND ')} ORDER BY created_at`, params)
  if (!rows.length) return []
  const items = await db.query<Row>(
    `SELECT * FROM order_items WHERE order_id IN (${rows.map(() => '?').join(',')}) ORDER BY order_id, sort_order`,
    rows.map((r) => String(r.id)),
  )
  const byOrder = new Map<string, OrderLine[]>()
  for (const i of items) {
    const list = byOrder.get(String(i.order_id)) ?? []
    list.push({ itemId: (i.item_id as string) ?? null, name: String(i.name_snapshot), priceMinor: Number(i.price_minor_snapshot), qty: Number(i.qty), note: String(i.note) })
    byOrder.set(String(i.order_id), list)
  }
  return rows.map((r) => toOrder(r, byOrder.get(String(r.id)) ?? []))
}

export async function getOrder(db: Database, id: string): Promise<Order | undefined> {
  const r = await db.get<{ side: OrderSide }>('SELECT side FROM orders WHERE id = ?', [id])
  if (!r) return undefined
  return (await listOrders(db, { side: r.side, ids: [id] }))[0]
}

/** Old orders are removed after 30 days so the tablet doesn't fill up. */
export async function pruneOrders(db: Database, days = 30) {
  const cutoff = new Date(Date.now() - days * 86_400_000).toISOString()
  await db.transaction((tx) => tx.run('DELETE FROM orders WHERE created_at < ?', [cutoff]))
}
