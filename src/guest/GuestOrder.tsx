import { useEffect } from 'react'
import type { MenuItem } from '../data/types'
import { t, tr } from '../i18n'
import { OPEN_ORDER, type CloudOrderStatus } from '../lib/ordersApi'
import { formatPrice } from '../lib/util'
import { useApp } from '../store/appStore'
import { MAX_QTY, cartCount, useGuestOrder } from './guestOrder'
import { g, type GuestKey } from './strings'

/*
 * Ordering on the guest's phone: "+ Add" on dishes, a bar at the bottom, the order sheet,
 * and the status of placed orders (checked every few seconds while one is open).
 */

export function useGuestOrdering(): boolean {
  const on = useApp((s) => !!s.settings?.['ordering.enabled'])
  const table = useGuestOrder((s) => s.table)
  return on && !!table
}

/** "+ Add" that becomes − 2 + once the dish is in the order. */
export function OrderAdd({ item, large }: { item: MenuItem; large?: boolean }) {
  const lang = useApp((s) => s.lang)
  const brand = useApp((s) => s.menu?.restaurant.primaryColor ?? '#c8a96a')
  const qty = useGuestOrder((s) => s.cart[item.id] ?? 0)
  const setQty = useGuestOrder((s) => s.setQty)
  if (!item.isAvailable) return null
  const h = large ? 'h-12 text-base' : 'h-8 text-sm'
  const stop = (fn: () => void) => (e: { stopPropagation(): void }) => {
    e.stopPropagation()
    fn()
  }
  if (!qty) {
    return (
      <span
        role="button"
        tabIndex={0}
        onClick={stop(() => setQty(item.id, 1))}
        className={`${h} inline-flex items-center rounded-full px-4 font-semibold text-ink-950 active:scale-95`}
        style={{ background: brand }}
        data-testid="add-to-order"
      >
        + {t(lang, 'add')}
      </span>
    )
  }
  return (
    <span className={`${h} inline-flex items-center overflow-hidden rounded-full bg-cream font-semibold text-ink-950`} onClick={(e) => e.stopPropagation()} data-testid="qty-stepper">
      <span role="button" tabIndex={0} onClick={stop(() => setQty(item.id, qty - 1))} className="flex h-full w-9 items-center justify-center text-lg" aria-label="Less" data-testid="qty-minus">
        −
      </span>
      <span className="min-w-[1.25rem] text-center" data-testid="qty">
        {qty}
      </span>
      <span role="button" tabIndex={0} onClick={stop(() => qty < MAX_QTY && setQty(item.id, qty + 1))} className="flex h-full w-9 items-center justify-center text-lg" aria-label="More" data-testid="qty-plus">
        +
      </span>
    </span>
  )
}

const STATUS_KEY: Record<CloudOrderStatus, GuestKey> = { new: 'st_new', accepted: 'st_accepted', ready: 'st_ready', served: 'st_served', rejected: 'st_rejected' }
const STATUS_COLOR: Record<CloudOrderStatus, string> = { new: '#c8a96a', accepted: '#e0a100', ready: '#2e9e4f', served: '#7d8a7f', rejected: '#e2553f' }

/** Bottom bar + the order sheets. Rendered once by the guest app. */
export function GuestOrderLayer() {
  const { menu, lang } = useApp()
  const { cart, orders, panel, open, refresh } = useGuestOrder()
  const openOrders = orders.filter((o) => OPEN_ORDER.includes(o.status))

  // Status of open orders: every 8 s while the page is visible
  useEffect(() => {
    if (!openOrders.length) return
    const tick = () => document.visibilityState === 'visible' && void refresh()
    tick()
    const timer = window.setInterval(tick, 8000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [openOrders.length, refresh])

  if (!menu) return null
  const r = menu.restaurant
  const count = cartCount(cart)
  const items = new Map(menu.items.map((i) => [i.id, i]))
  const total = Object.entries(cart).reduce((sum, [id, q]) => sum + (items.get(id)?.priceMinor ?? 0) * q, 0)
  const price = (m: number) => formatPrice(m, r.currencySymbol, r.currencyCode)
  const latest = orders[orders.length - 1]

  return (
    <>
      {(count > 0 || latest) && !panel && (
        <div className="fixed inset-x-0 bottom-0 z-[45] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {count > 0 ? (
            <button onClick={() => open('cart')} className="flex w-full items-center justify-between rounded-2xl px-5 py-4 font-semibold text-ink-950 shadow-2xl" style={{ background: r.primaryColor }} data-testid="cart-bar">
              <span>
                {count} {count === 1 ? g(lang, 'item') : g(lang, 'items')} · {price(total)}
              </span>
              <span>{g(lang, 'viewOrder')} ›</span>
            </button>
          ) : (
            <button onClick={() => open('orders')} className="flex w-full items-center gap-3 rounded-2xl bg-ink-800 px-5 py-3.5 text-left shadow-2xl" data-testid="orders-bar">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[latest.status] }} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted">
                  {t(lang, 'yourOrders')} · {g(lang, 'orderNo')} #{latest.number}
                </span>
                <span className="block truncate text-sm font-semibold">{g(lang, STATUS_KEY[latest.status])}</span>
              </span>
              <span className="text-muted">›</span>
            </button>
          )}
        </div>
      )}
      {panel === 'cart' && <CartSheet />}
      {panel === 'orders' && <OrdersSheet />}
    </>
  )
}

function Sheet({ title, onClose, children, testId }: { title: string; onClose: () => void; children: React.ReactNode; testId: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/70 animate-fade-in" onClick={onClose} data-testid={testId}>
      <div className="mx-auto flex max-h-[88dvh] w-full max-w-xl flex-col rounded-t-3xl bg-ink-900" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="h-9 w-9 rounded-full bg-ink-700">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function CartSheet() {
  const { menu, lang } = useApp()
  const { cart, notes, note, table, busy, error, setQty, setItemNote, setNote, place, open } = useGuestOrder()
  if (!menu) return null
  const r = menu.restaurant
  const price = (m: number) => formatPrice(m, r.currencySymbol, r.currencyCode)
  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ item: menu.items.find((i) => i.id === id), qty }))
    .filter((l): l is { item: MenuItem; qty: number } => !!l.item)
  const total = lines.reduce((s, l) => s + l.item.priceMinor * l.qty, 0)
  const errKey = error ? (`err_${error}` as GuestKey) : null
  const errText = errKey && (g(lang, errKey) !== undefined ? g(lang, errKey) : g(lang, 'err_other'))

  return (
    <Sheet title={`${t(lang, 'yourOrder')} · ${g(lang, 'table')} ${table}`} onClose={() => open(null)} testId="cart-sheet">
      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-2">
        {!lines.length && <p className="py-8 text-center text-muted">{t(lang, 'emptyCart')}</p>}
        {lines.map(({ item, qty }) => (
          <div key={item.id} className="rounded-2xl bg-ink-800 p-3" data-testid="cart-line">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{tr(item, 'name', lang)}</p>
                <p className="text-sm text-muted">{price(item.priceMinor * qty)}</p>
              </div>
              <span className="inline-flex h-9 items-center overflow-hidden rounded-full bg-cream font-semibold text-ink-950">
                <button onClick={() => setQty(item.id, qty - 1)} className="h-full w-9 text-lg" aria-label="Less">
                  −
                </button>
                <span className="min-w-[1.25rem] text-center">{qty}</span>
                <button onClick={() => setQty(item.id, qty + 1)} disabled={qty >= MAX_QTY} className="h-full w-9 text-lg disabled:opacity-30" aria-label="More">
                  +
                </button>
              </span>
            </div>
            <input
              value={notes[item.id] ?? ''}
              onChange={(e) => setItemNote(item.id, e.target.value)}
              maxLength={120}
              placeholder={t(lang, 'notePlaceholder')}
              className="mt-2 w-full rounded-xl bg-ink-900 px-3 py-2 text-sm outline-none placeholder:text-muted/60"
            />
          </div>
        ))}
        {lines.length > 0 && (
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder={t(lang, 'orderNote')}
            className="w-full resize-none rounded-2xl bg-ink-800 px-4 py-3 text-sm outline-none placeholder:text-muted/60"
          />
        )}
      </div>
      {lines.length > 0 && (
        <div className="space-y-2 border-t border-ink-700 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          <div className="flex justify-between text-lg font-bold">
            <span>{t(lang, 'total')}</span>
            <span data-testid="cart-total">{price(total)}</span>
          </div>
          <p className="text-xs text-muted">
            {t(lang, 'taxNote')} {g(lang, 'payAtCounter')}
          </p>
          {errText && (
            <p className="rounded-xl bg-chili/15 px-3 py-2 text-sm text-chili" role="alert" data-testid="order-error">
              {errText}
            </p>
          )}
          <button onClick={() => void place()} disabled={busy} className="w-full rounded-2xl py-4 text-lg font-bold text-ink-950 disabled:opacity-50" style={{ background: r.primaryColor }} data-testid="place-order">
            {busy ? '…' : g(lang, 'sendToKitchen')}
          </button>
        </div>
      )}
    </Sheet>
  )
}

function OrdersSheet() {
  const { menu, lang } = useApp()
  const { orders, cart, open } = useGuestOrder()
  if (!menu) return null
  const r = menu.restaurant
  const price = (m: number) => formatPrice(m, r.currencySymbol, r.currencyCode)
  return (
    <Sheet title={t(lang, 'yourOrders')} onClose={() => open(null)} testId="orders-sheet">
      <div className="flex-1 space-y-3 overflow-y-auto px-5 py-2">
        {[...orders].reverse().map((o) => (
          <div key={o.id} className="rounded-2xl bg-ink-800 p-4" data-testid="placed-order">
            <div className="flex items-center justify-between">
              <span className="font-bold">
                {g(lang, 'orderNo')} #{o.number}
              </span>
              <span className="text-xs text-muted">{new Date(o.created_at).toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
            </div>
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold" data-testid="order-status" data-status={o.status}>
              <span className={`h-2.5 w-2.5 rounded-full ${OPEN_ORDER.includes(o.status) ? 'animate-pulse' : ''}`} style={{ background: STATUS_COLOR[o.status] }} />
              {g(lang, STATUS_KEY[o.status])}
            </p>
            <ul className="mt-3 space-y-1 text-sm text-cream/85">
              {o.items.map((l) => (
                <li key={l.id} className="flex justify-between gap-3">
                  <span>
                    {l.qty} × {menu.items.find((i) => i.id === l.id) ? tr(menu.items.find((i) => i.id === l.id)!, 'name', lang) : l.name}
                  </span>
                  <span>{price(l.price * l.qty)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 flex justify-between border-t border-ink-700 pt-2 font-semibold">
              <span>{t(lang, 'total')}</span>
              <span>{price(o.total)}</span>
            </p>
          </div>
        ))}
      </div>
      <div className="px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <button onClick={() => open(cartCount(cart) ? 'cart' : null)} className="w-full rounded-2xl py-4 font-bold text-ink-950" style={{ background: r.primaryColor }} data-testid="order-more">
          {t(lang, 'orderMore')}
        </button>
      </div>
    </Sheet>
  )
}
