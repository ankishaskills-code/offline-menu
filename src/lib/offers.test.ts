import { describe, expect, it } from 'vitest'
import type { MenuItem, Offer, Variant } from '../data/types'
import { indiaNow, isLive, liveDeal, offerPrice, priceView, teaserDeal, untilText, whenText } from './offers'

const offer = (p: Partial<Offer>): Offer => ({ id: 'o', label: 'Sunday Special', scope: 'items', itemKeys: ['rice'], kind: 'price', value: 19900, days: [], teaser: false, isActive: true, i18n: {}, ...p })
// 27 Dec 2026 is a Sunday; 06:30 UTC = 12:00 noon in India
const sunNoon = indiaNow(new Date('2026-12-27T06:30:00Z'))
const monNoon = indiaNow(new Date('2026-12-28T06:30:00Z'))
const at = (iso: string) => indiaNow(new Date(iso))
const v = (id: string, rupees: number, isAvailable = true): Variant => ({ id, name: id, priceMinor: rupees * 100, diet: 'veg', isAvailable, i18n: {} })
const rice = { id: 'rice', categoryId: 'chinese', priceMinor: 24900, variants: [] as Variant[] } as unknown as MenuItem

describe('offers', () => {
  it('reads the clock in India time, whatever the phone is set to', () => {
    expect(sunNoon).toEqual({ day: 0, date: '2026-12-27', minutes: 720 })
    // 20:00 UTC Saturday is already 01:30 Sunday in India
    expect(at('2026-12-26T20:00:00Z')).toMatchObject({ day: 0, date: '2026-12-27', minutes: 90 })
  })

  it('every Sunday: on on Sunday, off on Monday', () => {
    const o = offer({ days: [0] })
    expect(isLive(o, sunNoon)).toBe(true)
    expect(isLive(o, monNoon)).toBe(false)
    expect(isLive({ ...o, isActive: false }, sunNoon)).toBe(false)
  })

  it('dates and hours, including hours past midnight', () => {
    expect(isLive(offer({ startDate: '2026-12-25', endDate: '2026-12-27' }), sunNoon)).toBe(true)
    expect(isLive(offer({ endDate: '2026-12-26' }), sunNoon)).toBe(false)
    expect(isLive(offer({ startDate: '2026-12-28' }), sunNoon)).toBe(false)
    const happy = offer({ startTime: '15:00', endTime: '18:00' })
    expect(isLive(happy, sunNoon)).toBe(false)
    expect(isLive(happy, at('2026-12-27T10:00:00Z'))).toBe(true) // 3:30 pm
    expect(isLive(happy, at('2026-12-27T12:30:00Z'))).toBe(false) // 6:00 pm: over
    // Saturday 10 pm – 2 am: still on at 1:30 am Sunday, not at 1:30 am Monday
    const late = offer({ days: [6], startTime: '22:00', endTime: '02:00' })
    expect(isLive(late, at('2026-12-26T20:00:00Z'))).toBe(true)
    expect(isLive(late, at('2026-12-27T20:00:00Z'))).toBe(false)
  })

  it('new price or % off (whole rupees), never above the normal price', () => {
    expect(offerPrice(offer({}), 24900)).toBe(19900)
    expect(offerPrice(offer({ kind: 'percent', value: 20 }), 24900)).toBe(19900)
    expect(offerPrice(offer({ kind: 'percent', value: 15 }), 12500)).toBe(10600)
    expect(offerPrice(offer({ value: 99900 }), 24900)).toBe(24900)
  })

  it('a dish: crossed-out price on the day, a teaser on other days', () => {
    const offers = [offer({ days: [0], teaser: true })]
    expect(priceView(rice, [], offers, sunNoon)).toMatchObject({ price: 19900, was: 24900, teaser: null })
    const mon = priceView(rice, [], offers, monNoon)
    expect(mon).toMatchObject({ price: 24900, was: null, deal: null })
    expect(mon.teaser?.now).toBe(19900)
    expect(teaserDeal([offer({ days: [0] })], rice, 24900, monNoon)).toBeNull() // teaser off
    expect(teaserDeal([offer({ days: [0], teaser: true, endDate: '2026-12-27' })], rice, 24900, monNoon)).toBeNull() // over
  })

  it('varieties: one variety, all of a dish, a category or the whole menu', () => {
    const fr = { ...rice, variants: [v('veg', 249), v('paneer', 299)] } as MenuItem
    const one = priceView(fr, fr.variants!, [offer({ itemKeys: ['rice:veg'] })], sunNoon)
    expect(one.variants.map((x) => x.deal?.now ?? null)).toEqual([19900, null])
    expect(one).toMatchObject({ price: 19900, was: 24900 })
    const cat = priceView(fr, fr.variants!, [offer({ scope: 'category', categoryId: 'chinese', kind: 'percent', value: 10 })], sunNoon)
    expect(cat.variants.map((x) => x.deal?.now)).toEqual([22400, 26900])
    expect(liveDeal([offer({ scope: 'category', categoryId: 'other', kind: 'percent', value: 10 })], fr, 24900, sunNoon)).toBeNull()
    // Two offers on one dish: the bigger saving wins
    expect(liveDeal([offer({ scope: 'all', kind: 'percent', value: 10 }), offer({})], rice, 24900, sunNoon)?.now).toBe(19900)
  })

  it('says when, in English and Hindi', () => {
    expect(whenText(offer({ days: [0] }), 'en')).toBe('Every Sunday')
    expect(whenText(offer({ days: [0] }), 'hi')).toBe('हर रविवार')
    expect(whenText(offer({ days: [6, 0], startTime: '15:00', endTime: '18:30' }), 'en')).toBe('Sun & Sat · 3 pm–6:30 pm')
    expect(whenText(offer({ startDate: '2026-12-25', endDate: '2027-01-01' }), 'en')).toBe('25 Dec – 1 Jan')
    expect(whenText(offer({}), 'en')).toBe('Every day')
    expect(untilText(offer({ endTime: '23:00' }), 'en')).toBe('till 11 pm')
  })
})
