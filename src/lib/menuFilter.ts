import type { Category, Lang, MenuItem } from '../data/types'
import { dietMatches, variantsOf } from './variants'

export type DietFilter = 'all' | 'veg' | 'non_veg'

export interface MenuFilters {
  query: string
  diet: DietFilter
  bestsellerOnly: boolean
  mildOnly: boolean
}

export const EMPTY_FILTERS: MenuFilters = { query: '', diet: 'all', bestsellerOnly: false, mildOnly: false }

export const isFiltering = (f: MenuFilters) => f.query.trim() !== '' || f.diet !== 'all' || f.bestsellerOnly || f.mildOnly

/** Lowercase and strip accents so "Pâneer" and "paneer" match. Devanagari is kept as is. */
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')

/** Text a customer might search by: names in every language, descriptions, ingredients, category. */
function haystack(item: MenuItem, category: Category | undefined): string {
  const parts = [item.name, item.shortDesc, ...item.ingredients.map((i) => i.name), category?.name ?? '']
  for (const tr of Object.values(item.i18n)) parts.push(tr?.name ?? '', tr?.shortDesc ?? '')
  for (const ing of item.ingredients) for (const tr of Object.values(ing.i18n)) parts.push(tr?.name ?? '')
  for (const tr of Object.values(category?.i18n ?? {})) parts.push(tr?.name ?? '')
  for (const v of variantsOf(item)) parts.push(v.name, ...Object.values(v.i18n).map((t) => t?.name ?? ''))
  return norm(parts.join(' '))
}

export function filterItems(items: MenuItem[], categories: Category[], f: MenuFilters): MenuItem[] {
  const cats = new Map(categories.map((c) => [c.id, c]))
  const words = norm(f.query).split(/\s+/).filter(Boolean)
  return items.filter((i) => {
    // A dish with options matches when one of its options does (Chowmein: Veg and Chicken)
    const v = variantsOf(i)
    if (f.diet !== 'all' && !(v.length ? v.some((x) => dietMatches(x.diet, f.diet)) : dietMatches(i.diet, f.diet))) return false
    if (f.bestsellerOnly && !i.isBestseller) return false
    if (f.mildOnly && i.spiceLevel > 1) return false
    if (words.length) {
      const h = haystack(i, cats.get(i.categoryId))
      if (!words.every((w) => h.includes(w))) return false
    }
    return true
  })
}

/** Groups items under their categories, keeping menu order and dropping empty categories. */
export function groupByCategory(items: MenuItem[], categories: Category[]): { category: Category; items: MenuItem[] }[] {
  const byCat = new Map<string, MenuItem[]>()
  for (const i of items) {
    const list = byCat.get(i.categoryId)
    if (list) list.push(i)
    else byCat.set(i.categoryId, [i])
  }
  return categories.filter((c) => byCat.has(c.id)).map((c) => ({ category: c, items: byCat.get(c.id)! }))
}

export const langOf = (l: Lang) => (l === 'hi' ? 'hi-IN' : 'en-IN')
