import { useMemo, useState } from 'react'
import { t, tr, type StringKey } from '../../i18n'
import { getDatabase } from '../../data/db'
import { staffPin } from '../../data/auth'
import { formatPrice } from '../../lib/util'
import type { Order } from '../../ordering/orders'
import { useApp } from '../../store/appStore'
import { hasOpenOrders, useOrder } from '../../store/orderStore'
import { DietMark } from '../DietMark'
import { AddControl } from './AddControl'
import { PinPad } from './PinPad'

function useMoney() {
  const r = useApp((s) => s.menu?.restaurant)
  return (minor: number) => formatPrice(minor, r?.currencySymbol ?? '₹', r?.currencyCode ?? 'INR')
}

function useCartTotals() {
  const menu = useApp((s) => s.menu)
  const cart = useOrder((s) => s.cart)
  return useMemo(() => {
    let count = 0
    let total = 0
    for (const [id, e] of Object.entries(cart)) {
      const it = menu?.items.find((i) => i.id === id)
      if (!it) continue
      count += e.qty
      total += it.priceMinor * e.qty
    }
    return { count, total }
  }, [menu, cart])
}

/** Floating button on the menu: what's in the order so far. */
export function CartButton() {
  const lang = useApp((s) => s.lang)
  const brand = useApp((s) => s.menu?.restaurant.primaryColor ?? '#c8a96a')
  const { count, total } = useCartTotals()
  const orders = useOrder((s) => s.visitOrders)
  const money = useMoney()
  if (!count && !orders.length) return null
  return (
    <button
      type="button"
      onClick={() => useOrder.getState().openPanel('cart')}
      className="fixed bottom-6 right-6 z-30 flex items-center gap-4 rounded-full py-3.5 pl-6 pr-7 text-lg font-semibold text-ink-950 shadow-2xl animate-pop-in"
      style={{ background: brand }}
      data-testid="cart-button"
    >
      {count ? (
        <>
          <span className="flex h-8 min-w-[2rem] items-center justify-center rounded-full bg-ink-950 px-2 text-base text-cream" data-testid="cart-count">
            {count}
          </span>
          {t(lang, 'yourOrder')} · {money(total)}
        </>
      ) : (
        <>🧾 {t(lang, 'yourOrders')}</>
      )}
    </button>
  )
}

const STATUS_STYLE: Record<string, string> = {
  awaiting_staff: 'bg-gold/20 text-gold',
  confirmed: 'bg-veg/20 text-veg',
  sending: 'bg-chili/20 text-chili',
  sent: 'bg-ink-600 text-cream',
  preparing: 'bg-gold/20 text-gold',
  ready: 'bg-veg text-white',
  served: 'bg-ink-700 text-muted',
  cancelled: 'bg-ink-700 text-muted line-through',
}

export function StatusChip({ order }: { order: Order }) {
  const lang = useApp((s) => s.lang)
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLE[order.status]}`} data-testid="order-status">
      {t(lang, `status_${order.status}` as StringKey)}
    </span>
  )
}

/** Side panel: the cart and the orders this group of guests already placed. */
export function CartPanel() {
  const { lang, menu } = useApp()
  const { cart, orderNote, visitOrders, error, busy } = useOrder()
  const { setNote, setOrderNote, place, openPanel } = useOrder.getState()
  const { total } = useCartTotals()
  const money = useMoney()
  const [noteOpen, setNoteOpen] = useState<string | null>(null)
  const [staffPad, setStaffPad] = useState(false)
  const [padError, setPadError] = useState<string | null>(null)
  if (!menu) return null
  const entries = Object.entries(cart).flatMap(([id, e]) => {
    const it = menu.items.find((i) => i.id === id)
    return it ? [{ it, e }] : []
  })

  async function newGuests(pin: string) {
    const r = await staffPin.verify(await getDatabase(), pin)
    if (!r.ok) return setPadError(t(lang, 'wrongPin'))
    setStaffPad(false)
    await useOrder.getState().newVisit()
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50 animate-fade-in" onClick={() => openPanel(null)} data-testid="cart-panel">
      <aside className="flex h-full w-[30rem] max-w-full flex-col bg-ink-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between border-b border-ink-700 px-6 py-5">
          <h2 className="text-2xl font-semibold">{t(lang, 'yourOrder')}</h2>
          <button type="button" onClick={() => openPanel(null)} className="h-11 w-11 rounded-full bg-ink-700 text-xl" aria-label={t(lang, 'close')} data-testid="cart-close">
            ✕
          </button>
        </header>
        <div className="scroll-y flex-1 px-6 py-4">
          {!entries.length && <p className="py-6 text-center text-muted">{t(lang, 'emptyCart')}</p>}
          <ul className="space-y-4">
            {entries.map(({ it, e }) => (
              <li key={it.id} className="rounded-2xl bg-ink-800 p-4" data-testid="cart-line">
                <div className="flex items-center gap-3">
                  <DietMark diet={it.diet} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{tr(it, 'name', lang)}</p>
                    <p className="text-sm text-muted">{money(it.priceMinor * e.qty)}</p>
                  </div>
                  <AddControl item={it} />
                </div>
                {noteOpen === it.id || e.note ? (
                  <input
                    className="mt-3 w-full rounded-xl border border-ink-600 bg-ink-900 px-4 py-2.5 text-sm outline-none focus:border-gold"
                    placeholder={t(lang, 'notePlaceholder')}
                    value={e.note}
                    maxLength={120}
                    autoFocus={noteOpen === it.id}
                    onChange={(ev) => setNote(it.id, ev.target.value)}
                    data-testid="line-note"
                  />
                ) : (
                  <button type="button" className="mt-2 text-sm text-muted underline" onClick={() => setNoteOpen(it.id)}>
                    {t(lang, 'addNote')}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {entries.length > 0 && (
            <input
              className="mt-5 w-full rounded-xl border border-ink-600 bg-ink-900 px-4 py-3 outline-none focus:border-gold"
              placeholder={t(lang, 'orderNote')}
              value={orderNote}
              maxLength={200}
              onChange={(e) => setOrderNote(e.target.value)}
            />
          )}

          {visitOrders.length > 0 && (
            <section className="mt-8" data-testid="visit-orders">
              <h3 className="mb-3 text-sm font-semibold caps text-muted">{t(lang, 'yourOrders')}</h3>
              <ul className="space-y-3">
                {[...visitOrders].reverse().map((o) => (
                  <li key={o.id} className="rounded-2xl bg-ink-800 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {o.kitchenNo ? `${t(lang, 'ticket')} #${o.kitchenNo}` : `#${o.orderNo}`} ·{' '}
                        {new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <StatusChip order={o} />
                    </div>
                    <p className="mt-2 text-sm text-muted">{o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</p>
                  </li>
                ))}
              </ul>
              {!hasOpenOrders(visitOrders) && (
                <button type="button" onClick={() => (setPadError(null), setStaffPad(true))} className="mt-4 text-sm text-muted underline" data-testid="new-guests">
                  {t(lang, 'newGuests')}
                </button>
              )}
            </section>
          )}
        </div>
        {entries.length > 0 && (
          <footer className="border-t border-ink-700 px-6 py-5">
            {error && (
              <p className="mb-3 rounded-xl bg-chili/15 px-4 py-2.5 text-sm text-chili" data-testid="order-error">
                {error}
              </p>
            )}
            <div className="flex items-baseline justify-between">
              <span className="text-lg">{t(lang, 'total')}</span>
              <span className="text-2xl font-semibold" data-testid="cart-total">
                {money(total)}
              </span>
            </div>
            <p className="mb-4 text-xs text-muted">{t(lang, 'taxNote')}</p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void place()}
              className="h-14 w-full rounded-2xl text-lg font-semibold text-ink-950 disabled:opacity-50"
              style={{ background: menu.restaurant.primaryColor }}
              data-testid="place-order"
            >
              {t(lang, 'placeOrder')}
            </button>
          </footer>
        )}
      </aside>
      {staffPad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={(e) => (e.stopPropagation(), setStaffPad(false))}>
          <div className="rounded-3xl bg-ink-800 p-6" onClick={(e) => e.stopPropagation()}>
            <p className="mb-4 text-center font-semibold">{t(lang, 'staffOnly')}</p>
            <PinPad onSubmit={(p) => void newGuests(p)} error={padError} />
          </div>
        </div>
      )}
    </div>
  )
}

function OrderSummary({ order }: { order: Order }) {
  const money = useMoney()
  return (
    <div className="w-full max-w-md rounded-2xl bg-ink-800 p-5">
      <ul className="space-y-2">
        {order.lines.map((l, k) => (
          <li key={k} className="flex justify-between gap-4">
            <span>
              <b>{l.qty}×</b> {l.name}
              {l.note && <span className="block text-sm text-gold">“{l.note}”</span>}
            </span>
            <span className="text-muted">{money(l.priceMinor * l.qty)}</span>
          </li>
        ))}
      </ul>
      {order.note && <p className="mt-3 text-sm text-gold">📝 {order.note}</p>}
      <div className="mt-4 flex justify-between border-t border-ink-600 pt-3 text-lg font-semibold">
        <span>{order.tableLabel || '—'}</span>
        <span>{money(order.subtotalMinor)}</span>
      </div>
    </div>
  )
}

/** After "Place order" in waiter mode: guests call a waiter, who confirms with the staff PIN. */
export function ConfirmScreen() {
  const lang = useApp((s) => s.lang)
  const { visitOrders, activeOrderId } = useOrder()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const order = visitOrders.find((o) => o.id === activeOrderId)
  if (!order) return null

  async function submit(pin: string) {
    setBusy(true)
    const r = await useOrder.getState().confirmByStaff(pin)
    setBusy(false)
    if (!r.ok) setError(r.lockedUntil ? 'Locked for 5 minutes' : `${t(lang, 'wrongPin')} (${r.attemptsLeft})`)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center gap-12 bg-ink-950/95 p-10 animate-fade-in" data-testid="confirm-screen">
      <div className="flex max-w-md flex-1 flex-col items-center gap-6">
        <div className="text-6xl">🙋</div>
        <h2 className="text-center text-3xl font-semibold leading-tight">{t(lang, 'callWaiter')}</h2>
        <OrderSummary order={order} />
        <button type="button" onClick={() => void useOrder.getState().changeOrder()} className="rounded-xl bg-ink-700 px-6 py-3 font-semibold" data-testid="change-order">
          ← {t(lang, 'changeOrder')}
        </button>
      </div>
      <div className="flex flex-col items-center rounded-3xl bg-ink-800 p-6">
        <p className="mb-4 font-semibold">{t(lang, 'waiterPin')}</p>
        <PinPad onSubmit={(p) => void submit(p)} error={error} busy={busy} />
      </div>
    </div>
  )
}

/** Order went through: confirmed, sent to the kitchen, or waiting for the kitchen to answer. */
export function PlacedScreen() {
  const lang = useApp((s) => s.lang)
  const brand = useApp((s) => s.menu?.restaurant.primaryColor ?? '#c8a96a')
  const { visitOrders, activeOrderId } = useOrder()
  const order = visitOrders.find((o) => o.id === activeOrderId)
  if (!order) return null
  const trouble = order.status === 'sending' && !!order.lastError
  const icon = trouble ? '⏳' : order.status === 'sending' ? '📡' : '✅'
  const title = order.status === 'confirmed' ? t(lang, 'orderConfirmed') : order.status === 'sending' ? t(lang, 'sendingNow') : t(lang, 'orderSent')
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-ink-950/95 p-10 animate-fade-in" data-testid="placed-screen" data-status={order.status}>
      <div className="text-7xl">{icon}</div>
      <h2 className="text-center text-4xl font-semibold" data-testid="placed-title">
        {title}
      </h2>
      {order.kitchenNo && (
        <p className="text-2xl" data-testid="placed-ticket">
          {t(lang, 'ticket')} <b style={{ color: brand }}>#{order.kitchenNo}</b>
        </p>
      )}
      {order.status === 'confirmed' && <p className="text-lg text-muted">{t(lang, 'orderConfirmedWaiter')}</p>}
      {trouble && <p className="max-w-lg text-center text-lg text-gold">{t(lang, 'sendingTrouble')}</p>}
      <OrderSummary order={order} />
      <button
        type="button"
        onClick={() => useOrder.setState({ panel: null, activeOrderId: null })}
        className="h-14 rounded-2xl px-10 text-lg font-semibold text-ink-950"
        style={{ background: brand }}
        data-testid="placed-done"
      >
        {t(lang, 'orderMore')}
      </button>
    </div>
  )
}
