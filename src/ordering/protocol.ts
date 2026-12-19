import { z } from 'zod'

/**
 * Messages between table tablets and the kitchen tablet (JSON over the local Wi-Fi).
 * Every message carries the kitchen's pairing key; the kitchen ignores anything else.
 */
export const PROTOCOL_VERSION = 1

const Line = z.object({
  itemId: z.string().max(64).nullable(),
  name: z.string().min(1).max(80),
  priceMinor: z.number().int().min(0).max(100_000_000),
  qty: z.number().int().min(1).max(99),
  note: z.string().max(120).default(''),
})

export const OrderPayload = z.object({
  id: z.string().regex(/^[0-9a-f-]{36}$/),
  tableLabel: z.string().max(20),
  deviceId: z.string().max(64),
  note: z.string().max(200).default(''),
  currencySymbol: z.string().max(4).default(''),
  createdAt: z.string().max(40),
  lines: z.array(Line).min(1).max(60),
})
export type OrderPayload = z.infer<typeof OrderPayload>

export const Message = z.discriminatedUnion('type', [
  z.object({ v: z.number(), key: z.string().max(40), type: z.literal('ping') }),
  z.object({ v: z.number(), key: z.string().max(40), type: z.literal('order'), order: OrderPayload }),
  z.object({ v: z.number(), key: z.string().max(40), type: z.literal('status'), ids: z.array(z.string().max(40)).max(100) }),
])
export type Message = z.infer<typeof Message>

export type Reply =
  | { ok: true; kitchenId: string; name: string }
  | { ok: true; kitchenNo: number; status: string }
  | { ok: true; statuses: Record<string, { status: string; kitchenNo: number }> }
  | { ok: false; error: 'bad_key' | 'bad_request' | 'busy' | 'server' | 'timeout' }

/** Pairing key shown on the kitchen tablet: 8 characters without look-alikes, e.g. K7PQ-9XMA */
export function makePairingKey(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  const c = [...bytes].map((b) => alphabet[b % alphabet.length]).join('')
  return `${c.slice(0, 4)}-${c.slice(4)}`
}
export const normKey = (k: string) => k.toUpperCase().replace(/[^A-Z0-9]/g, '')

export function sameKey(a: string, b: string): boolean {
  const x = normKey(a)
  const y = normKey(b)
  if (!x || x.length !== y.length) return false
  let d = 0
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i)
  return d === 0
}
