import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LANG_LABEL, t, tr } from '../i18n'
import { assetUrl } from '../data/storage'
import type { MenuItem } from '../data/types'
import { filterItems, groupByCategory, isFiltering, type DietFilter } from '../lib/menuFilter'
import { formatPrice } from '../lib/util'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { DietMark, SpiceLevel } from '../customer/DietMark'
import { SteamOverlay } from '../customer/SteamOverlay'
import { GuestSpin } from './GuestSpin'
import { MovingPhoto } from './MovingPhoto'
import { dietsOf, dishAvailable, shownVariants } from '../lib/variants'
import { priceView, whenText } from '../lib/offers'
import { useIndiaNow } from './useIndiaNow'
import { g, PLATFORM_NAME } from './strings'

/** Portrait phone menu: restaurant header, sticky search + categories, dishes in two columns. */
export function GuestMenu({ table, spins }: { table: string; spins: Record<string, string> }) {
  const { menu, settings, lang, setLang } = useApp()
  const { filters, setFilters, clearFilters, openItem } = useCustomer()
  const now = useIndiaNow()
  const [activeCat, setActiveCat] = useState<string | null>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const chipsRef = useRef<HTMLDivElement>(null)

  const visible = useMemo(() => (menu ? filterItems(menu.items, menu.categories, filters) : []), [menu, filters])
  const sections = useMemo(() => (menu ? groupByCategory(visible, menu.categories) : []), [menu, visible])
  const browseIds = useMemo(() => sections.flatMap((s) => s.items.map((i) => i.id)), [sections])
  // Dishes with an offer on right now (for the strip at the top)
  const deals = useMemo(
    () =>
      (menu?.offers?.length ? visible : [])
        .filter((i) => i.isAvailable)
        .map((item) => ({ item, pv: priceView(item, shownVariants(item, filters.diet), menu?.offers, now) }))
        .filter((x) => x.pv.deal)
        .slice(0, 20),
    [menu, visible, filters.diet, now],
  )

  // Highlight the category in view and keep its chip visible
  useEffect(() => {
    const top = (barRef.current?.offsetHeight ?? 120) + 8
    const obs = new IntersectionObserver(
      (entries) => {
        const first = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (first) setActiveCat((first.target as HTMLElement).dataset.cat ?? null)
      },
      { rootMargin: `-${top}px 0px -65% 0px` },
    )
    document.querySelectorAll('[data-cat]').forEach((el) => obs.observe(el))
    return () => obs.disconnect()
  }, [sections])

  useEffect(() => {
    const chip = chipsRef.current?.querySelector<HTMLElement>(`[data-chip="${activeCat}"]`)
    chip?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [activeCat])

  if (!menu || !settings) return null
  const r = menu.restaurant
  const logo = assetUrl(menu.assets[r.logoAssetId ?? ''])
  const cover = assetUrl(menu.assets[r.coverAssetId ?? ''])

  const jumpTo = (catId: string) => {
    const el = document.querySelector<HTMLElement>(`[data-cat="${catId}"]`)
    if (!el) return
    const y = el.getBoundingClientRect().top + window.scrollY - (barRef.current?.offsetHeight ?? 0) - 4
    window.scrollTo({ top: y, behavior: 'smooth' })
    setActiveCat(catId)
  }

  const dietChip = (value: DietFilter, label: string, testId: string) => (
    <Chip active={filters.diet === value} onClick={() => setFilters({ diet: filters.diet === value ? 'all' : value })} testId={testId}>
      {label}
    </Chip>
  )

  return (
    <div className="min-h-full pb-10" data-testid="guest-menu">
      {/* Restaurant header */}
      <header className="relative overflow-hidden px-5 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        {cover ? (
          <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />
        ) : (
          <div className="absolute inset-0" style={{ background: `radial-gradient(120% 90% at 0% 0%, ${r.primaryColor}33 0%, transparent 60%)` }} />
        )}
        <div className="relative flex items-center gap-3">
          {logo && <img src={logo} alt="" className="h-14 w-14 shrink-0 rounded-full" />}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-semibold leading-tight" style={{ color: r.primaryColor }} data-testid="guest-name">
              {tr(r, 'name', lang)}
            </h1>
            <p className="truncate text-sm text-muted">{tr(r, 'tagline', lang)}</p>
          </div>
          {settings['ui.languages'].length > 1 && (
            <div className="flex shrink-0 rounded-full bg-ink-800 p-1" role="group" aria-label="Language">
              {settings['ui.languages'].map((l) => (
                <button
                  key={l}
                  onClick={() => setLang(l)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${lang === l ? 'text-ink-950' : 'text-muted'}`}
                  style={lang === l ? { background: r.primaryColor } : undefined}
                  data-testid={`lang-${l}`}
                >
                  {LANG_LABEL[l]}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="relative mt-3 flex items-center gap-2 text-xs text-muted">
          {table && (
            <span className="rounded-full border border-ink-600 bg-ink-900/80 px-3 py-1 font-semibold text-cream" data-testid="table-label">
              {g(lang, 'table')} {table}
            </span>
          )}
          {menu.items.some((i) => i.modelAssetId) && <span className="truncate">✨ {g(lang, 'turnHint')}</span>}
        </div>
      </header>

      {/* Sticky: search, categories, filters */}
      <div ref={barRef} className="sticky top-0 z-20 border-b border-ink-700 bg-ink-950/95 pb-2 pt-2 backdrop-blur">
        <div className="relative mx-4">
          <SearchIcon />
          <input
            value={filters.query}
            onChange={(e) => setFilters({ query: e.target.value })}
            placeholder={t(lang, 'search')}
            enterKeyHint="search"
            type="search"
            className="w-full select-text rounded-full border border-ink-600 bg-ink-800 py-2.5 pl-10 pr-4 text-[16px] text-cream outline-none placeholder:text-muted focus:border-gold"
            data-testid="search"
          />
        </div>
        <div ref={chipsRef} className="scroll-x mt-2 flex gap-2 px-4" data-testid="categories">
          {sections.map(({ category }) => {
            const active = activeCat === category.id
            return (
              <button
                key={category.id}
                data-chip={category.id}
                onClick={() => jumpTo(category.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${active ? 'text-ink-950' : 'bg-ink-800 text-cream/80'}`}
                style={active ? { background: r.primaryColor } : undefined}
              >
                {tr(category, 'name', lang)}
              </button>
            )
          })}
        </div>
        <div className="scroll-x mt-2 flex gap-2 px-4">
          {dietChip('veg', t(lang, 'filterVeg'), 'filter-veg')}
          {dietChip('non_veg', t(lang, 'filterNonVeg'), 'filter-nonveg')}
          <Chip active={filters.bestsellerOnly} onClick={() => setFilters({ bestsellerOnly: !filters.bestsellerOnly })} testId="filter-bestseller">
            ★ {t(lang, 'filterBestseller')}
          </Chip>
          <Chip active={filters.mildOnly} onClick={() => setFilters({ mildOnly: !filters.mildOnly })} testId="filter-mild">
            {t(lang, 'filterMild')}
          </Chip>
          {isFiltering(filters) && (
            <button onClick={clearFilters} className="shrink-0 px-2 text-xs font-semibold" style={{ color: r.primaryColor }} data-testid="clear-filters">
              {t(lang, 'clearFilters')}
            </button>
          )}
        </div>
      </div>

      <main className="px-4">
        {deals.length > 0 && (
          <section className="pt-5" data-testid="today-offers">
            <h2 className="mb-2 text-sm font-semibold">🔥 {g(lang, 'todaysOffers')}</h2>
            <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
              {deals.map(({ item, pv }) => (
                <button
                  key={item.id}
                  onClick={() => openItem(item.id, browseIds)}
                  className="w-44 shrink-0 rounded-2xl border border-chili/40 bg-chili/10 p-3 text-left active:scale-[0.97]"
                  data-testid="offer-chip"
                >
                  <span className="block truncate text-[11px] font-bold uppercase tracking-wide text-chili">{tr(pv.deal!.offer, 'label', lang)}</span>
                  <span className="block truncate text-sm font-semibold">{tr(item, 'name', lang)}</span>
                  <span className="text-sm">
                    {pv.was !== null && <s className="text-xs text-muted">{formatPrice(pv.was, r.currencySymbol, r.currencyCode)}</s>}{' '}
                    <b style={{ color: r.primaryColor }}>{formatPrice(pv.price, r.currencySymbol, r.currencyCode)}</b>
                  </span>
                  <span className="block truncate text-[11px] text-muted">{whenText(pv.deal!.offer, lang)}</span>
                </button>
              ))}
            </div>
          </section>
        )}
        {sections.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <p className="text-muted">{t(lang, 'noResults')}</p>
            <button onClick={clearFilters} className="rounded-full px-6 py-3 font-semibold text-ink-950" style={{ background: r.primaryColor }}>
              {t(lang, 'clearFilters')}
            </button>
          </div>
        ) : (
          sections.map(({ category, items }) => (
            <section key={category.id} data-cat={category.id} className="pt-6" data-testid="section">
              <h2 className="text-lg font-semibold tracking-tight">{tr(category, 'name', lang)}</h2>
              <p className="mb-3 text-xs text-muted">{tr(category, 'description', lang)}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {items.map((item) => (
                  <GuestCard key={item.id} item={item} spin={settings['menu.spinCards'] ? spins[item.id] : undefined} onOpen={() => openItem(item.id, browseIds)} />
                ))}
              </div>
            </section>
          ))
        )}
      </main>

      <footer className="mt-10 space-y-2 px-5 text-center text-xs text-muted">
        {r.address && <p>{r.address}</p>}
        {r.phone && (
          <a href={`tel:${r.phone.replace(/[^+\d]/g, '')}`} className="inline-block rounded-full border border-ink-600 px-4 py-2 text-cream">
            📞 {g(lang, 'call')} {r.phone}
          </a>
        )}
        <p className="pt-4 opacity-70">
          {g(lang, 'poweredBy')} <span className="font-semibold">{PLATFORM_NAME}</span>
        </p>
      </footer>
    </div>
  )
}

const GuestCard = memo(function GuestCard({ item, spin, onOpen }: { item: MenuItem; spin?: string; onOpen: () => void }) {
  const { menu, settings, lang } = useApp()
  const diet = useCustomer((s) => s.filters.diet)
  const now = useIndiaNow()
  if (!menu || !settings) return null
  const r = menu.restaurant
  const money = (m: number) => formatPrice(m, r.currencySymbol, r.currencyCode)
  // Cards use the photo's small copy when there is one (much less mobile data)
  const photo = menu.assets[item.thumbnailAssetId ?? '']
  const img = assetUrl(menu.assets[photo?.thumbAssetId ?? ''] ?? photo)
  const moving = settings['menu.spinCards']
  const steam = item.modelConfig.steam ?? 0
  const opts = shownVariants(item, diet)
  const pv = priceView(item, opts, menu.offers, now)
  return (
    <button
      onClick={onOpen}
      className={`relative overflow-hidden rounded-2xl bg-ink-800 text-left transition-transform active:scale-[0.97] ${dishAvailable(item) ? '' : 'opacity-50'}`}
      data-testid="item-card"
    >
      <div className="relative aspect-[4/3] bg-ink-700">
        {img && (spin || !moving ? <img src={img} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" /> : <MovingPhoto src={img} motion={item.photoMotion} />)}
        {spin && <GuestSpin url={spin} turn={settings['viewer.autoRotate']} />}
        {steam > 0 && !spin && moving && <SteamOverlay level={Math.min(steam, 2)} />}
        {item.isBestseller && (
          <span className="absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white" style={{ background: r.accentColor }}>
            ★ {t(lang, 'bestseller')}
          </span>
        )}
        {item.modelAssetId && <span className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">3D</span>}
        {pv.deal && (
          <span className="absolute bottom-2 left-2 max-w-[90%] truncate rounded-full bg-chili px-2 py-0.5 text-[10px] font-bold text-white shadow" data-testid="offer-badge">
            🔥 {tr(pv.deal.offer, 'label', lang)}
          </span>
        )}
      </div>
      <div className="space-y-1 p-3">
        <div className="flex items-center gap-1.5">
          {dietsOf(item).map((d) => (
            <DietMark key={d} diet={d} size={14} />
          ))}
          <h3 className="truncate text-sm font-semibold">{tr(item, 'name', lang)}</h3>
        </div>
        <p className="line-clamp-2 min-h-[2rem] text-xs leading-4 text-muted">{tr(item, 'shortDesc', lang)}</p>
        <div className="flex items-center justify-between pt-0.5">
          <span className="text-sm font-semibold" style={{ color: r.primaryColor }} data-testid="card-price">
            {pv.was !== null && (
              <s className="text-xs font-normal text-muted" data-testid="card-was">
                {money(pv.was)}
              </s>
            )}{' '}
            {opts.length ? <PriceFrom lang={lang} price={money(pv.price)} count={opts.length} /> : money(pv.price)}
          </span>
          <span className="text-xs">
            <SpiceLevel level={item.spiceLevel} />
          </span>
        </div>
        {pv.teaser && (
          <p className="text-[11px] font-medium leading-4" style={{ color: r.accentColor }} data-testid="offer-teaser">
            🔥 {whenText(pv.teaser.offer, lang)}: {pv.teaserVariant ? `${tr(pv.teaserVariant, 'name', lang)} ` : ''}
            {money(pv.teaser.now)}
          </p>
        )}
        {!dishAvailable(item) && <p className="text-xs font-medium text-chili">{t(lang, 'unavailable')}</p>}
      </div>
    </button>
  )
})

function Chip({ active, onClick, children, testId }: { active: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${active ? 'border-cream bg-cream text-ink-950' : 'border-ink-600 text-cream/90'}`}
      data-testid={testId}
    >
      {children}
    </button>
  )
}

function SearchIcon() {
  return (
    <svg className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
    </svg>
  )
}

/** "from ₹120 · 4 options" (Hindi: "₹120 से शुरू · 4 विकल्प") */
export function PriceFrom({ lang, price, count }: { lang: 'en' | 'hi'; price: string; count: number }) {
  return (
    <>
      {lang === 'hi' ? `${price} ${g(lang, 'from')}` : `${g(lang, 'from')} ${price}`}{' '}
      <span className="text-[11px] font-normal text-muted">
        · {count} {lang === 'en' && count === 1 ? 'option' : g(lang, 'options')}
      </span>
    </>
  )
}
