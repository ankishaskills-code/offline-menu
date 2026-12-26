import { useEffect, useRef, useState } from 'react'

export type PhotoMotion = 'zoom' | 'turn' | 'none'

/**
 * A dish photo that gently moves, for dishes without a 3D model:
 *   zoom  slow push-in and back (works for any photo)
 *   turn  the round plate turns slowly (for photos taken from above), over a blurred copy
 * Only transform animations (done by the GPU), and only while the photo is on screen.
 */
export function MovingPhoto({ src, motion = 'zoom', eager }: { src: string; motion?: PhotoMotion; eager?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [onScreen, setOnScreen] = useState(false)

  useEffect(() => {
    const el = box.current
    if (!el || motion === 'none' || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [motion])

  const load = eager ? 'eager' : 'lazy'
  const paused = onScreen ? '' : 'motion-paused'
  if (motion === 'turn') {
    return (
      <div ref={box} className={`absolute inset-0 overflow-hidden ${paused}`} data-testid="moving-photo" data-motion="turn">
        <img src={src} alt="" loading={load} decoding="async" className="absolute inset-0 h-full w-full scale-110 object-cover blur-md brightness-50" />
        <div className="absolute left-1/2 top-1/2 aspect-square h-[94%] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full shadow-2xl">
          <img src={src} alt="" loading={load} decoding="async" className="plate-turn h-full w-full object-cover" />
        </div>
      </div>
    )
  }
  return (
    <div ref={box} className={`absolute inset-0 overflow-hidden ${paused}`} data-testid="moving-photo" data-motion={motion}>
      <img src={src} alt="" loading={load} decoding="async" className={`h-full w-full object-cover ${motion === 'zoom' ? 'photo-zoom' : ''}`} />
    </div>
  )
}
