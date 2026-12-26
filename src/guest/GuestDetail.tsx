import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { t, tr, type StringKey } from '../i18n'
import { assetUrl } from '../data/storage'
import { formatPrice } from '../lib/util'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { DietMark } from '../customer/DietMark'
import { SteamOverlay } from '../customer/SteamOverlay'
import { hasWebGL } from '../viewer/device'
import { ArButton } from './ArButton'
import { GuestSpin } from './GuestSpin'
import { MovingPhoto } from './MovingPhoto'
import { PriceFrom } from './GuestMenu'
import { g } from './strings'
import { dietsOf, dishAvailable, shownVariants } from '../lib/variants'
import { priceView, untilText, whenText } from '../lib/offers'
import { useIndiaNow } from './useIndiaNow'

/** A dish full screen on the phone: turning dish on top, then everything about it. */
export function GuestDetail({ spins }: { spins: Record<string, string> }) {
  const { menu, settings, lang } = useApp()
  const { openItemId, browseList, closeItem, step, openViewer } = useCustomer()
  const diet = useCustomer((x) => x.filters.diet)
  const now = useIndiaNow()
  const scrollRef = useRef<HTMLDivElement>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [openItemId])

  const item = menu?.items.find((i) => i.id === openItemId)
  if (!menu || !settings || !item) return null
  const r = menu.restaurant
  const photo = assetUrl(menu.assets[item.thumbnailAssetId ?? ''])
  const spin = spins[item.id]
  const category = menu.categories.find((c) => c.id === item.categoryId)
  const allergens = menu.allergens.filter((a) => item.allergenIds.includes(a.id))
  const canStep = browseList.length > 1
  const position = browseList.indexOf(item.id) + 1
  const steam = item.modelConfig.steam ?? 0
  // Under the Veg filter only the veg options show (Chowmein: Veg and Paneer)
  const opts = shownVariants(item, diet)
  const pv = priceView(item, opts, menu.offers, now)
  const money = (m: number) => formatPrice(m, r.currencySymbol, r.currencyCode)

  const onDown = (e: PointerEvent) => (swipe.current = { x: e.clientX, y: e.clientY })
  const onUp = (e: PointerEvent) => {
    const s = swipe.current
    swipe.current = null
    if (!s || !canStep) return
    const dx = e.clientX - s.x
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(e.clientY - s.y) * 1.5) step(dx < 0 ? 1 : -1)
  }

  return (
    <div ref={scrollRef} className="scroll-y fixed inset-0 z-40 bg-ink-950 animate-fade-in" data-testid="item-detail">
      <div key={item.id} className="mx-auto min-h-full max-w-xl animate-pop-in pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {/* Turning dish (or photo) */}
        <div className="relative aspect-[4/3] w-full bg-ink-800" onPointerDown={onDown} onPointerUp={onUp}>
          {photo && (spin || !settings['menu.spinCards'] ? <img src={photo} alt="" className="h-full w-full object-cover" /> : <MovingPhoto src={photo} motion={item.photoMotion} eager />)}
          {spin && settings['menu.spinCards'] && <GuestSpin url={spin} eager />}
          {steam > 0 && <SteamOverlay level={steam} />}
          {item.isBestseller && (
            <span className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide text-white" style={{ background: r.accentColor }}>
              ★ {t(lang, 'bestseller')}
            </span>
          )}
          <button
            onClick={closeItem}
            className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-xl text-white"
            aria-label={t(lang, 'close')}
            data-testid="detail-close"
          >
            ✕
          </button>
          {item.modelAssetId && (
            <div className="absolute bottom-3 left-0 right-0 flex flex-wrap justify-center gap-2 px-3">
              {hasWebGL() && (
                <button
                  onClick={() => openViewer(item.id)}
                  className="flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold text-ink-950 shadow-lg"
                  style={{ background: r.primaryColor }}
                  data-testid="view-3d"
                >
                  <span aria-hidden>⟲</span> {t(lang, 'view3d')}
                </button>
              )}
              <ArButton item={item} variant="glass" />
            </div>
          )}
        </div>

        <div className="px-5 pt-5">
          <p className="mb-1 text-[11px] font-semibold caps text-muted">{category ? tr(category, 'name', lang) : ''}</p>
          <div className="flex items-start gap-2.5">
            <span className="mt-1.5 flex gap-1">
              {dietsOf(item).map((d) => (
                <DietMark key={d} diet={d} size={18} />
              ))}
            </span>
            <h2 className="text-2xl font-semibold leading-tight tracking-tight" data-testid="detail-name">
              {tr(item, 'name', lang)}
            </h2>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-3">
            <p className="text-2xl font-semibold" style={{ color: r.primaryColor }} data-testid="detail-price">
              {pv.was !== null && <s className="text-lg font-normal text-muted">{money(pv.was)}</s>}{' '}
              {opts.length ? <PriceFrom lang={lang} price={money(pv.price)} count={opts.length} /> : money(pv.price)}
            </p>
            {!opts.length && <p className="text-sm text-muted">{t(lang, item.diet as StringKey)}</p>}
          </div>

          {pv.deal && (
            <p className="mt-3 rounded-xl bg-chili/15 px-4 py-2.5 text-sm font-semibold text-chili" data-testid="detail-offer">
              🔥 {tr(pv.deal.offer, 'label', lang)}
              {untilText(pv.deal.offer, lang) && <span className="font-normal"> · {untilText(pv.deal.offer, lang)}</span>}
            </p>
          )}
          {pv.teaser && (
            <p className="mt-3 rounded-xl px-4 py-2.5 text-sm font-medium" style={{ background: `${r.accentColor}22`, color: r.accentColor }} data-testid="detail-teaser">
              🔥 {tr(pv.teaser.offer, 'label', lang)} · {whenText(pv.teaser.offer, lang)}: {pv.teaserVariant ? `${tr(pv.teaserVariant, 'name', lang)} ` : ''}
              {money(pv.teaser.now)}
            </p>
          )}

          {opts.length > 0 && (
            <div className="mt-4 overflow-hidden rounded-2xl bg-ink-800" data-testid="variants">
              <p className="px-4 pb-1 pt-3 text-[11px] font-semibold caps text-muted">{g(lang, 'choose')}</p>
              <ul className="divide-y divide-ink-700">
                {pv.variants.map(({ v, deal }) => (
                  <li key={v.id} className={`flex items-center gap-3 px-4 py-3 ${v.isAvailable ? '' : 'opacity-50'}`} data-testid="variant">
                    <DietMark diet={v.diet} size={14} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{tr(v, 'name', lang)}</span>
                      {!v.isAvailable && <span className="block text-xs text-chili">{t(lang, 'unavailable')}</span>}
                    </span>
                    <span className="font-semibold" style={{ color: r.primaryColor }} data-testid="variant-price">
                      {deal && <s className="text-xs font-normal text-muted">{money(deal.was)}</s>}{' '}
                      {money(deal?.now ?? v.priceMinor)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!dishAvailable(item) && <p className="mt-3 rounded-xl bg-chili/15 px-4 py-2.5 text-sm font-medium text-chili">{t(lang, 'unavailable')}</p>}

          <div className="mt-4 flex flex-wrap gap-2">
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

          <p className="mt-5 leading-relaxed text-cream/90">{tr(item, 'description', lang) || tr(item, 'shortDesc', lang)}</p>

          {item.ingredients.length > 0 && (
            <>
              <h3 className="mb-2 mt-6 text-[11px] font-semibold caps text-muted">{t(lang, 'ingredients')}</h3>
              <div className="flex flex-wrap gap-2" data-testid="detail-ingredients">
                {item.ingredients.map((ing, k) => (
                  <span key={k} className="rounded-full bg-ink-800 px-3 py-1 text-sm">
                    {tr(ing, 'name', lang)}
                  </span>
                ))}
              </div>
            </>
          )}

          {settings['ui.showAllergens'] && (
            <>
              <h3 className="mb-2 mt-6 text-[11px] font-semibold caps text-muted">{t(lang, 'allergens')}</h3>
              {allergens.length ? (
                <div className="flex flex-wrap gap-2" data-testid="detail-allergens">
                  {allergens.map((a) => (
                    <span key={a.id} className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-sm text-amber-200">
                      {a.icon} {tr(a, 'name', lang)}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">{t(lang, 'noAllergens')}</p>
              )}
              <p className="mt-2 text-xs text-muted">{t(lang, 'allergenNote')}</p>
            </>
          )}

          {canStep && (
            <div className="mt-8 flex items-center justify-between">
              <NavButton label={t(lang, 'previous')} onClick={() => step(-1)} testId="detail-prev">
                ‹
              </NavButton>
              <span className="text-sm text-muted">
                {position} / {browseList.length}
              </span>
              <NavButton label={t(lang, 'next')} onClick={() => step(1)} testId="detail-next">
                ›
              </NavButton>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Meta({ children }: { children: ReactNode }) {
  return <span className="rounded-full bg-ink-800 px-3 py-1 text-sm text-cream/90">{children}</span>
}

function NavButton({ label, onClick, children, testId }: { label: string; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button onClick={onClick} aria-label={label} className="flex h-12 w-12 items-center justify-center rounded-full bg-ink-800 text-3xl leading-none text-cream" data-testid={testId}>
      {children}
    </button>
  )
}
