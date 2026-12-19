import type { Database } from '../data/database'
import { listOrders, receiveKitchenOrder } from './orders'
import { Message, PROTOCOL_VERSION, sameKey, type Reply } from './protocol'

/**
 * Kitchen tablet: answers messages from table tablets.
 * Wrong pairing keys are counted per sender; after 10 in a minute that sender is ignored.
 */
export function makeKitchenHandler(
  db: Database,
  ctx: { key: () => string; kitchenId: () => string; name: () => string; onNewOrder: (id: string) => void },
  now: () => number = Date.now,
) {
  const failures = new Map<string, { n: number; since: number }>()

  return async function handle(body: string, from: string): Promise<string> {
    const reply = (r: Reply) => JSON.stringify(r)
    const f = failures.get(from)
    if (f && now() - f.since > 60_000) failures.delete(from)
    if ((failures.get(from)?.n ?? 0) >= 10) return reply({ ok: false, error: 'busy' })

    let msg: Message
    try {
      const parsed = Message.safeParse(JSON.parse(body))
      if (!parsed.success) return reply({ ok: false, error: 'bad_request' })
      msg = parsed.data
    } catch {
      return reply({ ok: false, error: 'bad_request' })
    }
    if (msg.v > PROTOCOL_VERSION) return reply({ ok: false, error: 'bad_request' })
    if (!sameKey(msg.key, ctx.key())) {
      const cur = failures.get(from) ?? { n: 0, since: now() }
      failures.set(from, { n: cur.n + 1, since: cur.since })
      return reply({ ok: false, error: 'bad_key' })
    }

    if (msg.type === 'ping') return reply({ ok: true, kitchenId: ctx.kitchenId(), name: ctx.name() })
    if (msg.type === 'order') {
      const r = await receiveKitchenOrder(db, msg.order)
      if (r.isNew) ctx.onNewOrder(msg.order.id)
      return reply({ ok: true, kitchenNo: r.kitchenNo, status: r.status })
    }
    const orders = await listOrders(db, { side: 'kitchen', ids: msg.ids })
    return reply({ ok: true, statuses: Object.fromEntries(orders.map((o) => [o.id, { status: o.status, kitchenNo: o.kitchenNo ?? 0 }])) })
  }
}
