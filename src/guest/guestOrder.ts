import { create } from 'zustand'
import { OPEN_ORDER, OrderApiError, orderStatus, placeOrder, type CloudOrder, type OrderErrorCode } from '../lib/ordersApi'

/*
 * A guest's order on their own phone: the cart, then the orders they placed and their status.
 * Kept in the phone's storage for 12 hours, so reloading the page or reopening the QR link
 * still shows "your orders".
 */

export const MAX_QTY = 20
const KEEP_MS = 12 * 3600_000

interface Placed extends CloudOrder {
  token: string
}

interface GuestOrderState {
  slug: string
  table: string
  cart: Record<string, number>
  notes: Record<string, string>
  note: string
  orders: Placed[]
  panel: null | 'cart' | 'orders'
  busy: boolean
  error: OrderErrorCode | null
  init(slug: string, table: string): void
  setQty(id: string, qty: number): void
  setItemNote(id: string, note: string): void
  setNote(note: string): void
  open(p: GuestOrderState['panel']): void
  place(): Promise<boolean>
  refresh(): Promise<void>
}

const storeKey = (slug: string) => `menu3d-order:${slug}`

function save(s: Pick<GuestOrderState, 'slug' | 'cart' | 'notes' | 'note' | 'orders'>) {
  try {
    localStorage.setItem(storeKey(s.slug), JSON.stringify({ at: Date.now(), cart: s.cart, notes: s.notes, note: s.note, orders: s.orders }))
  } catch {
    /* private mode: works without saving */
  }
}

export const useGuestOrder = create<GuestOrderState>((set, get) => {
  const changed = (patch: Partial<GuestOrderState>) => {
    set(patch)
    save(get())
  }
  return {
    slug: '',
    table: '',
    cart: {},
    notes: {},
    note: '',
    orders: [],
    panel: null,
    busy: false,
    error: null,

    init(slug, table) {
      let saved: { at?: number; cart?: Record<string, number>; notes?: Record<string, string>; note?: string; orders?: Placed[] } = {}
      try {
        saved = JSON.parse(localStorage.getItem(storeKey(slug)) ?? '{}')
      } catch {
        saved = {}
      }
      const fresh = typeof saved.at === 'number' && Date.now() - saved.at < KEEP_MS
      set({
        slug,
        table,
        cart: fresh ? (saved.cart ?? {}) : {},
        notes: fresh ? (saved.notes ?? {}) : {},
        note: fresh ? (saved.note ?? '') : '',
        orders: fresh ? (saved.orders ?? []).filter((o) => Date.now() - Date.parse(o.created_at) < KEEP_MS) : [],
      })
    },

    setQty(id, qty) {
      const cart = { ...get().cart }
      const notes = { ...get().notes }
      if (qty <= 0) {
        delete cart[id]
        delete notes[id]
      } else cart[id] = Math.min(qty, MAX_QTY)
      changed({ cart, notes, error: null })
    },
    setItemNote: (id, note) => changed({ notes: { ...get().notes, [id]: note.slice(0, 120) } }),
    setNote: (note) => changed({ note: note.slice(0, 200) }),
    open: (panel) => set({ panel, error: null }),

    async place() {
      const { slug, table, cart, notes, note, busy } = get()
      const lines = Object.entries(cart).map(([id, qty]) => ({ id, qty, note: notes[id] ?? '' }))
      if (busy || !lines.length) return false
      set({ busy: true, error: null })
      try {
        const order = (await placeOrder(slug, table, lines, note)) as Placed
        changed({ orders: [...get().orders, order], cart: {}, notes: {}, note: '', panel: 'orders' })
        return true
      } catch (e) {
        set({ error: e instanceof OrderApiError ? e.code : 'network' })
        return false
      } finally {
        set({ busy: false })
      }
    },

    async refresh() {
      const open = get().orders.filter((o) => OPEN_ORDER.includes(o.status))
      if (!open.length) return
      const updates = await Promise.all(open.map((o) => orderStatus(o.id, o.token).catch(() => null)))
      const byId = new Map(updates.filter((u): u is CloudOrder => !!u).map((u) => [u.id, u]))
      if (!byId.size) return
      changed({ orders: get().orders.map((o) => (byId.has(o.id) ? { ...o, ...byId.get(o.id)!, token: o.token } : o)) })
    },
  }
})

export const cartCount = (cart: Record<string, number>) => Object.values(cart).reduce((a, b) => a + b, 0)
