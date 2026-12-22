import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type { MenuItem } from '../data/types'
import { t, tr } from '../i18n'
import { assetUrl } from '../data/storage'
import { formatPrice } from '../lib/util'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { DietMark } from '../customer/DietMark'
import { ViewerEngine, engineCounter, loadModel, preloadModel } from './engine'
import { isLowEnd, prefersReducedMotion } from './device'

/**
 * Full-screen 3D presentation of a dish. Loaded as its own chunk the first time it opens,
 * so Three.js costs nothing until a customer asks for 3D.
 */
/** `actions` adds buttons above the dish info (the QR menu puts "See it on your table" there). */
export default function Viewer3D({ actions }: { actions?: (item: MenuItem) => ReactNode } = {}) {
  const { menu, settings, lang } = useApp()
  const { viewerItemId, browseList, closeViewer, setViewerItem } = useCustomer()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<ViewerEngine | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [progress, setProgress] = useState(0)
  const [showHint, setShowHint] = useState(true)
  const swipe = useRef<number | null>(null)

  // Dishes with a 3D model, in the order the customer was browsing
  const list = useMemo(() => {
    if (!menu) return []
    const withModel = new Set(menu.items.filter((i) => i.modelAssetId).map((i) => i.id))
    const ordered = browseList.filter((id) => withModel.has(id))
    // If what they were browsing has only this dish in 3D, let them move through every 3D dish
    return ordered.length > 1 ? ordered : menu.items.filter((i) => i.modelAssetId).map((i) => i.id)
  }, [menu, browseList])

  const item = menu?.items.find((i) => i.id === viewerItemId)

  // One engine per viewer session
  useEffect(() => {
    if (!canvasRef.current || !settings) return
    const engine = new ViewerEngine(canvasRef.current, {
      autoRotate: settings['viewer.autoRotate'],
      rotateSpeed: settings['viewer.rotateSpeed'],
      lowEnd: isLowEnd(),
      reducedMotion: prefersReducedMotion(),
    })
    engineRef.current = engine
    const w = window as Window & { __viewer?: unknown }
    w.__viewer = { live: () => engineCounter.live, stats: () => engine.stats() }
    const hint = window.setTimeout(() => setShowHint(false), 4500)
    return () => {
      window.clearTimeout(hint)
      engine.dispose()
      engineRef.current = null
    }
  }, [settings])

  // Load and show the current dish; warm up the next one
  useEffect(() => {
    if (!menu || !item?.modelAssetId) return
    const asset = menu.assets[item.modelAssetId]
    const url = assetUrl(asset)
    if (!url) {
      setState('error')
      return
    }
    let cancelled = false
    setState('loading')
    setProgress(0)
    loadModel(url, asset.sizeBytes, (f) => !cancelled && setProgress(f))
      .then((gltf) => {
        if (cancelled || !engineRef.current) return
        engineRef.current.setModel(gltf, item.modelConfig, item.modelConfig.steam ?? 0)
        setState('ready')
        const idx = list.indexOf(item.id)
        const next = menu.items.find((i) => i.id === list[(idx + 1) % list.length])
        const nextAsset = next?.modelAssetId ? menu.assets[next.modelAssetId] : undefined
        const nextUrl = assetUrl(nextAsset)
        if (nextUrl && next?.id !== item.id) preloadModel(nextUrl, nextAsset?.sizeBytes)
      })
      .catch((err) => {
        console.error('3D model failed to load', err)
        if (!cancelled) setState('error')
      })
    return () => {
      cancelled = true
    }
  }, [menu, item, list])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeViewer()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!menu || !settings || !item) return null
  const r = menu.restaurant
  const idx = list.indexOf(item.id)
  const canStep = list.length > 1
  const photo = assetUrl(menu.assets[item.thumbnailAssetId ?? ''])

  function go(delta: 1 | -1) {
    if (!canStep) return
    setViewerItem(list[(idx + delta + list.length) % list.length])
  }

  const onBarDown = (e: PointerEvent) => (swipe.current = e.clientX)
  const onBarUp = (e: PointerEvent) => {
    if (swipe.current === null) return
    const dx = e.clientX - swipe.current
    swipe.current = null
    if (Math.abs(dx) > 80) go(dx < 0 ? 1 : -1)
  }

  return (
    <div className="fixed inset-0 z-50 animate-fade-in" style={{ background: 'radial-gradient(ellipse at 50% 40%, #3a2c20 0%, #120e0b 62%, #070605 100%)' }} data-testid="viewer" data-state={state}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" data-testid="viewer-canvas" />

      {state === 'loading' && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-white/15 border-t-[var(--brand)]" />
          {progress > 0 && <p className="text-sm text-muted">{Math.round(progress * 100)}%</p>}
        </div>
      )}
      {state === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-10 text-center" data-testid="viewer-error">
          {photo && <img src={photo} alt="" className="max-h-[55%] rounded-3xl" />}
          <p className="text-muted">3D model could not be shown. Showing the photo instead.</p>
        </div>
      )}

      {/* Top: close + hint */}
      <button
        onClick={closeViewer}
        className="absolute right-4 top-4 flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-xl text-white sm:right-6 sm:top-6 sm:h-14 sm:w-14 sm:text-2xl"
        aria-label={t(lang, 'close')}
        data-testid="viewer-close"
      >
        ✕
      </button>
      <div className={`pointer-events-none absolute left-1/2 top-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/50 px-4 py-2 text-xs sm:top-7 sm:px-5 sm:text-sm text-cream/90 transition-opacity duration-700 ${showHint && state === 'ready' ? 'opacity-100' : 'opacity-0'}`}>
        {t(lang, 'viewerHint')}
      </div>

      {/* Side arrows */}
      {canStep && (
        <>
          <Arrow side="left" label={t(lang, 'previous')} onClick={() => go(-1)} />
          <Arrow side="right" label={t(lang, 'next')} onClick={() => go(1)} />
        </>
      )}

      {/* Bottom: dish info (swipe here for next / previous) */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-16 sm:px-10 sm:pb-8 sm:pt-20" onPointerDown={onBarDown} onPointerUp={onBarUp}>
        {actions && <div className="mb-4 flex justify-center">{actions(item)}</div>}
        <div key={item.id} className="flex items-end justify-between gap-4 animate-fade-in sm:gap-8">
          <div className="min-w-0 max-w-3xl">
            <div className="flex items-center gap-3">
              <DietMark diet={item.diet} size={22} />
              <h2 className="truncate text-2xl font-semibold tracking-tight text-cream sm:text-4xl" data-testid="viewer-name">
                {tr(item, 'name', lang)}
              </h2>
              {item.isBestseller && (
                <span className="shrink-0 rounded-full px-3 py-1 text-xs font-bold text-white" style={{ background: r.accentColor }}>
                  ★ {t(lang, 'bestseller')}
                </span>
              )}
            </div>
            <p className="mt-2 line-clamp-2 text-sm text-cream/80 sm:text-lg">{tr(item, 'description', lang) || tr(item, 'shortDesc', lang)}</p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-2xl font-semibold sm:text-4xl" style={{ color: r.primaryColor }}>
              {formatPrice(item.priceMinor, r.currencySymbol, r.currencyCode)}
            </p>
            {canStep && (
              <p className="mt-1 text-sm text-muted">
                {idx + 1} / {list.length}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Arrow({ side, label, onClick }: { side: 'left' | 'right'; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className={`absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-3xl leading-none text-white sm:h-16 sm:w-16 sm:text-4xl ${side === 'left' ? 'left-3 sm:left-6' : 'right-3 sm:right-6'}`}
      data-testid={`viewer-${side === 'left' ? 'prev' : 'next'}`}
    >
      {side === 'left' ? '‹' : '›'}
    </button>
  )
}
