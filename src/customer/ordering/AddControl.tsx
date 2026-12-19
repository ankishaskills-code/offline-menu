import { t } from '../../i18n'
import type { MenuItem } from '../../data/types'
import { useApp } from '../../store/appStore'
import { MAX_CART_QTY, useOrder } from '../../store/orderStore'

/** "+ Add" button that turns into a − 2 + stepper once the dish is in the order. */
export function AddControl({ item, large }: { item: MenuItem; large?: boolean }) {
  const lang = useApp((s) => s.lang)
  const brand = useApp((s) => s.menu?.restaurant.primaryColor ?? '#c8a96a')
  const qty = useOrder((s) => s.cart[item.id]?.qty ?? 0)
  const { add, setQty } = useOrder.getState()
  if (!item.isAvailable) return null
  const h = large ? 'h-14 text-lg' : 'h-11 text-base'
  const stop = (fn: () => void) => (e: { stopPropagation(): void }) => {
    e.stopPropagation()
    fn()
  }
  if (!qty) {
    return (
      <button type="button" onClick={stop(() => add(item.id))} className={`${h} rounded-full px-5 font-semibold text-ink-950 shadow-lg active:scale-95`} style={{ background: brand }} data-testid="add-to-order">
        + {t(lang, 'add')}
      </button>
    )
  }
  return (
    <div className={`${h} flex items-center overflow-hidden rounded-full bg-cream font-semibold text-ink-950 shadow-lg`} onClick={(e) => e.stopPropagation()} data-testid="qty-stepper">
      <button type="button" onClick={stop(() => setQty(item.id, qty - 1))} className="h-full w-11 text-xl" aria-label="Less" data-testid="qty-minus">
        −
      </button>
      <span className="min-w-[1.5rem] text-center" data-testid="qty">
        {qty}
      </span>
      <button type="button" onClick={stop(() => setQty(item.id, qty + 1))} disabled={qty >= MAX_CART_QTY} className="h-full w-11 text-xl disabled:opacity-30" aria-label="More" data-testid="qty-plus">
        +
      </button>
    </div>
  )
}
