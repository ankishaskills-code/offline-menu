import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { Database } from '../data/database'
import { createSqlJsDriver } from '../data/drivers/sqljsDriver'
import { prepareDatabase } from '../data/db'
import { loadSettings, saveSetting, type Settings } from '../data/settings'
import { setItemFlags } from '../data/repos/adminRepo'
import { setPin, staffPin } from '../data/auth'
import { createTableOrder, getOrder, listOrders, OrderError, pruneOrders, updateOrder } from './orders'
import { makeKitchenHandler } from './kitchen'
import { makePairingKey, sameKey } from './protocol'
import { pingKitchen, sendOrder, syncWithKitchen } from './tableSync'

const newDb = async () => {
  const db = new Database(createSqlJsDriver(await initSqlJs(), null))
  await prepareDatabase(db)
  return db
}

let table: Database
let kitchen: Database
let key: string
let newOrders: string[]
let handler: ReturnType<typeof makeKitchenHandler>
let reachable: boolean
const send = async (host: string, body: string) => {
  if (!reachable || host !== '10.0.0.9') throw new Error('unreachable')
  return handler(body, '10.0.0.5')
}

beforeEach(async () => {
  table = await newDb()
  kitchen = await newDb()
  key = makePairingKey()
  newOrders = []
  reachable = true
  handler = makeKitchenHandler(kitchen, { key: () => key, kitchenId: () => 'kitchen-1', name: () => 'Main kitchen', onNewOrder: (id) => newOrders.push(id) })
  await saveSetting(table, 'lan.kitchenHost', '10.0.0.9')
  await saveSetting(table, 'lan.kitchenKey', key.toLowerCase()) // typed in lower case still works
  await saveSetting(table, 'device.tableLabel', 'T4')
})

const order = (status: 'awaiting_staff' | 'sending' = 'sending', lines = [{ itemId: 'itm-masala-dosa', qty: 2, note: 'less spicy' }, { itemId: 'itm-masala-chai', qty: 1, note: '' }]) =>
  createTableOrder(table, { lines, note: 'Window seat', tableLabel: 'T4', deviceId: 'tab-4', visitId: 'v1', currencySymbol: '₹', status })

describe('orders on the table tablet', () => {
  it('copies names and prices from the menu and adds them up', async () => {
    const o = await order()
    expect(o.lines.map((l) => [l.name, l.qty, l.priceMinor])).toEqual([['Masala Dosa', 2, 24900], ['Masala Chai', 1, expect.any(Number)]])
    expect(o.subtotalMinor).toBe(2 * 24900 + o.lines[1].priceMinor)
    expect(o.orderNo).toBe(1)
    expect((await order()).orderNo).toBe(2)
  })

  it('removes orders older than 30 days, with their lines', async () => {
    const old = await order()
    const recent = await order()
    await table.transaction((tx) => tx.run("UPDATE orders SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?", [old.id]))
    await pruneOrders(table)
    expect(await getOrder(table, old.id)).toBeUndefined()
    expect(await getOrder(table, recent.id)).toBeDefined()
    expect(await table.query('SELECT id FROM order_items WHERE order_id = ?', [old.id])).toEqual([])
  })

  it('refuses sold-out dishes, empty orders and silly quantities', async () => {
    await setItemFlags(table, 'itm-masala-dosa', { isAvailable: false })
    await expect(order()).rejects.toThrow(/not available/)
    await expect(order('sending', [])).rejects.toThrow(OrderError)
    await expect(order('sending', [{ itemId: 'itm-masala-chai', qty: 500, note: '' }])).rejects.toThrow(/Quantity/)
  })
})

describe('table ↔ kitchen over Wi-Fi', () => {
  it('pairing checks the key', async () => {
    expect(await pingKitchen('10.0.0.9', key, send)).toMatchObject({ ok: true, kitchenId: 'kitchen-1', name: 'Main kitchen' })
    await expect(pingKitchen('10.0.0.9', 'AAAA-BBBB', send)).rejects.toMatchObject({ reason: 'bad_key' })
    expect(sameKey('k7pq 9xma', 'K7PQ-9XMA')).toBe(true)
  })

  it('an order reaches the kitchen once, with a kitchen ticket number, and status flows back', async () => {
    const s = await loadSettings(table)
    const o = await order()
    expect(await sendOrder(table, s, o, send)).toBe(true)
    // Sent twice (e.g. the answer got lost): still one order in the kitchen
    await sendOrder(table, s, (await getOrder(table, o.id))!, send)
    const inKitchen = await listOrders(kitchen, { side: 'kitchen' })
    expect(inKitchen).toHaveLength(1)
    expect(newOrders).toEqual([o.id])
    expect(inKitchen[0]).toMatchObject({ tableLabel: 'T4', kitchenNo: 1, status: 'sent', note: 'Window seat' })
    expect(inKitchen[0].lines[0]).toMatchObject({ name: 'Masala Dosa', qty: 2, note: 'less spicy' })
    expect((await getOrder(table, o.id))!).toMatchObject({ status: 'sent', kitchenNo: 1 })

    await updateOrder(kitchen, o.id, { status: 'ready' })
    expect(await syncWithKitchen(table, s, send)).toBe(true)
    expect((await getOrder(table, o.id))!.status).toBe('ready')
  })

  it('when the kitchen is off, the order waits and goes out on the next round', async () => {
    const s = await loadSettings(table)
    reachable = false
    const o = await order()
    expect(await sendOrder(table, s, o, send)).toBe(false)
    expect((await getOrder(table, o.id))!).toMatchObject({ status: 'sending', lastError: expect.stringMatching(/reached/) })
    reachable = true
    await syncWithKitchen(table, s, send)
    expect((await getOrder(table, o.id))!.status).toBe('sent')
  })

  it('a wrong key is reported and repeated wrong keys are ignored', async () => {
    await saveSetting(table, 'lan.kitchenKey', 'WRONG-KEY1')
    const s: Settings = await loadSettings(table)
    const o = await order()
    await sendOrder(table, s, o, send)
    expect((await getOrder(table, o.id))!.lastError).toMatch(/pairing key/i)
    expect(await listOrders(kitchen, { side: 'kitchen' })).toHaveLength(0)
    for (let k = 0; k < 12; k++) await handler(JSON.stringify({ v: 1, key: 'nope', type: 'ping' }), '10.0.0.66')
    expect(JSON.parse(await handler(JSON.stringify({ v: 1, key, type: 'ping' }), '10.0.0.66'))).toMatchObject({ ok: false, error: 'busy' })
  })

  it('rejects malformed messages', async () => {
    expect(JSON.parse(await handler('not json', 'x'))).toMatchObject({ error: 'bad_request' })
    const bad = { v: 1, key, type: 'order', order: { id: 'x', lines: [] } }
    expect(JSON.parse(await handler(JSON.stringify(bad), 'x'))).toMatchObject({ error: 'bad_request' })
  })
})

describe('waiter PIN', () => {
  it('uses the Admin PIN until a waiter PIN is set, then only the waiter PIN', async () => {
    await setPin(table, '2580')
    expect((await staffPin.verify(table, '2580')).ok).toBe(true)
    await staffPin.set(table, '1357')
    expect((await staffPin.verify(table, '1357')).ok).toBe(true)
    expect((await staffPin.verify(table, '2580')).ok).toBe(false)
    await staffPin.clear(table)
    expect(await staffPin.has(table)).toBe(false)
  })
})
