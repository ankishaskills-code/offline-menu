import type { Diet, MenuItem, Variant } from '../data/types'
import type { DietFilter } from './menuFilter'

/*
 * Varieties / sizes of one dish (Chowmein: Veg ₹120, Paneer ₹150, Chicken ₹170).
 * A dish with options shows "from ₹120 · 4 options" on its card and the list on its page.
 */

export const variantsOf = (item: Pick<MenuItem, 'variants'>): Variant[] => item.variants ?? []

export const hasVariants = (item: Pick<MenuItem, 'variants'>) => variantsOf(item).length > 0

const isVeg = (d: Diet) => d === 'veg' || d === 'vegan'

export function dietMatches(d: Diet, f: DietFilter): boolean {
  if (f === 'veg') return isVeg(d)
  if (f === 'non_veg') return !isVeg(d)
  return true
}

/** Options to show under the diet filter the guest picked. */
export const shownVariants = (item: Pick<MenuItem, 'variants'>, f: DietFilter) => variantsOf(item).filter((v) => dietMatches(v.diet, f))

/** Lowest price among the options to show (available ones first), or the dish price. */
export function priceFrom(item: Pick<MenuItem, 'variants' | 'priceMinor'>, f: DietFilter = 'all'): number {
  const list = shownVariants(item, f)
  if (!list.length) return item.priceMinor
  const pool = list.some((v) => v.isAvailable) ? list.filter((v) => v.isAvailable) : list
  return Math.min(...pool.map((v) => v.priceMinor))
}

/** Veg / non-veg marks for the card: one per kind of option ("veg" first). */
export function dietsOf(item: Pick<MenuItem, 'variants' | 'diet'>): Diet[] {
  const list = variantsOf(item)
  if (!list.length) return [item.diet]
  const veg = list.find((v) => isVeg(v.diet))?.diet
  const non = list.find((v) => !isVeg(v.diet))?.diet
  return [veg, non].filter((d): d is Diet => !!d)
}

/**
 * Keeps the dish's own fields in step with its options, so everything that reads only the dish
 * (the tablet app, older guest pages) still makes sense: lowest price, veg only if every option is veg.
 */
export function syncFromVariants<T extends { variants?: Variant[]; priceMinor: number; diet: Diet }>(item: T): T {
  const list = item.variants ?? []
  if (!list.length) return item
  return {
    ...item,
    priceMinor: priceFrom({ variants: list, priceMinor: item.priceMinor }),
    diet: list.every((v) => isVeg(v.diet)) ? (list.every((v) => v.diet === 'vegan') ? 'vegan' : 'veg') : list.some((v) => v.diet === 'non_veg') ? 'non_veg' : 'egg',
  }
}

/** The whole dish is off when its own switch is off or every option is sold out. */
export const dishAvailable = (item: Pick<MenuItem, 'variants' | 'isAvailable'>) => item.isAvailable && (!hasVariants(item) || variantsOf(item).some((v) => v.isAvailable))
