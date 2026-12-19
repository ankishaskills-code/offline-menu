import { create } from 'zustand'
import { getDatabase } from '../data/db'
import { staffPin, type VerifyResult } from '../data/auth'
import { saveSetting } from '../data/settings'
import { uuid } from '../lib/util'
import { createTableOrder, deleteOrder, getOrder, listOrders, OPEN_STATUSES, OrderError, updateOrder, type Order } from '../ordering/orders'
import { sendOrder } from '../ordering/tableSync'
import { useApp } from './appStore'

export interface CartEntry {
  qty: number
  note: string
}

type Panel = null | 'cart' | 'confirm' | 'placed'

interface OrderState {
  cart: Record<string, CartEntry>
  orderNote: string
  panel: Panel
  activeOrderId: string | null
  visitOrders: Order[]
  error: string | null
  busy: boolean
  add(itemId: string): void
  setQty(itemId: string, qty: number): void
  setNote(itemId: string, note: string): void
  setOrderNote(note: string): void
  clearCart(): void
  openPanel(p: Panel): void
  refresh(): Promise<void>
  place(): Promise<void>
  confirmByStaff(pin: string): Promise<VerifyResult>
  changeOrder(): Promise<void>
  newVisit(): Promise<void>
}

export const MAX_CART_QTY = 20

export const useOrder = create<OrderState>((set, get) => ({
  cart: {},
  orderNote: '',
  panel: null,
  activeOrderId: null,
  visitOrders: [],
  error: null,
  busy: false,

  add: (id) => get().setQty(id, (get().cart[id]?.qty ?? 0) + 1),
  setQty(id, qty) {
    const cart = { ...get().cart }
    if (qty <= 0) delete cart[id]
    else cart[id] = { qty: Math.min(qty, MAX_CART_QTY), note: cart[id]?.note ?? '' }
    set({ cart, error: null })
  },
  setNote(id, note) {
    const cur = get().cart[id]
    if (cur) set({ cart: { ...get().cart, [id]: { ...cur, note: note.slice(0, 120) } } })
  },
  setOrderNote: (note) => set({ orderNote: note.slice(0, 200) }),
  clearCart: () => set({ cart: {}, orderNote: '', error: null }),
  openPanel: (p) => set({ panel: p, error: null }),

  async refresh() {
    const s = useApp.getState().settings
    if (!s) return
    const db = await getDatabase()
    set({ visitOrders: await listOrders(db, { side: 'table', visitId: s['order.visitId'] }) })
  },

  async place() {
    const app = useApp.getState()
    const s = app.settings
    const menu = app.menu
    if (!s || !menu || get().busy) return
    const lines = Object.entries(get().cart).map(([itemId, e]) => ({ itemId, qty: e.qty, note: e.note }))
    const viaKitchen = s['ordering.mode'] === 'kitchen'
    set({ busy: true, error: null })
    try {
      const db = await getDatabase()
      const o = await createTableOrder(db, {
        lines, note: get().orderNote, tableLabel: s['device.tableLabel'], deviceId: s['device.id'], visitId: s['order.visitId'],
        currencySymbol: menu.restaurant.currencySymbol, status: viaKitchen ? 'sending' : 'awaiting_staff',
      })
      set({ cart: {}, orderNote: '', activeOrderId: o.id, panel: viaKitchen ? 'placed' : 'confirm' })
      if (viaKitchen) await sendOrder(db, s, o)
    } catch (err) {
      set({ error: err instanceof OrderError ? err.message : 'The order could not be placed. Please call a waiter.' })
      if (!(err instanceof OrderError)) console.error(err)
    } finally {
      set({ busy: false })
      await get().refresh()
    }
  },

  async confirmByStaff(pin) {
    const s = useApp.getState().settings
    const id = get().activeOrderId
    const db = await getDatabase()
    const r = await staffPin.verify(db, pin)
    if (!r.ok || !s || !id) return r
    await updateOrder(db, id, { status: 'confirmed', confirmedAt: new Date().toISOString() })
    set({ panel: 'placed' })
    if (s['ordering.mode'] === 'both') {
      await updateOrder(db, id, { status: 'sending' })
      const o = await getOrder(db, id)
      if (o) await sendOrder(db, s, o)
    }
    await get().refresh()
    return r
  },

  /** Guests want to change an order the waiter hasn't confirmed yet: back into the cart. */
  async changeOrder() {
    const id = get().activeOrderId
    if (!id) return
    const db = await getDatabase()
    const o = await getOrder(db, id)
    if (o && o.status === 'awaiting_staff') {
      const cart: Record<string, CartEntry> = {}
      for (const l of o.lines) if (l.itemId) cart[l.itemId] = { qty: l.qty, note: l.note }
      await deleteOrder(db, id)
      set({ cart, orderNote: o.note })
    }
    set({ activeOrderId: null, panel: 'cart' })
    await get().refresh()
  },

  async newVisit() {
    const db = await getDatabase()
    await saveSetting(db, 'order.visitId', uuid())
    await useApp.getState().reloadMenu()
    set({ cart: {}, orderNote: '', panel: null, activeOrderId: null, visitOrders: [], error: null })
  },
}))

export const hasOpenOrders = (orders: Order[]) => orders.some((o) => OPEN_STATUSES.includes(o.status))
