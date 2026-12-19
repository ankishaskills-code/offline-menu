import { useEffect, useState } from 'react'
import { getDatabase } from '../data/db'
import { PIN_MAX, PIN_MIN, hasPin, isValidPin, lockedUntil, resetWithRecovery, setPin, verifyPin } from '../data/auth'
import { useApp } from '../store/appStore'
import { Button, TextInput } from './ui'

type Step =
  | { kind: 'loading' }
  | { kind: 'unlock' }
  | { kind: 'setup'; first?: string }
  | { kind: 'recovery' }
  | { kind: 'showCode'; code: string }

/** PIN pad shown after holding the logo. First use: create a PIN and get a recovery code. */
export default function AdminGate() {
  const { closePin, enterAdmin } = useApp()
  const [step, setStep] = useState<Step>({ kind: 'loading' })
  const [pin, setPinText] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [lockEnd, setLockEnd] = useState<Date | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    void (async () => {
      const db = await getDatabase()
      if (await hasPin(db)) {
        setLockEnd(await lockedUntil(db))
        setStep({ kind: 'unlock' })
      } else setStep({ kind: 'setup' })
    })()
  }, [])

  // Countdown while locked
  useEffect(() => {
    if (!lockEnd) return
    const t = window.setInterval(() => {
      setNow(Date.now())
      if (lockEnd.getTime() <= Date.now()) setLockEnd(null)
    }, 1000)
    return () => window.clearInterval(t)
  }, [lockEnd])

  const locked = lockEnd && lockEnd.getTime() > now
  const secondsLeft = locked ? Math.ceil((lockEnd.getTime() - now) / 1000) : 0

  async function submit() {
    if (busy) return
    setMessage(null)
    const db = await getDatabase()
    if (step.kind === 'unlock') {
      if (!isValidPin(pin)) return setMessage(`Enter your ${PIN_MIN}–${PIN_MAX} digit PIN`)
      setBusy(true)
      const r = await verifyPin(db, pin)
      setBusy(false)
      setPinText('')
      if (r.ok) return enterAdmin()
      if (r.lockedUntil) {
        setLockEnd(r.lockedUntil)
        setMessage('Too many wrong tries. The PIN pad is locked.')
      } else setMessage(`Wrong PIN. ${r.attemptsLeft} ${r.attemptsLeft === 1 ? 'try' : 'tries'} left.`)
    } else if (step.kind === 'setup') {
      if (!isValidPin(pin)) {
        setPinText('')
        return setMessage(`Choose ${PIN_MIN}–${PIN_MAX} digits`)
      }
      if (!step.first) {
        if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) {
          setPinText('')
          return setMessage('Too easy to guess. Choose a different PIN.')
        }
        setStep({ kind: 'setup', first: pin })
        setPinText('')
        return
      }
      if (pin !== step.first) {
        setStep({ kind: 'setup' })
        setPinText('')
        return setMessage('The PINs did not match. Start again.')
      }
      setBusy(true)
      const code = await setPin(db, pin)
      setBusy(false)
      setPinText('')
      setStep({ kind: 'showCode', code })
    }
  }

  const press = (k: string) => {
    if (locked || busy) return
    setMessage(null)
    if (k === '⌫') setPinText((p) => p.slice(0, -1))
    else if (k === '✓') void submit()
    else if (pin.length < PIN_MAX) setPinText((p) => p + k)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (step.kind !== 'unlock' && step.kind !== 'setup') return
      if (/^\d$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') press('⌫')
      else if (e.key === 'Enter') press('✓')
      else if (e.key === 'Escape') closePin()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const title =
    step.kind === 'unlock' ? 'Enter Admin PIN' : step.kind === 'setup' ? (step.first ? 'Enter the PIN again' : 'Create an Admin PIN') : step.kind === 'recovery' ? 'Reset PIN with recovery code' : 'Write down your recovery code'

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-6 animate-fade-in" data-testid="pin-gate">
      <div className="w-full max-w-sm rounded-3xl bg-ink-800 p-7 shadow-2xl">
        <h2 className="text-center text-xl font-semibold" data-testid="pin-title">
          {title}
        </h2>

        {step.kind === 'loading' && <div className="mx-auto my-10 h-10 w-10 animate-spin rounded-full border-4 border-ink-600 border-t-gold" />}

        {(step.kind === 'unlock' || step.kind === 'setup') && (
          <>
            {step.kind === 'setup' && !step.first && <p className="mt-2 text-center text-sm text-muted">{PIN_MIN}–{PIN_MAX} digits. Only staff should know it.</p>}
            <div className="my-6 flex justify-center gap-3" data-testid="pin-dots">
              {Array.from({ length: Math.max(PIN_MIN, pin.length) }, (_, i) => (
                <span key={i} className={`h-4 w-4 rounded-full ${i < pin.length ? 'bg-gold' : 'bg-ink-600'}`} />
              ))}
            </div>
            <p className={`min-h-[1.5rem] text-center text-sm ${locked ? 'text-chili' : 'text-chili'}`} data-testid="pin-message">
              {locked ? `Locked. Try again in ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}` : message}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => press(k)}
                  disabled={!!locked || busy}
                  className={`h-16 rounded-2xl text-2xl font-semibold disabled:opacity-30 ${k === '✓' ? 'bg-gold text-ink-950' : 'bg-ink-700 text-cream active:bg-ink-600'}`}
                  data-testid={`pin-key-${k === '⌫' ? 'back' : k === '✓' ? 'ok' : k}`}
                >
                  {k}
                </button>
              ))}
            </div>
            <div className="mt-5 flex justify-between">
              <Button kind="ghost" onClick={closePin} data-testid="pin-cancel">
                Cancel
              </Button>
              {step.kind === 'unlock' && (
                <Button kind="ghost" onClick={() => (setMessage(null), setStep({ kind: 'recovery' }))} data-testid="pin-forgot">
                  Forgot PIN?
                </Button>
              )}
            </div>
          </>
        )}

        {step.kind === 'recovery' && <Recovery onDone={(code) => setStep({ kind: 'showCode', code })} onBack={() => setStep({ kind: 'unlock' })} />}

        {step.kind === 'showCode' && (
          <div className="mt-4 text-center">
            <p className="text-sm text-muted">If you forget the PIN, this code lets you set a new one. It is shown only now. Write it down and keep it safe, away from the tablet.</p>
            <p className="my-6 select-text rounded-2xl bg-ink-900 py-5 font-mono text-3xl font-bold tracking-widest text-gold" data-testid="recovery-code">
              {step.code}
            </p>
            <Button className="w-full" onClick={enterAdmin} data-testid="recovery-done">
              I have written it down
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

function Recovery({ onDone, onBack }: { onDone: (code: string) => void; onBack: () => void }) {
  const [code, setCode] = useState('')
  const [pin1, setPin1] = useState('')
  const [pin2, setPin2] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function go() {
    setMsg(null)
    if (!isValidPin(pin1)) return setMsg(`New PIN must be ${PIN_MIN}–${PIN_MAX} digits`)
    if (pin1 !== pin2) return setMsg('The new PINs do not match')
    setBusy(true)
    const db = await getDatabase()
    const { result, recovery } = await resetWithRecovery(db, code, pin1)
    setBusy(false)
    if (result.ok && recovery) return onDone(recovery)
    if (!result.ok) setMsg(result.lockedUntil ? 'Too many wrong tries. Locked for 5 minutes.' : `Wrong recovery code. ${result.attemptsLeft} tries left.`)
  }

  return (
    <div className="mt-5 space-y-3">
      <TextInput placeholder="Recovery code, e.g. ABCD-EFGH-JKMN" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" data-testid="recovery-input" />
      <TextInput placeholder="New PIN" inputMode="numeric" type="password" value={pin1} onChange={(e) => setPin1(e.target.value.replace(/\D/g, ''))} data-testid="recovery-pin1" />
      <TextInput placeholder="New PIN again" inputMode="numeric" type="password" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))} data-testid="recovery-pin2" />
      <p className="min-h-[1.25rem] text-sm text-chili">{msg}</p>
      <div className="flex justify-between">
        <Button kind="ghost" onClick={onBack}>
          Back
        </Button>
        <Button onClick={() => void go()} disabled={busy || !code} data-testid="recovery-submit">
          Set new PIN
        </Button>
      </div>
      <p className="text-xs text-muted">Lost the code too? Reinstalling the app clears the PIN, but also the menu, so export a backup regularly (Phase 5).</p>
    </div>
  )
}
