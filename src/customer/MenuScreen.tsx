import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LANG_LABEL, t, tr } from '../i18n'
import { assetUrl } from '../data/storage'
import { filterItems, groupByCategory, isFiltering, type DietFilter } from '../lib/menuFilter'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { ItemCard } from './ItemCard'
import { useLongPress } from './useLongPress'

/**
 * Landscape menu: category sidebar on the left, all dishes grouped by category on the right.
 * Tapping a category scrolls to it; scrolling highlights the category in view.
 */
export function MenuScreen() {
  const { menu, settings, lang, setLang, openPin } = useApp()
  const adminPress = useLongPress(openPin)
  const { filters, setFilters, clearFilters, openItem, resetCount } = useCustomer()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [activeCat, setActiveCat] = useState<string | null>(null)

  const visible = useMemo(() => (menu ? filterItems(menu.items, menu.categories, filters) : []), [menu, filters])
  const sections = useMemo(() => (menu ? groupByCategory(visible, menu.categories) : []), [menu, visible])
  const browseIds = useMemo(() => sections.flatMap((s) => s.items.map((i) => i.id)), [sections])
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of menu?.items ?? []) m.set(i.categoryId, (m.get(i.categoryId) ?? 0) + 1)
    return m
  }, [menu])

  // Back to the top after an idle reset
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [resetCount])

  // Highlight the category whose section is at the top of the list
  useEffect(() => {
    const root = scrollRef.current
    if (!root) return
    const obs = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (top) setActiveCat((top.target as HTMLElement).dataset.cat ?? null)
      },
      { root, rootMargin: '0px 0px -75% 0px', threshold: 0 },
    )
    root.querySelectorAll('[data-cat]').forEach((el) => obs.observe(el))
    return () => obs.disconnect()
  }, [sections])

  if (!menu || !settings) return null
  const r = menu.restaurant
  const logo = assetUrl(menu.assets[r.logoAssetId ?? ''])
  const filtering = isFiltering(filters)

  const jumpTo = (catId: string) => {
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-cat="${catId}"]`)
    if (el && scrollRef.current) scrollRef.current.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' })
    setActiveCat(catId)
  }

  const dietChip = (value: DietFilter, label: string, testId: string) => (
    <Chip active={filters.diet === value} onClick={() => setFilters({ diet: filters.diet === value ? 'all' : value })} testId={testId}>
      {label}
    </Chip>
  )

  return (
    <div className="flex h-full" data-testid="home">
      <aside className="flex w-64 shrink-0 flex-col border-r border-ink-700 bg-ink-900">
        {/* Hold the logo for 3 seconds to open Admin */}
        <div className="flex select-none items-center gap-3 px-5 pb-5 pt-6" {...adminPress.props} data-testid="admin-hotspot">
          {logo && <img src={logo} alt="" className="h-12 w-12 shrink-0 rounded-full" />}
          <div className="min-w-0">
            <h1 className="text-lg font-semibold leading-tight" style={{ color: r.primaryColor }}>
              {tr(r, 'name', lang)}
            </h1>
            <p className="truncate text-xs text-muted">{tr(r, 'tagline', lang)}</p>
          </div>
        </div>
        <p className="px-5 pb-2 text-[11px] font-semibold caps text-muted">{t(lang, 'menu')}</p>
        <nav className="scroll-y flex-1 px-3 pb-4" data-testid="categories">
          {menu.categories.filter((c) => counts.get(c.id)).map((c) => {
            const active = activeCat === c.id
            const has = sections.some((s) => s.category.id === c.id)
            return (
              <button
                key={c.id}
                onClick={() => jumpTo(c.id)}
                disabled={!has}
                className={`mb-1 flex w-full items-center justify-between rounded-xl px-4 py-3.5 text-left text-base transition-colors ${
                  active ? 'bg-ink-700 font-semibold text-cream' : 'text-cream/80'
                } ${has ? '' : 'opacity-30'}`}
                style={active ? { boxShadow: `inset 3px 0 0 ${r.primaryColor}` } : undefined}
              >
                <span className="truncate">{tr(c, 'name', lang)}</span>
                <span className="ml-2 text-xs text-muted">{counts.get(c.id) ?? 0}</span>
              </button>
            )
          })}
        </nav>
        {settings['ui.languages'].length > 1 && (
          <div className="m-4 flex rounded-full bg-ink-800 p-1" role="group" aria-label="Language">
            {settings['ui.languages'].map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={`flex-1 rounded-full py-2.5 text-sm font-semibold ${lang === l ? 'text-ink-950' : 'text-muted'}`}
                style={lang === l ? { background: r.primaryColor } : undefined}
                data-testid={`lang-${l}`}
              >
                {LANG_LABEL[l]}
              </button>
            ))}
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-ink-700 px-6 py-4">
          <div className="relative w-80">
            <SearchIcon />
            <input
              value={filters.query}
              onChange={(e) => setFilters({ query: e.target.value })}
              placeholder={t(lang, 'search')}
              enterKeyHint="search"
              className="w-full rounded-full border border-ink-600 bg-ink-800 py-2.5 pl-11 pr-10 text-base text-cream outline-none placeholder:text-muted focus:border-gold"
              data-testid="search"
            />
            {filters.query && (
              <button onClick={() => setFilters({ query: '' })} className="absolute right-2 top-1/2 h-8 w-8 -translate-y-1/2 rounded-full text-muted" aria-label="Clear search">
                ✕
              </button>
            )}
          </div>
          <div className="scroll-x flex gap-2">
            {dietChip('veg', t(lang, 'filterVeg'), 'filter-veg')}
            {dietChip('non_veg', t(lang, 'filterNonVeg'), 'filter-nonveg')}
            <Chip active={filters.bestsellerOnly} onClick={() => setFilters({ bestsellerOnly: !filters.bestsellerOnly })} testId="filter-bestseller">
              ★ {t(lang, 'filterBestseller')}
            </Chip>
            <Chip active={filters.mildOnly} onClick={() => setFilters({ mildOnly: !filters.mildOnly })} testId="filter-mild">
              {t(lang, 'filterMild')}
            </Chip>
          </div>
          {filtering && (
            <button onClick={clearFilters} className="ml-auto shrink-0 text-sm font-medium" style={{ color: r.primaryColor }} data-testid="clear-filters">
              {t(lang, 'clearFilters')}
            </button>
          )}
        </div>

        <main ref={scrollRef} className="scroll-y relative flex-1 px-6 pb-10" data-testid="menu-scroll">
          {sections.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-24 text-center">
              <p className="text-lg text-muted">{t(lang, 'noResults')}</p>
              <button onClick={clearFilters} className="rounded-full px-6 py-3 font-semibold text-ink-950" style={{ background: r.primaryColor }}>
                {t(lang, 'clearFilters')}
              </button>
            </div>
          ) : (
            sections.map(({ category, items }) => (
              <section key={category.id} data-cat={category.id} className="pt-6" data-testid="section">
                <div className="mb-4 flex items-baseline gap-4">
                  <h2 className="text-2xl font-semibold tracking-tight">{tr(category, 'name', lang)}</h2>
                  <p className="truncate text-sm text-muted">{tr(category, 'description', lang)}</p>
                  <div className="h-px flex-1 bg-ink-700" />
                </div>
                <div className="grid grid-cols-3 gap-5 xl:grid-cols-4">
                  {items.map((item) => (
                    <ItemCard key={item.id} item={item} onOpen={() => openItem(item.id, browseIds)} />
                  ))}
                </div>
              </section>
            ))
          )}
        </main>
      </div>
    </div>
  )
}

function Chip({ active, onClick, children, testId }: { active: boolean; onClick: () => void; children: ReactNode; testId: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
        active ? 'border-cream bg-cream text-ink-950' : 'border-ink-600 bg-ink-800 text-cream'
      }`}
      data-testid={testId}
    >
      {children}
    </button>
  )
}

function SearchIcon() {
  return (
    <svg className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
    </svg>
  )
}
