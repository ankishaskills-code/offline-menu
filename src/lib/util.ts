export const nowIso = () => new Date().toISOString()

/** RFC 4122 v4 id. crypto.randomUUID needs a secure context, which the app always has. */
export function uuid(): string {
  const c: Crypto = globalThis.crypto
  if (typeof c.randomUUID === 'function') return c.randomUUID()
  const b = new Uint8Array(16)
  c.getRandomValues(b)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Formats a price stored in minor units, e.g. 24900 → "₹249". */
export function formatPrice(minor: number, symbol: string, code = 'INR'): string {
  const major = minor / 100
  const locale = code === 'INR' ? 'en-IN' : 'en-US'
  const digits = Number.isInteger(major) ? 0 : 2
  return `${symbol}${major.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: 2 })}`
}

/** "#c8a96a", 0.3 → "rgba(200,169,106,0.3)". (color-mix() is too new for older tablet WebViews.) */
export function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return `rgba(200,169,106,${alpha})`
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${alpha})`
}
