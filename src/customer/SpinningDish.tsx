import { useEffect, useRef, useState } from 'react'
import type { Asset, ModelConfig } from '../data/types'
import { prefersReducedMotion } from '../viewer/device'
import { SPIN_COLS, SPIN_ROWS, setTurning, whenStill } from '../viewer/spinTicker'

/**
 * The dish turning on its menu card. Until its pictures are ready (made once per model, while
 * nobody is touching the tablet) the card shows the photo underneath. Only cards on screen turn.
 */
export function SpinningDish({ asset, config, turn }: { asset: Asset; config: ModelConfig; turn: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const sprite = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // Ask for the pictures once the card comes near the screen
  useEffect(() => {
    if (!visible || url) return
    let cancelled = false
    let stop = () => {}
    void import('../viewer/spin').then(({ requestSpin, prioritiseSpin }) => {
      prioritiseSpin(asset, config)
      void requestSpin(asset, config).then((u) => {
        // Show the sheet only once scrolling has stopped (decoding it mid-scroll drops frames)
        if (!cancelled && u) stop = whenStill(() => !cancelled && setUrl(u))
      })
    })
    return () => {
      cancelled = true
      stop()
    }
  }, [visible, url, asset, config])

  useEffect(() => {
    const el = sprite.current
    if (!el || !url) return
    setTurning(el, visible && turn && !prefersReducedMotion())
    return () => setTurning(el, false)
  }, [url, visible, turn])

  return (
    <div
      ref={box}
      aria-hidden
      data-testid="spin"
      data-ready={url ? 'yes' : 'no'}
      className={`absolute inset-0 transition-opacity duration-500 ${url ? 'opacity-100' : 'opacity-0'}`}
      style={{ background: 'radial-gradient(ellipse at 50% 60%, #3a2f25 0%, #1b1714 75%)' }}
    >
      {url && (
        <div
          ref={sprite}
          className="absolute inset-0"
          style={{ backgroundImage: `url("${url}")`, backgroundSize: `${SPIN_COLS * 100}% ${SPIN_ROWS * 100}%`, backgroundRepeat: 'no-repeat', backgroundPosition: '0% 0%' }}
        />
      )}
    </div>
  )
}
