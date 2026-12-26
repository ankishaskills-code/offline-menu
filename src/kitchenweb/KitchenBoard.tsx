import { useCallback, useEffect, useRef, useState } from 'react'
import { OrderApiError, kitchenOrders, kitchenUpdate, type CloudOrder, type CloudOrderStatus } from '../lib/ordersApi'

/*
 * Live orders for the kitchen (or the counter): new → accepted → ready → served.
 * Checks for changes every 4 seconds; only changed orders come back, so it uses very little data.
 * Used by the kitchen page (opened from a secret link) and the dashboard's Orders tab.
 */

const POLL_MS = 4000

const COLUMNS: { status: CloudOrderStatus; title: string; color: string }[] = [
  { status: 'new', title: 'New', color: '#c8a96a' },
  { status: 'accepted', title: 'Preparing', color: '#e0a100' },
  { status: 'ready', title: 'Ready', color: '#2e9e4f' },
]

const NEXT: Partial<Record<CloudOrderStatus, { to: CloudOrderStatus; label: string }>> = {
  new: { to: 'accepted', label: 'Accept' },
  accepted: { to: 'ready', label: 'Ready' },
  ready: { to: 'served', label: 'Served' },
}

const rupees = (m: number) => `₹${(m / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const ago = (iso: string, now: number) => {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60000))
  return min < 1 ? 'just now' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`
}

/** A short "ding" made in the browser (no sound file to download). */
function ding(ctx: AudioContext) {
  const t = ctx.currentTime
  for (const [i, f] of [880, 1320].entries()) {
    const o = ctx.createOscillator()
    const gain = ctx.createGain()
    o.frequency.value = f
    gain.gain.setValueAtTime(0.0001, t + i * 0.18)
    gain.gain.exponentialRampToValueAtTime(0.4, t + i * 0.18 + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.5)
    o.connect(gain).connect(ctx.destination)
    o.start(t + i * 0.18)
    o.stop(t + i * 0.18 + 0.55)
  }
}

export function KitchenBoard({ slug, kitchenKey, compact }: { slug: string; kitchenKey: string; compact?: boolean }) {
  const [orders, setOrders] = useState<Map<string, CloudOrder>>(new Map())
  const [state, setState] = useState<'loading' | 'ok' | 'offline' | 'bad_key'>('loading')
  const [now, setNow] = useState(Date.now())
  const [sound, setSound] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const since = useRef<string | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const first = useRef(true)

  const poll = useCallback(async () => {
    try {
      const res = await kitchenOrders(slug, kitchenKey, since.current)
      since.current = res.now
      if (res.orders.length) {
        let fresh = false
        setOrders((prev) => {
          const next = new Map(prev)
          for (const o of res.orders) {
            if (!prev.has(o.id) && o.status === 'new') fresh = true
            next.set(o.id, o)
          }
          return next
        })
        if (fresh && !first.current && audio.current) ding(audio.current)
      }
      first.current = false
      setState('ok')
    } catch (e) {
      setState(e instanceof OrderApiError && e.code === 'bad_key' ? 'bad_key' : 'offline')
    }
  }, [slug, kitchenKey])

  useEffect(() => {
    void poll()
    const t = window.setInterval(() => {
      setNow(Date.now())
      void poll()
    }, POLL_MS)
    return () => window.clearInterval(t)
  }, [poll])

  // Keep the screen on while the kitchen page is open (where the browser allows it)
  useEffect(() => {
    if (compact) return
    let lock: { release(): Promise<void> } | null = null
    const ask = async () => {
      try {
        lock = (await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen')) ?? null
      } catch {
        lock = null
      }
    }
    void ask()
    const again = () => document.visibilityState === 'visible' && void ask()
    document.addEventListener('visibilitychange', again)
    return () => {
      document.removeEventListener('visibilitychange', again)
      void lock?.release()
    }
  }, [compact])

  const move = async (o: CloudOrder, to: CloudOrderStatus) => {
    setOrders((prev) => new Map(prev).set(o.id, { ...o, status: to }))
    try {
      const saved = await kitchenUpdate(slug, kitchenKey, o.id, to)
      setOrders((prev) => new Map(prev).set(saved.id, saved))
    } catch {
      setOrders((prev) => new Map(prev).set(o.id, o))
      setState('offline')
    }
  }

  const turnOnSound = () => {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    audio.current ??= new Ctx()
    void audio.current.resume()
    ding(audio.current)
    setSound(true)
  }

  if (state === 'bad_key')
    return (
      <div className="rounded-2xl bg-chili/15 p-6 text-center text-chili" data-testid="kitchen-bad-key">
        This kitchen link is not valid any more. Ask the owner for the new link (Dashboard → Orders).
      </div>
    )

  const list = [...orders.values()]
  const done = list.filter((o) => o.status === 'served' || o.status === 'rejected').sort((a, b) => b.updated_at.localeCompare(a.updated_at))

  return (
    <div className="space-y-4" data-testid="kitchen-board">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="flex items-center gap-2" data-testid="kitchen-state">
          <span className={`h-2.5 w-2.5 rounded-full ${state === 'ok' ? 'bg-veg' : state === 'offline' ? 'bg-chili' : 'bg-muted'}`} />
          {state === 'ok' ? 'Live' : state === 'offline' ? 'No internet, retrying…' : 'Connecting…'}
        </span>
        {!sound && (
          <button onClick={turnOnSound} className="rounded-full bg-gold px-4 py-2 font-semibold text-ink-950" data-testid="kitchen-sound">
            🔔 Turn on sound for new orders
          </button>
        )}
        {sound && <span className="text-muted">🔔 Sound on</span>}
      </div>

      <div className={`grid gap-4 ${compact ? 'md:grid-cols-3' : 'md:grid-cols-3'}`}>
        {COLUMNS.map((col) => {
          const items = list.filter((o) => o.status === col.status).sort((a, b) => a.created_at.localeCompare(b.created_at))
          return (
            <section key={col.status} className="rounded-2xl bg-ink-800/60 p-3" data-testid={`col-${col.status}`}>
              <h2 className="mb-3 flex items-center gap-2 px-1 font-bold">
                <span className="h-3 w-3 rounded-full" style={{ background: col.color }} />
                {col.title}
                <span className="text-muted">{items.length}</span>
              </h2>
              <div className="space-y-3">
                {!items.length && <p className="px-1 py-4 text-center text-sm text-muted">—</p>}
                {items.map((o) => (
                  <article key={o.id} className="rounded-xl bg-ink-900 p-3 shadow" style={{ borderLeft: `4px solid ${col.color}` }} data-testid="kitchen-order">
                    <header className="flex items-baseline justify-between gap-2">
                      <span className="text-xl font-extrabold">Table {o.table}</span>
                      <span className="text-xs text-muted">
                        #{o.number} · {ago(o.created_at, now)}
                      </span>
                    </header>
                    <ul className="mt-2 space-y-1">
                      {o.items.map((l, k) => (
                        <li key={k}>
                          <span className="font-semibold">
                            {l.qty} × {l.name}
                          </span>
                          {l.note && <span className="block pl-5 text-sm text-gold">“{l.note}”</span>}
                        </li>
                      ))}
                    </ul>
                    {o.note && <p className="mt-2 rounded-lg bg-gold/15 px-2 py-1 text-sm text-gold">Note: {o.note}</p>}
                    <p className="mt-2 text-xs text-muted">{rupees(o.total)}</p>
                    <div className="mt-3 flex gap-2">
                      {NEXT[o.status] && (
                        <button onClick={() => void move(o, NEXT[o.status]!.to)} className="flex-1 rounded-xl py-3 font-bold text-ink-950" style={{ background: col.color }} data-testid="kitchen-next">
                          {NEXT[o.status]!.label}
                        </button>
                      )}
                      {o.status === 'new' && (
                        <button onClick={() => void move(o, 'rejected')} className="rounded-xl bg-ink-700 px-4 py-3 text-sm" data-testid="kitchen-reject">
                          Reject
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )
        })}
      </div>

      {done.length > 0 && (
        <div>
          <button onClick={() => setShowDone(!showDone)} className="text-sm text-muted" data-testid="kitchen-done-toggle">
            {showDone ? '▾' : '▸'} Finished today ({done.length})
          </button>
          {showDone && (
            <ul className="mt-2 space-y-1 text-sm">
              {done.map((o) => (
                <li key={o.id} className="flex justify-between rounded-lg bg-ink-800/60 px-3 py-2">
                  <span>
                    #{o.number} · Table {o.table} · {o.items.map((l) => `${l.qty}× ${l.name}`).join(', ')}
                  </span>
                  <span className={o.status === 'rejected' ? 'text-chili' : 'text-muted'}>{o.status === 'rejected' ? 'Rejected' : 'Served'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
