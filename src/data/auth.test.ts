import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { Database } from './database'
import { createSqlJsDriver } from './drivers/sqljsDriver'
import { prepareDatabase } from './db'
import { MAX_ATTEMPTS, hasPin, isValidPin, lockedUntil, resetWithRecovery, setPin, verifyPin } from './auth'

async function db() {
  const d = new Database(createSqlJsDriver(await initSqlJs(), null))
  await prepareDatabase(d)
  return d
}

describe('admin PIN', () => {
  it('starts with no PIN and accepts 4–8 digits only', async () => {
    const d = await db()
    expect(await hasPin(d)).toBe(false)
    expect(isValidPin('1234')).toBe(true)
    expect(isValidPin('12345678')).toBe(true)
    expect(isValidPin('123')).toBe(false)
    expect(isValidPin('12a4')).toBe(false)
    await expect(setPin(d, '12')).rejects.toThrow()
  })

  it('stores only a hash, never the PIN', async () => {
    const d = await db()
    await setPin(d, '482913')
    const r = await d.get<{ pin_hash: string; salt: string }>('SELECT pin_hash, salt FROM admin_auth')
    expect(r!.pin_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(r!.pin_hash).not.toContain('482913')
    expect(r!.salt).toMatch(/^[0-9a-f]{32}$/)
  })

  it('verifies the right PIN and rejects a wrong one', async () => {
    const d = await db()
    await setPin(d, '2468')
    expect((await verifyPin(d, '2468')).ok).toBe(true)
    const bad = await verifyPin(d, '1111')
    expect(bad).toEqual({ ok: false, attemptsLeft: MAX_ATTEMPTS - 1, lockedUntil: null })
  })

  it('locks for 5 minutes after 5 wrong tries, even for the right PIN, then unlocks', async () => {
    const d = await db()
    await setPin(d, '2468')
    const t0 = new Date('2026-12-19T10:00:00Z')
    for (let i = 0; i < MAX_ATTEMPTS - 1; i++) expect((await verifyPin(d, '0000', t0)).ok).toBe(false)
    const fifth = await verifyPin(d, '0000', t0)
    expect(fifth.ok).toBe(false)
    if (!fifth.ok) expect(fifth.lockedUntil?.toISOString()).toBe('2026-12-19T10:05:00.000Z')
    expect((await verifyPin(d, '2468', new Date('2026-12-19T10:04:00Z'))).ok).toBe(false)
    expect(await lockedUntil(d, new Date('2026-12-19T10:04:00Z'))).not.toBeNull()
    expect((await verifyPin(d, '2468', new Date('2026-12-19T10:05:01Z'))).ok).toBe(true)
  })

  it('a correct PIN resets the wrong-try counter', async () => {
    const d = await db()
    await setPin(d, '2468')
    for (let i = 0; i < 3; i++) await verifyPin(d, '0000')
    await verifyPin(d, '2468')
    const bad = await verifyPin(d, '0000')
    expect(!bad.ok && bad.attemptsLeft).toBe(MAX_ATTEMPTS - 1)
  })

  it('recovery code sets a new PIN and issues a new code; old code stops working', async () => {
    const d = await db()
    const code = await setPin(d, '2468')
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/)
    const wrong = await resetWithRecovery(d, 'AAAA-BBBB-CCCC', '1357')
    expect(wrong.result.ok).toBe(false)
    const ok = await resetWithRecovery(d, code.toLowerCase().replace(/-/g, ' '), '1357')
    expect(ok.result.ok).toBe(true)
    expect(ok.recovery).not.toBe(code)
    expect((await verifyPin(d, '1357')).ok).toBe(true)
    expect((await verifyPin(d, '2468')).ok).toBe(false)
    expect((await resetWithRecovery(d, code, '9999')).result.ok).toBe(false)
  })
})
