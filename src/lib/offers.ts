import type { Lang, MenuItem, Offer, Variant } from '../data/types'

/*
 * Offers on the QR menu: "Sunday Special — Veg Fried Rice ₹249 → ₹199", "Happy Hours 3–6 pm, 20% off".
 * The guest's phone decides what is on right now, in India time, so an offer starts and stops by
 * itself without the owner publishing again.
 */

export interface Now {
  /** 0 Sunday … 6 Saturday */
  day: number
  /** YYYY-MM-DD */
  date: string
  /** minutes since midnight */
  minutes: number
}

const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const DAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

/** The moment in India time (the restaurant's clock, whatever the phone is set to). */
export function indiaNow(at: Date = new Date()): Now {
  const p = Object.fromEntries(parts.formatToParts(at).map((x) => [x.type, x.value]))
  return { day: DAY_INDEX[p.weekday], date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) }
}

const mins = (hhmm?: string) => (hhmm ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5)) : null)

/** Over for good (its end date has passed). */
export const isOver = (o: Offer, now: Now) => !!o.endDate && now.date > o.endDate

/** On right now: switched on, within its dates, on one of its days and inside its hours. */
export function isLive(o: Offer, now: Now): boolean {
  if (!o.isActive) return false
  if (o.startDate && now.date < o.startDate) return false
  if (o.endDate && now.date > o.endDate) return false
  const start = mins(o.startTime)
  const end = mins(o.endTime)
  // Hours past midnight (10 pm – 2 am) count for the day they started on
  const overnight = start !== null && end !== null && end <= start
  const day = overnight && now.minutes < end! ? (now.day + 6) % 7 : now.day
  if (o.days.length && !o.days.includes(day)) return false
  if (start === null && end === null) return true
  if (overnight) return now.minutes >= start! || now.minutes < end!
  return (start === null || now.minutes >= start) && (end === null || now.minutes < end)
}

/** Does the offer cover this dish (or this variety of it)? */
export function covers(o: Offer, item: Pick<MenuItem, 'id' | 'categoryId'>, variant?: Pick<Variant, 'id'> | null): boolean {
  if (o.scope === 'all') return true
  if (o.scope === 'category') return o.categoryId === item.categoryId
  return o.itemKeys.includes(item.id) || (!!variant && o.itemKeys.includes(`${item.id}:${variant.id}`))
}

/** Price under the offer, rounded to whole rupees for % off; never above the normal price. */
export function offerPrice(o: Offer, normal: number): number {
  const p = o.kind === 'price' ? o.value : Math.round((normal * (100 - Math.min(100, o.value))) / 100 / 100) * 100
  return Math.max(0, Math.min(normal, p))
}

export interface Deal {
  offer: Offer
  /** normal price */
  was: number
  /** price now */
  now: number
}

/** The best live offer for a dish or one of its varieties, or null. */
export function liveDeal(offers: Offer[] | undefined, item: Pick<MenuItem, 'id' | 'categoryId'>, normal: number, now: Now, variant?: Pick<Variant, 'id'> | null): Deal | null {
  let best: Deal | null = null
  for (const o of offers ?? []) {
    if (!isLive(o, now) || !covers(o, item, variant)) continue
    const p = offerPrice(o, normal)
    if (p < normal && (!best || p < best.now)) best = { offer: o, was: normal, now: p }
  }
  return best
}

/** An offer that is not on now but will come back, to show as a teaser ("Every Sunday ₹199"). */
export function teaserDeal(offers: Offer[] | undefined, item: Pick<MenuItem, 'id' | 'categoryId'>, normal: number, now: Now, variant?: Pick<Variant, 'id'> | null): Deal | null {
  for (const o of offers ?? []) {
    if (!o.isActive || !o.teaser || isOver(o, now) || isLive(o, now) || !covers(o, item, variant)) continue
    const p = offerPrice(o, normal)
    if (p < normal) return { offer: o, was: normal, now: p }
  }
  return null
}

const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_EN_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DAY_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार']
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const clock = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2))
  const m = hhmm.slice(3, 5)
  const h12 = h % 12 || 12
  return `${h12}${m === '00' ? '' : `:${m}`} ${h < 12 ? 'am' : 'pm'}`
}
const shortDate = (d: string) => `${Number(d.slice(8, 10))} ${MONTH[Number(d.slice(5, 7)) - 1]}`

/** "Every Sunday", "Sat & Sun · 3–6 pm", "25 Dec – 1 Jan" — when the offer runs. */
export function whenText(o: Offer, lang: Lang): string {
  const out: string[] = []
  const days = [...o.days].sort()
  if (days.length && days.length < 7) {
    if (lang === 'hi') out.push(`हर ${days.map((d) => DAY_HI[d]).join(', ')}`)
    else out.push(days.length === 1 ? `Every ${DAY_EN_LONG[days[0]]}` : days.map((d) => DAY_EN[d]).join(' & '))
  }
  if (o.startTime || o.endTime) out.push(`${o.startTime ? clock(o.startTime) : ''}–${o.endTime ? clock(o.endTime) : ''}`)
  if (o.startDate || o.endDate) {
    if (o.startDate && o.endDate) out.push(o.startDate === o.endDate ? shortDate(o.startDate) : `${shortDate(o.startDate)} – ${shortDate(o.endDate)}`)
    else if (o.endDate) out.push(lang === 'hi' ? `${shortDate(o.endDate)} तक` : `till ${shortDate(o.endDate)}`)
    else out.push(lang === 'hi' ? `${shortDate(o.startDate!)} से` : `from ${shortDate(o.startDate!)}`)
  }
  return out.join(' · ') || (lang === 'hi' ? 'हर दिन' : 'Every day')
}

/** "till 11 pm" for an offer on now that ends later today, else "". */
export function untilText(o: Offer, lang: Lang): string {
  if (!o.endTime) return ''
  return lang === 'hi' ? `${clock(o.endTime)} तक` : `till ${clock(o.endTime)}`
}

/* ---------- What a dish shows: price, offer, teaser ---------- */

export interface PriceView {
  /** price to show now (for a dish with varieties: the lowest, "from") */
  price: number
  /** normal price when an offer lowers it, else null */
  was: number | null
  /** the live offer (best saving), for its badge */
  deal: Deal | null
  /** an offer that is not on now but comes back ("Every Sunday ₹199"), when none is live */
  teaser: Deal | null
  /** the variety the teaser is for, if any ("Every Sunday: Veg ₹99") */
  teaserVariant?: Variant
  /** each variety with its own offer (empty for an ordinary dish) */
  variants: { v: Variant; deal: Deal | null }[]
}

/** Everything the card and the dish page need about prices, for the varieties already filtered. */
export function priceView(item: MenuItem, shown: Variant[], offers: Offer[] | undefined, now: Now): PriceView {
  if (!shown.length) {
    const deal = liveDeal(offers, item, item.priceMinor, now)
    return { price: deal?.now ?? item.priceMinor, was: deal ? deal.was : null, deal, teaser: deal ? null : teaserDeal(offers, item, item.priceMinor, now), variants: [] }
  }
  const variants = shown.map((v) => ({ v, deal: liveDeal(offers, item, v.priceMinor, now, v) }))
  const pool = variants.some((x) => x.v.isAvailable) ? variants.filter((x) => x.v.isAvailable) : variants
  const price = Math.min(...pool.map((x) => x.deal?.now ?? x.v.priceMinor))
  const normalFrom = Math.min(...pool.map((x) => x.v.priceMinor))
  const deals = variants.map((x) => x.deal).filter((d): d is Deal => !!d)
  const deal = deals.sort((a, b) => b.was - b.now - (a.was - a.now))[0] ?? null
  let teaser: Deal | null = null
  let teaserVariant: Variant | undefined
  if (!deal)
    for (const v of shown)
      if ((teaser = teaserDeal(offers, item, v.priceMinor, now, v))) {
        teaserVariant = v
        break
      }
  return { price, was: deal && price < normalFrom ? normalFrom : null, deal, teaser, teaserVariant, variants }
}
