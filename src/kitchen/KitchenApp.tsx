import { useCallback, useEffect, useRef, useState } from 'react'
import { getDatabase } from '../data/db'
import { saveSetting } from '../data/settings'
import { formatPrice } from '../lib/util'
import { lan } from '../native/lan'
import { makeKitchenHandler } from '../ordering/kitchen'
import { listOrders, updateOrder, type Order, type OrderStatus } from '../ordering/orders'
import { makePairingKey } from '../ordering/protocol'
import { useApp } from '../store/appStore'
import { useLongPress } from '../customer/useLongPress'

/** Short two-tone chime made in code (no sound files, works offline). */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new Ctx()
    ;[880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.frequency.value = f
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18)
      g.gain.exponentialRampToValueAtTime(0.4, ctx.currentTime + i * 0.18 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.35)
      o.connect(g).connect(ctx.destination)
      o.start(ctx.currentTime + i * 0.18)
      o.stop(ctx.currentTime + i * 0.18 + 0.4)
    })
    window.setTimeout(() => void ctx.close(), 1200)
  } catch {
    // no audio available
  }
}

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  sent: { to: 'preparing', label: 'Start cooking' },
  preparing: { to: 'ready', label: 'Ready ✓' },
  ready: { to: 'served', label: 'Served' },
}

const COLUMNS: { status: OrderStatus; title: string; tone: string }[] = [
  { status: 'sent', title: 'New', tone: 'border-chili' },
  { status: 'preparing', title: 'Preparing', tone: 'border-gold' },
  { status: 'ready', title: 'Ready', tone: 'border-veg' },
]

/** Kitchen display: receives orders from table tablets over the restaurant's Wi-Fi. */
export function KitchenApp() {
  const { menu, settings, openPin } = useApp()
  const [orders, setOrders] = useState<Order[]>([])
  const [servedToday, setServedToday] = useState(0)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [serverError, setServerError] = useState<string | null>(null)
  const [showPairing, setShowPairing] = useState(false)
  const [addresses, setAddresses] = useState<string[]>([])
  const [cancelling, setCancelling] = useState<Order | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const adminPress = useLongPress(openPin)
  const settingsRef = useRef(settings)
  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  const load = useCallback(async () => {
    const db = await getDatabase()
    const since = new Date(Date.now() - 24 * 3_600_000).toISOString()
    setOrders(await listOrders(db, { side: 'kitchen', statuses: ['sent', 'preparing', 'ready'], since }))
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    setServedToday((await listOrders(db, { side: 'kitchen', statuses: ['served'], since: today.toISOString() })).length)
  }, [])

  // Receiver: make a pairing key once, then listen on the Wi-Fi
  useEffect(() => {
    let stopped = false
    void (async () => {
      const db = await getDatabase()
      if (!useApp.getState().settings?.['lan.key']) {
        await saveSetting(db, 'lan.key', makePairingKey())
        await useApp.getState().reloadMenu()
      }
      const s = useApp.getState().settings!
      const handler = makeKitchenHandler(db, {
        key: () => settingsRef.current?.['lan.key'] ?? '',
        kitchenId: () => settingsRef.current?.['device.id'] ?? '',
        name: () => `${useApp.getState().menu?.restaurant.name ?? ''} kitchen`,
        onNewOrder: (id) => {
          chime()
          setFresh((f) => new Set(f).add(id))
          void load()
        },
      })
      try {
        if (stopped) return
        await lan.startServer({ app: 'tablet-menu', role: 'kitchen', kitchenId: s['device.id'], name: `${useApp.getState().menu?.restaurant.name ?? ''} kitchen` }, handler)
        setServerError(null)
        setAddresses(await lan.addresses())
      } catch (err) {
        setServerError(err instanceof Error ? err.message : String(err))
      }
    })()
    return () => {
      stopped = true
      void lan.stopServer().catch(() => undefined)
    }
  }, [load])

  useEffect(() => {
    void load()
    const t = window.setInterval(() => {
      setNow(Date.now())
      void load()
    }, 5000)
    return () => window.clearInterval(t)
  }, [load])

  async function move(o: Order, to: OrderStatus) {
    await updateOrder(await getDatabase(), o.id, { status: to })
    setFresh((f) => {
      const n = new Set(f)
      n.delete(o.id)
      return n
    })
    await load()
  }

  if (!menu || !settings) return null
  const r = menu.restaurant
  const money = (m: number) => formatPrice(m, r.currencySymbol, r.currencyCode)
  const ago = (iso: string) => Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000))

  return (
    <div className="flex h-full flex-col bg-ink-950 text-cream" data-testid="kitchen">
      <header className="flex items-center gap-5 border-b border-ink-700 px-6 py-4">
        <div className="flex select-none items-center gap-3" {...adminPress.props} data-testid="admin-hotspot">
          <span className="text-3xl">👨‍🍳</span>
          <div>
            <p className="text-xl font-semibold">Kitchen</p>
            <p className="text-sm text-muted">{r.name}</p>
          </div>
        </div>
        <div className="flex-1" />
        <p className="text-sm text-muted" data-testid="served-today">
          Served today: <b className="text-cream">{servedToday}</b>
        </p>
        <button type="button" onClick={() => setShowPairing((v) => !v)} className={`rounded-xl px-4 py-3 text-sm font-semibold ${serverError ? 'bg-chili text-white' : 'bg-ink-700'}`} data-testid="pairing-toggle">
          {serverError ? '⚠ Not receiving' : '📶 Receiving orders'}
        </button>
        <p className="w-20 text-right text-2xl font-semibold tabular-nums">{new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
      </header>

      {(showPairing || serverError) && (
        <div className="border-b border-ink-700 bg-ink-900 px-6 py-4 text-sm" data-testid="pairing-info">
          {serverError ? (
            <p className="text-chili">{serverError}</p>
          ) : (
            <p>
              On each table tablet: Admin → Settings → Ordering → <b>Find kitchen</b>, then enter the pairing key{' '}
              <b className="font-mono text-lg tracking-widest text-gold" data-testid="pairing-key">
                {settings['lan.key']}
              </b>
              {addresses.length > 0 && <span className="text-muted"> · this tablet's address: {addresses.join(', ')}</span>}
            </p>
          )}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-3 gap-4 p-4">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => o.status === col.status)
          return (
            <section key={col.status} className="flex min-h-0 flex-col rounded-2xl bg-ink-900" data-testid={`kitchen-col-${col.status}`}>
              <h2 className="flex items-center justify-between px-5 py-4 text-lg font-semibold">
                {col.title}
                <span className="rounded-full bg-ink-700 px-3 py-0.5 text-sm">{list.length}</span>
              </h2>
              <div className="scroll-y flex-1 space-y-3 px-3 pb-3">
                {list.map((o) => {
                  const next = NEXT[o.status]
                  const mins = ago(o.createdAt)
                  return (
                    <article
                      key={o.id}
                      className={`rounded-xl border-l-4 bg-ink-800 p-4 ${col.tone} ${fresh.has(o.id) ? 'ring-2 ring-chili animate-pop-in' : ''}`}
                      data-testid="ticket"
                    >
                      <div className="flex items-baseline justify-between">
                        <p className="text-2xl font-bold">#{o.kitchenNo}</p>
                        <p className="text-lg font-semibold text-gold">{o.tableLabel || '—'}</p>
                      </div>
                      <p className={`text-xs ${mins >= 20 && o.status !== 'ready' ? 'font-semibold text-chili' : 'text-muted'}`}>{mins ? `${mins} min ago` : 'just now'}</p>
                      <ul className="mt-3 space-y-1.5">
                        {o.lines.map((l, k) => (
                          <li key={k} className="text-lg leading-snug">
                            <b className="tabular-nums">{l.qty}×</b> {l.name}
                            {l.note && <span className="block text-sm text-gold">↳ {l.note}</span>}
                          </li>
                        ))}
                      </ul>
                      {o.note && <p className="mt-2 rounded-lg bg-gold/15 px-3 py-2 text-sm text-gold">📝 {o.note}</p>}
                      <p className="mt-2 text-xs text-muted">{money(o.subtotalMinor)}</p>
                      <div className="mt-3 flex gap-2">
                        {next && (
                          <button type="button" onClick={() => void move(o, next.to)} className="h-12 flex-1 rounded-xl bg-cream font-semibold text-ink-950" data-testid="ticket-next">
                            {next.label}
                          </button>
                        )}
                        <button type="button" onClick={() => setCancelling(o)} className="h-12 rounded-xl bg-ink-700 px-4 text-muted" aria-label="Cancel order">
                          ✕
                        </button>
                      </div>
                    </article>
                  )
                })}
                {!list.length && <p className="px-2 py-6 text-center text-sm text-muted">—</p>}
              </div>
            </section>
          )
        })}
      </div>

      {cancelling && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={() => setCancelling(null)}>
          <div className="rounded-2xl bg-ink-800 p-6" onClick={(e) => e.stopPropagation()}>
            <p className="text-xl font-semibold">Cancel order #{cancelling.kitchenNo}?</p>
            <p className="mt-1 text-muted">The table tablet will show it as cancelled.</p>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" className="rounded-xl bg-ink-700 px-5 py-3 font-semibold" onClick={() => setCancelling(null)}>
                Keep
              </button>
              <button
                type="button"
                className="rounded-xl bg-chili px-5 py-3 font-semibold text-white"
                onClick={() => {
                  const o = cancelling
                  setCancelling(null)
                  void move(o, 'cancelled')
                }}
              >
                Cancel order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
