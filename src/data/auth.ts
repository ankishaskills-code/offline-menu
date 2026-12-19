import type { Database } from './database'

/**
 * Admin PIN, stored only as a salted PBKDF2-SHA256 hash (never the PIN itself).
 * Five wrong tries lock the PIN pad for 5 minutes. A one-time recovery code, shown when
 * the PIN is first set, lets the owner set a new PIN without wiping the tablet.
 */

export const PIN_MIN = 4
export const PIN_MAX = 8
export const MAX_ATTEMPTS = 5
export const LOCK_MINUTES = 5
const ITERATIONS = 150_000

export type VerifyResult = { ok: true } | { ok: false; attemptsLeft: number; lockedUntil: Date | null }

interface AuthRow {
  pin_hash: string | null
  salt: string | null
  iterations: number
  failed_attempts: number
  locked_until: string | null
  recovery_hash: string | null
}

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
const fromHex = (s: string) => new Uint8Array((s.match(/.{2}/g) ?? []).map((h) => parseInt(h, 16)))

async function pbkdf2(secret: string, saltHex: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations }, key, 256)
  return hex(bits)
}

/** Constant-time comparison so timing doesn't reveal how much of a hash matched. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

export function isValidPin(pin: string) {
  return new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin)
}

/** 12 characters without look-alikes (no 0/O, 1/I/L), grouped for writing down: ABCD-EFGH-JKMN */
export function makeRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  const chars = [...bytes].map((b) => alphabet[b % alphabet.length]).join('')
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`
}
const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')

/** admin_auth: the Admin PIN. staff_auth: the waiter PIN that confirms orders. */
export type PinTable = 'admin_auth' | 'staff_auth'

async function row(db: Database, table: PinTable): Promise<AuthRow> {
  const r = await db.get<AuthRow>(`SELECT * FROM ${table} WHERE id = 1`)
  if (!r) throw new Error(`${table} row missing`)
  return r
}

export async function hasPin(db: Database, table: PinTable = 'admin_auth'): Promise<boolean> {
  return !!(await row(db, table)).pin_hash
}

/** Sets a new PIN and a new recovery code. Returns the recovery code to show once. */
export async function setPin(db: Database, pin: string, table: PinTable = 'admin_auth'): Promise<string> {
  if (!isValidPin(pin)) throw new Error(`PIN must be ${PIN_MIN}–${PIN_MAX} digits`)
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)))
  const recovery = makeRecoveryCode()
  const [pinHash, recHash] = await Promise.all([pbkdf2(pin, salt, ITERATIONS), pbkdf2(normCode(recovery), salt, ITERATIONS)])
  await db.transaction((tx) =>
    tx.run(
      `UPDATE ${table} SET pin_hash = ?, salt = ?, iterations = ?, failed_attempts = 0, locked_until = NULL, recovery_hash = ?, updated_at = datetime('now') WHERE id = 1`,
      [pinHash, salt, ITERATIONS, recHash],
    ),
  )
  return recovery
}

export async function lockedUntil(db: Database, now = new Date(), table: PinTable = 'admin_auth'): Promise<Date | null> {
  const r = await row(db, table)
  if (!r.locked_until) return null
  const until = new Date(r.locked_until)
  return until > now ? until : null
}

async function check(db: Database, secret: string, field: 'pin_hash' | 'recovery_hash', now: Date, table: PinTable = 'admin_auth'): Promise<VerifyResult> {
  const r = await row(db, table)
  const locked = r.locked_until && new Date(r.locked_until) > now ? new Date(r.locked_until) : null
  if (locked) return { ok: false, attemptsLeft: 0, lockedUntil: locked }
  const stored = r[field]
  if (!stored || !r.salt) return { ok: false, attemptsLeft: MAX_ATTEMPTS, lockedUntil: null }

  const hash = await pbkdf2(field === 'recovery_hash' ? normCode(secret) : secret, r.salt, r.iterations)
  if (same(hash, stored)) {
    await db.transaction((tx) => tx.run(`UPDATE ${table} SET failed_attempts = 0, locked_until = NULL WHERE id = 1`))
    return { ok: true }
  }
  const failed = r.failed_attempts + 1
  if (failed >= MAX_ATTEMPTS) {
    const until = new Date(now.getTime() + LOCK_MINUTES * 60_000)
    await db.transaction((tx) => tx.run(`UPDATE ${table} SET failed_attempts = 0, locked_until = ? WHERE id = 1`, [until.toISOString()]))
    return { ok: false, attemptsLeft: 0, lockedUntil: until }
  }
  await db.transaction((tx) => tx.run(`UPDATE ${table} SET failed_attempts = ? WHERE id = 1`, [failed]))
  return { ok: false, attemptsLeft: MAX_ATTEMPTS - failed, lockedUntil: null }
}

export function verifyPin(db: Database, pin: string, now = new Date(), table: PinTable = 'admin_auth') {
  return check(db, pin, 'pin_hash', now, table)
}

/** Waiter PIN for confirming orders. Set by the owner in Admin → Settings → Ordering. */
export const staffPin = {
  has: (db: Database) => hasPin(db, 'staff_auth'),
  set: async (db: Database, pin: string) => void (await setPin(db, pin, 'staff_auth')),
  clear: (db: Database) =>
    db.transaction((tx) => tx.run("UPDATE staff_auth SET pin_hash = NULL, salt = NULL, recovery_hash = NULL, failed_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = 1")),
  /** Uses the Admin PIN while no waiter PIN has been set. */
  verify: async (db: Database, pin: string, now = new Date()) =>
    (await hasPin(db, 'staff_auth')) ? check(db, pin, 'pin_hash', now, 'staff_auth') : check(db, pin, 'pin_hash', now, 'admin_auth'),
}

/** Recovery code → new PIN. Wrong codes count towards the same lockout as wrong PINs. */
export async function resetWithRecovery(db: Database, code: string, newPin: string, now = new Date()): Promise<{ result: VerifyResult; recovery?: string }> {
  if (!isValidPin(newPin)) throw new Error(`PIN must be ${PIN_MIN}–${PIN_MAX} digits`)
  const result = await check(db, code, 'recovery_hash', now)
  if (!result.ok) return { result }
  return { result, recovery: await setPin(db, newPin) }
}
