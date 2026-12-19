import { beforeAll, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { Database } from '../data/database'
import { createSqlJsDriver } from '../data/drivers/sqljsDriver'
import { prepareDatabase } from '../data/db'
import { loadMenu } from '../data/repos/menuRepo'
import type { Menu } from '../data/types'
import { EMPTY_FILTERS, filterItems, groupByCategory, isFiltering } from './menuFilter'

let menu: Menu
beforeAll(async () => {
  const db = new Database(createSqlJsDriver(await initSqlJs(), null))
  await prepareDatabase(db)
  menu = (await loadMenu(db))!
})

const run = (patch: Partial<typeof EMPTY_FILTERS>) => filterItems(menu.items, menu.categories, { ...EMPTY_FILTERS, ...patch }).map((i) => i.id)

describe('menu filters', () => {
  it('shows everything with no filters', () => {
    expect(run({})).toHaveLength(21)
    expect(isFiltering(EMPTY_FILTERS)).toBe(false)
  })

  it('veg includes vegan; non-veg excludes them', () => {
    const veg = run({ diet: 'veg' })
    expect(veg).toContain('itm-jeera-rice') // vegan
    expect(veg).not.toContain('itm-butter-chicken')
    const nonVeg = run({ diet: 'non_veg' })
    expect(nonVeg.sort()).toEqual(['itm-butter-chicken', 'itm-chicken-biryani', 'itm-chicken-tikka', 'itm-rogan-josh', 'itm-tandoori-prawns'])
    expect(veg.length + nonVeg.length).toBe(21)
  })

  it('bestsellers and mild', () => {
    expect(run({ bestsellerOnly: true })).toHaveLength(9)
    expect(run({ mildOnly: true })).not.toContain('itm-rogan-josh')
    expect(run({ diet: 'non_veg', mildOnly: true })).toEqual(['itm-butter-chicken'])
  })

  it('search matches English, Hindi, ingredients and category, ignoring case and word order', () => {
    expect(run({ query: 'PANEER' }).sort()).toEqual(['itm-paneer-tikka', 'itm-palak-paneer'].sort())
    expect(run({ query: 'पनीर' }).sort()).toEqual(['itm-paneer-tikka', 'itm-palak-paneer'].sort())
    expect(run({ query: 'saffron' })).toContain('itm-rasmalai') // ingredient
    expect(run({ query: 'desserts' })).toHaveLength(3) // category name
    expect(run({ query: 'tikka chicken' })).toEqual(['itm-chicken-tikka'])
    expect(run({ query: 'pizza' })).toEqual([])
    expect(run({ query: 'dosa' })).toEqual(['itm-masala-dosa'])
    expect(run({ query: 'डोसा' })).toEqual(['itm-masala-dosa'])
  })

  it('groups by category in menu order and drops empty ones', () => {
    const groups = groupByCategory(filterItems(menu.items, menu.categories, { ...EMPTY_FILTERS, query: 'naan' }), menu.categories)
    expect(groups.map((g) => g.category.id)).toEqual(['cat-breads'])
    const all = groupByCategory(menu.items, menu.categories)
    expect(all.map((g) => g.category.id)).toEqual(menu.categories.map((c) => c.id))
  })
})
