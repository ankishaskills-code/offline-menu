import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { t, tr, type StringKey } from '../i18n'
import { assetUrl } from '../data/storage'
import { formatPrice } from '../lib/util'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { DietMark } from './DietMark'
import { SteamOverlay } from './SteamOverlay'
import { AddControl } from './ordering/AddControl'
import { useOrderingOn } from './ordering/useOrdering'
import { hasWebGL } from '../viewer/device'

/**
 * Full-screen item detail: photos on the left, everything about the dish on the right.
 * Swipe the right side (or use the arrows) for the next / previous dish.
 * The "View in 3D" button opens the 3D viewer (Phase 3) when the dish has a model.
 */
export function ItemDetail() {
  const { menu, settings, lang } = useApp()
  const ordering = useOrderingOn()
  const { openItemId, browseList, closeItem, step, openViewer, viewerItemId } = useCustomer()
  const [photo, setPhoto] = useState(0)
  const photosRef = useRef<HTMLDivElement>(null)
  const infoRef = useRef<HTMLDivElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)

  const item = menu?.items.find((i) => i.id === openItemId)

  // New dish: first photo, details scrolled to the top
  useEffect(() => {
    setPhoto(0)
    photosRef.current?.scrollTo({ left: 0 })
    infoRef.current?.scrollTo({ top: 0 })
  }, [openItemId])

  useEffect(() => {
    if (viewerItemId) return // the 3D viewer handles keys while it is open
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeItem()
      if (e.key === 'ArrowRight') step(1)
      if (e.key === 'ArrowLeft') step(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closeItem, step, viewerItemId])

  if (!menu || !settings || !item) return null
  const r = menu.restaurant
  const category = menu.categories.find((c) => c.id === item.categoryId)
  const photoIds = item.imageAssetIds.length ? item.imageAssetIds : item.thumbnailAssetId ? [item.thumbnailAssetId] : []
  const photos = photoIds.map((id) => assetUrl(menu.assets[id])).filter((u): u is string => !!u)
  const allergens = menu.allergens.filter((a) => item.allergenIds.includes(a.id))
  const canStep = browseList.length > 1
  const position = browseList.indexOf(item.id) + 1

  const onPointerDown = (e: PointerEvent) => {
    swipe.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: PointerEvent) => {
    const s = swipe.current
    swipe.current = null
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (Math.abs(dx) > 90 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1)
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-6 animate-fade-in" onClick={closeItem} data-testid="item-detail">
      <div
        key={item.id}
        className="relative grid h-full w-full max-w-6xl grid-cols-2 overflow-hidden rounded-3xl bg-ink-900 shadow-2xl animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Photos */}
        <div className="relative bg-ink-950">
          <div
            ref={photosRef}
            className="flex h-full snap-x snap-mandatory overflow-x-auto"
            style={{ scrollbarWidth: 'none' }}
            onScroll={(e) => {
              const el = e.currentTarget
              setPhoto(Math.round(el.scrollLeft / el.clientWidth))
            }}
          >
            {photos.map((src) => (
              <img key={src} src={src} alt="" decoding="async" className="h-full w-full shrink-0 snap-center object-cover" />
            ))}
          </div>
          {(item.modelConfig.steam ?? 0) > 0 && <SteamOverlay level={item.modelConfig.steam ?? 1} />}
          {photos.length > 1 && (
            <div className="absolute bottom-5 left-0 right-0 flex justify-center gap-2">
              {photos.map((src, k) => (
                <span key={src} className={`h-2 rounded-full transition-all ${k === photo ? 'w-6 bg-cream' : 'w-2 bg-cream/40'}`} />
              ))}
            </div>
          )}
          {item.isBestseller && (
            <span className="absolute left-5 top-5 rounded-full px-4 py-1.5 text-sm font-bold uppercase tracking-wide text-white" style={{ background: r.accentColor }}>
              ★ {t(lang, 'bestseller')}
            </span>
          )}
        </div>

        {/* Details */}
        <div className="flex min-h-0 flex-col" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
          <div ref={infoRef} className="scroll-y flex-1 px-9 pb-6 pt-8">
            <p className="mb-2 text-xs font-semibold caps text-muted">{category ? tr(category, 'name', lang) : ''}</p>
            <div className="flex items-start gap-3">
              <span className="mt-2">
                <DietMark diet={item.diet} size={22} />
              </span>
              <h2 className="text-4xl font-semibold leading-tight tracking-tight" data-testid="detail-name">
                {tr(item, 'name', lang)}
              </h2>
            </div>
            <p className="mt-1 text-sm text-muted">{t(lang, item.diet as StringKey)}</p>
            <div className="mt-4 flex items-center gap-5">
              <p className="text-3xl font-semibold" style={{ color: r.primaryColor }} data-testid="detail-price">
                {formatPrice(item.priceMinor, r.currencySymbol, r.currencyCode)}
              </p>
              {ordering && <AddControl item={item} large />}
            </div>

            {!item.isAvailable && <p className="mt-3 rounded-xl bg-chili/15 px-4 py-2.5 font-medium text-chili">{t(lang, 'unavailable')}</p>}

            <div className="mt-5 flex flex-wrap gap-2">
              <Meta>
                {item.spiceLevel ? '🌶️'.repeat(item.spiceLevel) + ' ' : ''}
                {t(lang, `spice${item.spiceLevel}` as StringKey)}
              </Meta>
              {settings['ui.showPrepTime'] && item.prepTimeMin ? (
                <Meta>
                  ⏱ {t(lang, 'prepTime')} {item.prepTimeMin} {t(lang, 'mins')}
                </Meta>
              ) : null}
              {item.serves ? (
                <Meta>
                  🍽 {t(lang, 'serves')} {item.serves}
                </Meta>
              ) : null}
              {item.calories ? (
                <Meta>
                  {item.calories} {t(lang, 'kcal')}
                </Meta>
              ) : null}
            </div>

            <p className="mt-6 text-lg leading-relaxed text-cream/90">{tr(item, 'description', lang) || tr(item, 'shortDesc', lang)}</p>

            {item.ingredients.length > 0 && (
              <>
                <h3 className="mb-3 mt-7 text-xs font-semibold caps text-muted">{t(lang, 'ingredients')}</h3>
                <div className="flex flex-wrap gap-2" data-testid="detail-ingredients">
                  {item.ingredients.map((ing, k) => (
                    <span key={k} className="rounded-full bg-ink-800 px-3.5 py-1.5 text-sm">
                      {tr(ing, 'name', lang)}
                    </span>
                  ))}
                </div>
              </>
            )}

            {settings['ui.showAllergens'] && (
              <>
                <h3 className="mb-3 mt-7 text-xs font-semibold caps text-muted">{t(lang, 'allergens')}</h3>
                {allergens.length ? (
                  <div className="flex flex-wrap gap-2" data-testid="detail-allergens">
                    {allergens.map((a) => (
                      <span key={a.id} className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3.5 py-1.5 text-sm text-amber-200">
                        {a.icon} {tr(a, 'name', lang)}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted">{t(lang, 'noAllergens')}</p>
                )}
                <p className="mt-3 text-xs text-muted">{t(lang, 'allergenNote')}</p>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 border-t border-ink-700 px-9 py-5">
            {item.modelAssetId && hasWebGL() && (
              <button
                onClick={() => openViewer(item.id)}
                className="rounded-full px-7 py-3.5 text-base font-semibold text-ink-950" style={{ background: r.primaryColor }}
                data-testid="view-3d"
              >
                {t(lang, 'view3d')}
              </button>
            )}
            {canStep && (
              <div className="ml-auto flex items-center gap-3">
                <NavButton label={t(lang, 'previous')} onClick={() => step(-1)} testId="detail-prev">
                  ‹
                </NavButton>
                <span className="min-w-[3.5rem] text-center text-sm text-muted">
                  {position} / {browseList.length}
                </span>
                <NavButton label={t(lang, 'next')} onClick={() => step(1)} testId="detail-next">
                  ›
                </NavButton>
              </div>
            )}
          </div>
        </div>

        <button
          onClick={closeItem}
          className="absolute right-4 top-4 flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-2xl text-white"
          aria-label={t(lang, 'close')}
          data-testid="detail-close"
        >
          ✕
        </button>
      </div>
    </div>
  )
}

function Meta({ children }: { children: ReactNode }) {
  return <span className="rounded-full bg-ink-800 px-3.5 py-1.5 text-sm text-cream/90">{children}</span>
}

function NavButton({ label, onClick, children, testId }: { label: string; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button onClick={onClick} aria-label={label} className="flex h-12 w-12 items-center justify-center rounded-full bg-ink-800 text-3xl leading-none text-cream" data-testid={testId}>
      {children}
    </button>
  )
}
