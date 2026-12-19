import { memo } from 'react'
import { t, tr } from '../i18n'
import { assetUrl } from '../data/storage'
import type { MenuItem } from '../data/types'
import { formatPrice } from '../lib/util'
import { useApp } from '../store/appStore'
import { DietMark, SpiceLevel } from './DietMark'
import { SpinningDish } from './SpinningDish'
import { AddControl } from './ordering/AddControl'
import { useOrderingOn } from './ordering/useOrdering'

export const ItemCard = memo(function ItemCard({ item, onOpen }: { item: MenuItem; onOpen: () => void }) {
  const { menu, settings, lang } = useApp()
  const ordering = useOrderingOn()
  if (!menu || !settings) return null
  const img = assetUrl(menu.assets[item.thumbnailAssetId ?? ''])
  const model = item.modelAssetId ? menu.assets[item.modelAssetId] : undefined
  const r = menu.restaurant
  return (
    // A div acting as a button, so the "+ Add" button can sit inside it
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
      className={`group relative cursor-pointer overflow-hidden rounded-2xl bg-ink-800 text-left transition-transform active:scale-[0.98] ${item.isAvailable ? '' : 'opacity-50'}`}
      data-testid="item-card"
    >
      <div className="relative aspect-[4/3] bg-ink-700">
        {img && <img src={img} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
        {model && settings['menu.spinCards'] && <SpinningDish asset={model} config={item.modelConfig} turn={settings['viewer.autoRotate']} />}
        {item.isBestseller && (
          <span className="absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide text-white" style={{ background: r.accentColor }}>
            ★ {t(lang, 'bestseller')}
          </span>
        )}
        {item.modelAssetId && (
          <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-bold text-white">3D</span>
        )}
        {ordering && (
          <div className="absolute bottom-3 right-3">
            <AddControl item={item} />
          </div>
        )}
      </div>
      <div className="space-y-1.5 p-4">
        <div className="flex items-center gap-2">
          <DietMark diet={item.diet} />
          <h3 className="truncate text-lg font-semibold">{tr(item, 'name', lang)}</h3>
        </div>
        <p className="line-clamp-2 min-h-[2.5rem] text-sm text-muted">{tr(item, 'shortDesc', lang)}</p>
        <div className="flex items-center justify-between pt-1">
          <span className="text-lg font-semibold" style={{ color: r.primaryColor }}>
            {formatPrice(item.priceMinor, r.currencySymbol, r.currencyCode)}
          </span>
          <span className="flex items-center gap-3 text-sm text-muted">
            <SpiceLevel level={item.spiceLevel} />
            {settings['ui.showPrepTime'] && item.prepTimeMin ? `${item.prepTimeMin} ${t(lang, 'mins')}` : null}
          </span>
        </div>
        {!item.isAvailable && <p className="text-sm font-medium text-chili">{t(lang, 'unavailable')}</p>}
      </div>
    </div>
  )
})
