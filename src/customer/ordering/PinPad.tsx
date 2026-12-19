import { useState } from 'react'

/** Number pad for the waiter PIN on a customer tablet. */
export function PinPad({ onSubmit, error, busy }: { onSubmit: (pin: string) => void; error?: string | null; busy?: boolean }) {
  const [pin, setPin] = useState('')
  const press = (k: string) => {
    if (busy) return
    if (k === '⌫') setPin((p) => p.slice(0, -1))
    else if (k === '✓') {
      if (pin.length >= 4) onSubmit(pin)
      setPin('')
    } else if (pin.length < 8) setPin((p) => p + k)
  }
  return (
    <div className="w-72">
      <div className="mb-3 flex h-5 justify-center gap-3">
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => (
          <span key={i} className={`h-4 w-4 rounded-full ${i < pin.length ? 'bg-gold' : 'bg-ink-600'}`} />
        ))}
      </div>
      <p className="mb-2 min-h-[1.25rem] text-center text-sm text-chili" data-testid="staff-pin-error">
        {error}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            className={`h-14 rounded-xl text-xl font-semibold ${k === '✓' ? 'bg-gold text-ink-950' : 'bg-ink-700 text-cream active:bg-ink-600'}`}
            data-testid={`staff-key-${k === '⌫' ? 'back' : k === '✓' ? 'ok' : k}`}
          >
            {k}
          </button>
        ))}
      </div>
    </div>
  )
}
