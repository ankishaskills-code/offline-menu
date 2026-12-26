import { describe, expect, it } from 'vitest'
import type { Variant } from '../data/types'
import { dietsOf, dishAvailable, priceFrom, shownVariants, syncFromVariants } from './variants'

const v = (name: string, rupees: number, diet: Variant['diet'], isAvailable = true): Variant => ({
  id: name,
  name,
  priceMinor: rupees * 100,
  diet,
  isAvailable,
  i18n: {},
})
const chow = {
  priceMinor: 0,
  diet: 'veg' as const,
  isAvailable: true,
  variants: [v('Veg', 120, 'veg'), v('Paneer', 150, 'veg'), v('Egg', 140, 'egg'), v('Chicken', 170, 'non_veg')],
}

describe('dish varieties', () => {
  it('"from" price follows the diet filter and skips sold-out options', () => {
    expect(priceFrom(chow)).toBe(12000)
    expect(priceFrom(chow, 'non_veg')).toBe(14000)
    expect(
      priceFrom({
        ...chow,
        variants: [v('Veg', 120, 'veg', false), v('Paneer', 150, 'veg')],
      }),
    ).toBe(15000)
    // All sold out: still shows the lowest price
    expect(
      priceFrom({
        ...chow,
        variants: [v('A', 120, 'veg', false), v('B', 150, 'veg', false)],
      }),
    ).toBe(12000)
    expect(priceFrom({ priceMinor: 9900 })).toBe(9900)
  })

  it('Veg filter shows only the veg options', () => {
    expect(shownVariants(chow, 'veg').map((x) => x.name)).toEqual(['Veg', 'Paneer'])
    expect(shownVariants(chow, 'non_veg').map((x) => x.name)).toEqual(['Egg', 'Chicken'])
    expect(shownVariants(chow, 'all')).toHaveLength(4)
  })

  it('card marks: one veg and one non-veg mark for a mixed dish', () => {
    expect(dietsOf(chow)).toEqual(['veg', 'egg'])
    expect(dietsOf({ diet: 'non_veg' })).toEqual(['non_veg'])
    expect(
      dietsOf({
        diet: 'veg',
        variants: [v('Half', 50, 'veg'), v('Full', 90, 'veg')],
      }),
    ).toEqual(['veg'])
  })

  it('dish price and type follow the options', () => {
    expect(syncFromVariants(chow)).toMatchObject({
      priceMinor: 12000,
      diet: 'non_veg',
    })
    expect(
      syncFromVariants({
        ...chow,
        variants: [v('Half', 50, 'veg'), v('Full', 90, 'veg')],
      }),
    ).toMatchObject({ priceMinor: 5000, diet: 'veg' })
    expect(
      syncFromVariants({
        ...chow,
        variants: [v('A', 50, 'veg'), v('B', 90, 'egg')],
      }).diet,
    ).toBe('egg')
    expect(syncFromVariants({ priceMinor: 7, diet: 'veg' as const })).toEqual({
      priceMinor: 7,
      diet: 'veg',
    })
  })

  it('a dish is sold out when switched off or every option is', () => {
    expect(dishAvailable(chow)).toBe(true)
    expect(dishAvailable({ ...chow, isAvailable: false })).toBe(false)
    expect(dishAvailable({ isAvailable: true, variants: [v('A', 1, 'veg', false)] })).toBe(false)
  })
})
