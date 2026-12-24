import { useEffect, useRef, useState } from 'react'
import { SPIN_COLS, SPIN_ROWS, setTurning, whenStill } from '../viewer/spinTicker'

/**
 * A dish turning 360° from its published picture sheet (made once when the menu is published,
 * so the guest's phone only shows pictures: no 3D work, no battery drain). The photo underneath
 * shows until the sheet has loaded. Only cards on screen turn, and they hold still while scrolling.
 */
export function GuestSpin({ url, turn = true, eager = false }: { url: string; turn?: boolean; eager?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const sprite = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(eager)
  const [shown, setShown] = useState(false) // sheet decoded and on screen
  const [onScreen, setOnScreen] = useState(eager)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(
      ([e]) => {
        setOnScreen(e.isIntersecting)
        if (e.isIntersecting) setNear(true)
      },
      { rootMargin: '150px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Load the sheet once the card is near, after scrolling stops (decoding mid-scroll drops frames)
  useEffect(() => {
    if (!near || shown) return
    let cancelled = false
    const stop = whenStill(() => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => !cancelled && setShown(true)
      img.src = url
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [near, shown, url])

  // The turning dish is the menu's main feature, so it also turns when the phone asks for less
  // motion (battery saver / "Remove animations" switch this on): it is a slow, small picture
  // change, and the 3D viewer turns the dish in that case too.
  useEffect(() => {
    const el = sprite.current
    if (!el || !shown) return
    setTurning(el, onScreen && turn)
    return () => setTurning(el, false)
  }, [shown, onScreen, turn])

  return (
    <div
      ref={box}
      aria-hidden
      data-testid="spin"
      data-ready={shown ? 'yes' : 'no'}
      className={`absolute inset-0 transition-opacity duration-500 ${shown ? 'opacity-100' : 'opacity-0'}`}
      style={{ background: 'radial-gradient(ellipse at 50% 60%, #3a2f25 0%, #1b1714 75%)' }}
    >
      {shown && (
        <div
          ref={sprite}
          className="absolute inset-0"
          style={{ backgroundImage: `url("${url}")`, backgroundSize: `${SPIN_COLS * 100}% ${SPIN_ROWS * 100}%`, backgroundRepeat: 'no-repeat', backgroundPosition: '0% 0%' }}
        />
      )}
    </div>
  )
}
