import { useMemo, useState } from 'react'
import { LANG_LABEL, t, tr } from '../i18n'
import { assetUrl } from '../data/storage'
import type { MenuItem } from '../data/types'
import { useApp } from '../store/appStore'
import { formatPrice } from '../lib/util'
import { DietMark, SpiceLevel } from './DietMark'

/**
 * Phase 1 customer home: proves the offline data path end to end.
 * Phase 2 replaces this with the full premium layout, filters and item details.
 */
export function HomeScreen() {
  const { menu, settings, lang, setLang } = useApp()
  const [activeCat, setActiveCat] = useState<string>('all')
  const [query, setQuery] = useState('')

  const items = useMemo(() => {
    if (!menu) return []
    const q = query.trim().toLowerCase()
    return menu.items.filter((i) => {
      if (activeCat !== 'all' && i.categoryId !== activeCat) return false
      if (!q) return true
      return [i.name, i.i18n.hi?.name ?? '', i.shortDesc, ...i.ingredients.map((x) => x.name)].some((s) => s.toLowerCase().includes(q))
    })
  }, [menu, activeCat, query])

  if (!menu || !settings) return null
  const r = menu.restaurant
  const logo = assetUrl(menu.assets[r.logoAssetId ?? ''])

  return (
    <div className="flex h-full flex-col" data-testid="home">
      <header className="flex items-center gap-5 border-b border-ink-700 px-8 py-4">
        {logo && <img src={logo} alt="" className="h-14 w-14 rounded-full" />}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight" style={{ color: r.primaryColor }}>
            {tr(r, 'name', lang)}
          </h1>
          <p className="truncate text-sm text-muted">{tr(r, 'tagline', lang)}</p>
        </div>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t(lang, 'search')}
          className="w-72 rounded-full border border-ink-600 bg-ink-800 px-5 py-2.5 text-base outline-none placeholder:text-muted focus:border-gold"
          data-testid="search"
        />
        {settings['ui.languages'].length > 1 && (
          <div className="flex rounded-full bg-ink-800 p-1" role="group" aria-label="Language">
            {settings['ui.languages'].map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={`rounded-full px-4 py-2 text-sm font-semibold ${lang === l ? 'bg-gold text-ink-950' : 'text-muted'}`}
                data-testid={`lang-${l}`}
              >
                {LANG_LABEL[l]}
              </button>
            ))}
          </div>
        )}
      </header>

      <nav className="scroll-x flex gap-2 px-8 py-4" data-testid="categories">
        {[{ id: 'all', label: t(lang, 'all') }, ...menu.categories.map((c) => ({ id: c.id, label: tr(c, 'name', lang) }))].map((c) => (
          <button
            key={c.id}
            onClick={() => setActiveCat(c.id)}
            className={`shrink-0 rounded-full px-5 py-2.5 text-base font-medium transition-colors ${
              activeCat === c.id ? 'bg-cream text-ink-950' : 'bg-ink-800 text-cream'
            }`}
          >
            {c.label}
          </button>
        ))}
      </nav>

      <main className="scroll-y flex-1 px-8 pb-8">
        {items.length === 0 ? (
          <p className="py-20 text-center text-lg text-muted">{t(lang, 'noResults')}</p>
        ) : (
          <div className="grid grid-cols-3 gap-5 xl:grid-cols-4" data-testid="item-grid">
            {items.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}

function ItemCard({ item }: { item: MenuItem }) {
  const { menu, lang } = useApp()
  if (!menu) return null
  const img = assetUrl(menu.assets[item.thumbnailAssetId ?? ''])
  const r = menu.restaurant
  return (
    <article className={`overflow-hidden rounded-2xl bg-ink-800 ${item.isAvailable ? '' : 'opacity-50'}`} data-testid="item-card">
      <div className="relative aspect-[4/3] bg-ink-700">
        {img && <img src={img} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
        {item.isBestseller && (
          <span className="absolute left-3 top-3 rounded-full bg-chili px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
            {t(lang, 'bestseller')}
          </span>
        )}
      </div>
      <div className="space-y-1.5 p-4">
        <div className="flex items-center gap-2">
          <DietMark diet={item.diet} />
          <h2 className="truncate text-lg font-semibold">{tr(item, 'name', lang)}</h2>
        </div>
        <p className="line-clamp-2 min-h-10 text-sm text-muted">{tr(item, 'shortDesc', lang)}</p>
        <div className="flex items-center justify-between pt-1">
          <span className="text-lg font-semibold" style={{ color: r.primaryColor }}>
            {formatPrice(item.priceMinor, r.currencySymbol, r.currencyCode)}
          </span>
          <span className="flex items-center gap-3 text-sm text-muted">
            <SpiceLevel level={item.spiceLevel} />
            {item.prepTimeMin ? `${item.prepTimeMin} ${t(lang, 'mins')}` : null}
          </span>
        </div>
        {!item.isAvailable && <p className="text-sm font-medium text-chili">{t(lang, 'unavailable')}</p>}
      </div>
    </article>
  )
}
