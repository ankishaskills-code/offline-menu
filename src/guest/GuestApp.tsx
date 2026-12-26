import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { ArButton } from './ArButton'
import { GuestDetail } from './GuestDetail'
import { GuestMenu } from './GuestMenu'
import { GuestOrderLayer } from './GuestOrder'
import { useGuestOrder } from './guestOrder'
import { toGuestMenu } from './guestFile'
import { menuFileUrl, readTarget } from './source'
import { g } from './strings'

// Three.js is downloaded only when a guest first opens a dish in 3D
const Viewer3D = lazy(() => import('../viewer/Viewer3D'))

type Load = { state: 'loading' } | { state: 'ready'; spins: Record<string, string> } | { state: 'missing' } | { state: 'failed' }

/** The QR menu on a guest's own phone. */
export function GuestApp() {
  const target = useRef(readTarget()).current
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const { menu, lang } = useApp()
  const { openItemId, viewerItemId } = useCustomer()

  const fetchMenu = useCallback(async () => {
    setLoad({ state: 'loading' })
    const url = menuFileUrl(target.slug)
    try {
      // A fresh copy every time, so a price changed a minute ago shows (also past CDN caches)
      const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}v=${Date.now()}`, { cache: 'no-store' })
      // Cloud storage answers 400 for a file that isn't there (a restaurant that hasn't published)
      if (res.status === 404 || res.status === 403 || res.status === 400) return setLoad({ state: 'missing' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const { menu, settings, spins } = toGuestMenu(await res.json(), url)
      // A guest's phone may be set to Hindi
      const phoneHi = navigator.languages?.some((l) => l.toLowerCase().startsWith('hi'))
      if (phoneHi && settings['ui.languages'].includes('hi')) settings['ui.defaultLanguage'] = 'hi'
      useApp.getState().loadGuest(menu, settings)
      useGuestOrder.getState().init(target.slug, target.table)
      useCustomer.getState().enterMenu()
      document.title = `${menu.restaurant.name} · Menu`
      setLoad({ state: 'ready', spins })
    } catch (err) {
      console.error('menu', err)
      setLoad({ state: 'failed' })
    }
  }, [target.slug])

  useEffect(() => {
    void fetchMenu()
  }, [fetchMenu])

  useBackButton()

  if (load.state === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center" data-testid="guest-loading">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-gold" />
      </div>
    )
  }
  if (load.state !== 'ready' || !menu) {
    const hiPhone = navigator.languages?.some((l) => l.toLowerCase().startsWith('hi'))
    const l = hiPhone ? 'hi' : 'en'
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center" data-testid="guest-error">
        <p className="text-lg font-semibold">{load.state === 'missing' ? g(l, 'notFound') : g(l, 'loadFailed')}</p>
        {load.state === 'missing' ? (
          <p className="text-sm text-muted">{g(l, 'notFoundHint')}</p>
        ) : (
          <button onClick={fetchMenu} className="rounded-full bg-gold px-6 py-3 font-semibold text-ink-950">
            {l === 'hi' ? 'फिर कोशिश करें' : 'Try again'}
          </button>
        )}
      </div>
    )
  }

  const style = { '--brand': menu.restaurant.primaryColor, '--accent': menu.restaurant.accentColor } as CSSProperties
  return (
    <div style={style} lang={lang}>
      <GuestMenu table={target.table} spins={load.spins} />
      {openItemId && <GuestDetail spins={load.spins} />}
      {!viewerItemId && <GuestOrderLayer />}
      {viewerItemId && (
        <Suspense fallback={<div className="fixed inset-0 z-50 bg-ink-950" />}>
          <Viewer3D actions={(item) => <ArButton item={item} variant="glass" />} />
        </Suspense>
      )}
    </div>
  )
}

/**
 * The phone's Back button closes the 3D view, then the dish, instead of leaving the menu.
 * Each open layer adds a history entry; closing with ✕ removes it again.
 */
function useBackButton() {
  const { openItemId, viewerItemId } = useCustomer()
  const depth = (openItemId ? 1 : 0) + (viewerItemId ? 1 : 0)
  const prev = useRef(0)
  const fromPop = useRef(false)
  const skipPops = useRef(0)

  useEffect(() => {
    const onPop = () => {
      if (skipPops.current > 0) {
        skipPops.current--
        return
      }
      const c = useCustomer.getState()
      fromPop.current = true
      if (c.viewerItemId) c.closeViewer()
      else if (c.openItemId) c.closeItem()
      else fromPop.current = false
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    const before = prev.current
    prev.current = depth
    if (depth > before) {
      for (let i = before; i < depth; i++) history.pushState({ layer: i + 1 }, '')
    } else if (depth < before) {
      if (fromPop.current) fromPop.current = false
      else {
        skipPops.current += before - depth
        history.go(depth - before)
      }
    }
    document.body.style.overflow = depth ? 'hidden' : ''
  }, [depth])
}
