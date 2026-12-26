import { z } from 'zod'
import { syncFromVariants } from '../lib/variants'
import { toHindiName } from '../lib/hindiName'
import { ALLERGENS } from '../data/allergenList'
import { MenuDataSchema, type MenuData, type ParsedMenuData } from '../data/menuData'
import { GuestFileSchema, makeGuestFile, type GuestFile } from '../guest/guestFile'

/*
 * A restaurant's menu as the owner edits it in the dashboard (saved in the `menus` table).
 * File paths are full https URLs of files in cloud storage (or of the sample menu's files).
 * "Publish" turns it into the guest file (menu.json) that guests' phones load.
 */

export type DraftMenu = ParsedMenuData
export type DraftItem = DraftMenu['items'][number]
export type DraftCategory = DraftMenu['categories'][number]
export type GuestSettings = z.output<typeof GuestFileSchema>['settings']

export interface Spin {
  /** Turning sheet (24 pictures of the dish) */
  url: string
  /** Which model and settings it was made from; made again when they change */
  key: string
}

export interface Draft {
  menu: DraftMenu
  settings: GuestSettings
  spins: Record<string, Spin>
  /** photo URL → small copy for menu cards */
  thumbs: Record<string, string>
  /** What was last published (menu + settings), to show "changes not live yet" */
  publishedSig?: string
}

const SpinSchema = z.object({ url: z.string(), key: z.string() })
export const DraftSchema = z.object({
  menu: MenuDataSchema,
  settings: GuestFileSchema.shape.settings,
  spins: z.record(z.string(), SpinSchema).default({}),
  thumbs: z.record(z.string(), z.string()).default({}),
  publishedSig: z.string().optional(),
})

/** Compares what guests would see; turning pictures and bookkeeping don't count. */
export const draftSig = (d: Draft) => JSON.stringify([d.menu, d.settings])
export const hasUnpublished = (d: Draft) => d.publishedSig !== draftSig(d)

export const DEFAULT_GUEST_SETTINGS: GuestSettings = { languages: ['en', 'hi'], defaultLanguage: 'en', showPrepTime: true, showAllergens: true, spinCards: true }

export function emptyDraft(name: string): Draft {
  return { menu: MenuDataSchema.parse({ restaurant: { name }, categories: [], items: [] }), settings: { ...DEFAULT_GUEST_SETTINGS }, spins: {}, thumbs: {} }
}

/** Reads a saved draft; anything unreadable gives an empty menu with the restaurant's name. */
export function readDraft(data: unknown, name: string): Draft {
  const r = DraftSchema.safeParse(data)
  return r.success ? r.data : emptyDraft(name)
}

export function newId(prefix: 'c' | 'i' | 'v' | 'o'): string {
  const b = crypto.getRandomValues(new Uint8Array(6))
  return `${prefix}_${[...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 10)}`
}

export function newItem(categoryId: string, name = ''): DraftItem {
  return MenuDataSchema.shape.items.element.parse({ id: newId('i'), categoryId, name: name || 'New dish', priceMinor: 0, diet: 'veg' })
}

export function newCategory(name: string): DraftCategory {
  return MenuDataSchema.shape.categories.element.parse({ id: newId('c'), name })
}

/** Identifies a dish's 3D model + its look; the turning sheet is remade when this changes. */
export function spinKey(item: Pick<DraftItem, 'model' | 'modelConfig'>): string | null {
  if (!item.model) return null
  const c = item.modelConfig
  return JSON.stringify([item.model, c.scale ?? 1, c.yOffset ?? 0, c.rotationY ?? 0])
}

/** Dishes whose turning sheet must be made (new or changed 3D model). */
export function staleSpins(d: Draft): DraftItem[] {
  return d.menu.items.filter((i) => i.isActive && spinKey(i) && d.spins[i.id]?.key !== spinKey(i))
}

/** Problems that stop publishing; empty when the menu can go live. */
export function publishProblems(d: Draft): string[] {
  const p: string[] = []
  const r = MenuDataSchema.safeParse(d.menu)
  if (!r.success) p.push(...r.error.issues.slice(0, 5).map((i) => `${i.path.join(' › ')}: ${i.message}`))
  if (!d.menu.items.some((i) => i.isActive)) p.push('Add at least one dish first.')
  const cats = new Set(d.menu.categories.map((c) => c.id))
  for (const i of d.menu.items) if (!cats.has(i.categoryId)) p.push(`"${i.name}" has no category.`)
  return p
}

/** The file guests' phones load. Only up-to-date turning sheets are listed. */
export function toPublishedFile(d: Draft, publishedAt = new Date().toISOString()): GuestFile {
  const spins: Record<string, string> = {}
  for (const i of d.menu.items) {
    const s = d.spins[i.id]
    if (s && s.key === spinKey(i)) spins[i.id] = s.url
  }
  const thumbs: Record<string, string> = {}
  for (const i of d.menu.items) for (const p of i.images) if (d.thumbs[p]) thumbs[p] = d.thumbs[p]
  return makeGuestFile(d.menu as MenuData, { publishedAt, spins, thumbs, allergens: ALLERGENS, settings: d.settings })
}

/* ---------------- Hindi names written automatically ---------------- */

type Named = { name: string; i18n: Partial<Record<'en' | 'hi', Record<string, string>>> }
const missingHi = (x: Named) => !x.i18n.hi?.name?.trim() && !!x.name.trim()
const fillHi = (x: Named) => {
  if (missingHi(x)) x.i18n = { ...x.i18n, hi: { ...(x.i18n.hi ?? {}), name: toHindiName(x.name) } }
}

/** How many dishes, varieties and categories have no Hindi name yet. */
export function countMissingHindi(menu: DraftMenu): number {
  return menu.categories.filter(missingHi).length + menu.items.reduce((n, i) => n + (missingHi(i) ? 1 : 0) + i.variants.filter(missingHi).length, 0)
}

/** Writes a Hindi name ("Paneer Tikka" → "पनीर टिक्का") wherever there is none. Names the owner wrote stay. */
export function fillMissingHindi(menu: DraftMenu): void {
  menu.categories.forEach(fillHi)
  for (const i of menu.items) {
    fillHi(i)
    i.variants.forEach(fillHi)
  }
}

/* ---------------- Menu from Excel / CSV ---------------- */

export type Cell = string | number | boolean | Date | null | undefined

/** Columns we understand, with the names restaurants commonly use for them. */
const COLUMNS: Record<string, string[]> = {
  category: ['category', 'section', 'group', 'menu category', 'श्रेणी'],
  name: ['name', 'dish', 'item', 'dish name', 'item name', 'नाम'],
  variety: ['variety', 'variant', 'option', 'size', 'varieties', 'प्रकार'],
  varietyHi: ['variety (hindi)', 'variety hindi', 'variant (hindi)', 'option (hindi)', 'size (hindi)'],
  price: ['price', 'rate', 'mrp', 'amount', 'price (₹)', 'price (rs)', 'दाम', 'कीमत'],
  diet: ['type', 'veg/non-veg', 'veg / non-veg', 'diet', 'food type', 'veg'],
  description: ['description', 'details', 'about', 'desc'],
  nameHi: ['name (hindi)', 'name hindi', 'hindi name', 'name_hi', 'हिंदी नाम'],
  descriptionHi: ['description (hindi)', 'description hindi', 'hindi description', 'description_hi'],
  spice: ['spice', 'spicy', 'spice level', 'तीखा'],
  bestseller: ['bestseller', 'best seller', 'popular'],
  available: ['available', 'in stock', 'sold out'],
  prep: ['prep time', 'prep time (min)', 'time (min)', 'prep_min'],
  serves: ['serves', 'portion', 'serves (people)'],
}

export const TEMPLATE_HEADER = ['Category', 'Name', 'Variety', 'Price', 'Type', 'Description', 'Name (Hindi)', 'Variety (Hindi)', 'Description (Hindi)', 'Spice', 'Bestseller', 'Available']

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
const text = (c: Cell) => (c instanceof Date ? c.toISOString().slice(0, 10) : c == null ? '' : String(c)).trim()
const yes = (c: Cell, dflt: boolean) => {
  const t = norm(text(c))
  if (!t) return dflt
  return ['yes', 'y', 'true', '1', 'haan', 'ha', 'हाँ', 'हां'].includes(t) || c === true
}

function readDiet(c: Cell): DraftItem['diet'] | null {
  const t = norm(text(c)).replace(/[^a-z]/g, '')
  if (!t) return 'veg'
  if (['veg', 'v', 'vegetarian', 'green', 'jain'].includes(t)) return 'veg'
  if (['nonveg', 'nv', 'nonvegetarian', 'red', 'chicken', 'mutton', 'fish'].includes(t)) return 'non_veg'
  if (['egg', 'eggetarian', 'containsegg'].includes(t)) return 'egg'
  if (['vegan'].includes(t)) return 'vegan'
  return null
}

function readPrice(c: Cell): number | null {
  if (typeof c === 'number') return c >= 0 ? Math.round(c * 100) : null
  const t = text(c).replace(/[₹,\s]|rs\.?|inr/gi, '')
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null
  return Math.round(parseFloat(t) * 100)
}

export interface SheetImport {
  menu: DraftMenu
  added: number
  updated: number
  newCategories: number
  problems: string[]
}

/**
 * Adds a sheet of dishes to a menu. A row whose dish name is already in the menu updates that
 * dish (price, description, …), so the owner can change rates by uploading the sheet again.
 * Nothing is deleted. Problems are listed by row number; good rows still go in.
 * Rows with the same dish name and a "Variety" (Veg / Paneer / Half / Full …) become one dish
 * with options, each with its own price.
 */
export function importRows(menu: DraftMenu, rows: Cell[][]): SheetImport {
  const out = structuredClone(menu)
  const problems: string[] = []
  const headerAt = rows.findIndex((r) => r.some((c) => text(c)))
  if (headerAt < 0) return { menu: out, added: 0, updated: 0, newCategories: 0, problems: ['The sheet is empty.'] }
  const header = rows[headerAt].map((c) => norm(text(c)))
  const col: Record<string, number> = {}
  for (const [key, names] of Object.entries(COLUMNS)) {
    const at = header.findIndex((h) => names.includes(h))
    if (at >= 0) col[key] = at
  }
  if (col.name === undefined || col.price === undefined) {
    return { menu: out, added: 0, updated: 0, newCategories: 0, problems: ['The first row must name the columns, with at least "Name" and "Price" (see the template).'] }
  }
  const get = (r: Cell[], key: string) => (col[key] === undefined ? undefined : r[col[key]])
  const has = (r: Cell[], key: string) => col[key] !== undefined && text(r[col[key]]) !== ''

  let added = 0
  let updated = 0
  let newCategories = 0
  const catByName = new Map(out.categories.map((c) => [norm(c.name), c]))
  const itemByName = new Map(out.items.map((i) => [norm(i.name), i]))
  const counted = new Set<string>()
  const withOptions = new Set<DraftItem>()

  rows.slice(headerAt + 1).forEach((r, k) => {
    const rowNo = headerAt + k + 2
    const name = text(get(r, 'name')).slice(0, 80)
    if (!r.some((c) => text(c))) return
    if (!name) return void problems.push(`Row ${rowNo}: no dish name.`)
    const price = readPrice(get(r, 'price') ?? null)
    if (price === null) return void problems.push(`Row ${rowNo} (${name}): price "${text(get(r, 'price'))}" is not a number.`)
    const diet = readDiet(get(r, 'diet') ?? null)
    if (!diet) return void problems.push(`Row ${rowNo} (${name}): type "${text(get(r, 'diet'))}" should be Veg, Non-veg, Egg or Vegan.`)

    const existing = itemByName.get(norm(name))
    let catId = existing?.categoryId
    if (has(r, 'category') || !catId) {
      const catName = (text(get(r, 'category')) || 'Menu').slice(0, 60)
      let cat = catByName.get(norm(catName))
      if (!cat) {
        cat = newCategory(catName)
        fillHi(cat)
        out.categories.push(cat)
        catByName.set(norm(catName), cat)
        newCategories++
      }
      catId = cat.id
    }

    const variety = text(get(r, 'variety')).slice(0, 60)
    if (!variety && existing?.variants.length) return void problems.push(`Row ${rowNo} (${name}): this dish has varieties; fill the "Variety" column to change one.`)

    const item = existing ?? newItem(catId, name)
    item.categoryId = catId
    if (variety) {
      withOptions.add(item)
      let v = item.variants.find((x) => norm(x.name) === norm(variety))
      if (!v) {
        if (item.variants.length >= 20) return void problems.push(`Row ${rowNo} (${name}): at most 20 varieties per dish.`)
        v = { id: newId('v'), name: variety, priceMinor: price, diet, isAvailable: true, i18n: {} }
        item.variants.push(v)
      }
      v.priceMinor = price
      if (has(r, 'diet')) v.diet = diet
      if (has(r, 'varietyHi')) v.i18n = { ...v.i18n, hi: { ...(v.i18n.hi ?? {}), name: text(get(r, 'varietyHi')).slice(0, 60) } }
      if (has(r, 'available')) {
        const on = yes(get(r, 'available'), true)
        v.isAvailable = header[col.available] === 'sold out' ? !on : on
      }
    } else {
      item.priceMinor = price
      if (has(r, 'diet') || !existing) item.diet = diet
    }
    if (has(r, 'description')) item.description = text(get(r, 'description')).slice(0, 1000)
    if (has(r, 'nameHi') || has(r, 'descriptionHi')) {
      const hi = { ...(item.i18n.hi ?? {}) }
      if (has(r, 'nameHi')) hi.name = text(get(r, 'nameHi')).slice(0, 80)
      if (has(r, 'descriptionHi')) hi.description = text(get(r, 'descriptionHi')).slice(0, 1000)
      item.i18n = { ...item.i18n, hi }
    }
    if (has(r, 'spice')) {
      const s = Number(text(get(r, 'spice')))
      item.spiceLevel = Number.isFinite(s) ? Math.max(0, Math.min(3, Math.round(s))) : item.spiceLevel
    }
    if (has(r, 'bestseller')) item.isBestseller = yes(get(r, 'bestseller'), false)
    if (has(r, 'available') && !variety) {
      const soldOutColumn = header[col.available] === 'sold out'
      const v = yes(get(r, 'available'), true)
      item.isAvailable = soldOutColumn ? !v : v
    }
    if (has(r, 'prep')) {
      const n = parseInt(text(get(r, 'prep')), 10)
      item.prepTimeMin = Number.isFinite(n) && n >= 0 && n <= 600 ? n : item.prepTimeMin
    }
    if (has(r, 'serves')) {
      const n = parseInt(text(get(r, 'serves')), 10)
      item.serves = Number.isFinite(n) && n >= 1 && n <= 50 ? n : item.serves
    }
    // No Hindi name in the sheet: write one from the English name (the owner can change it)
    fillHi(item)
    for (const v of item.variants) fillHi(v)
    if (!existing) {
      out.items.push(item)
      itemByName.set(norm(name), item)
    }
    // A dish over several rows (one per variety) counts once
    if (!counted.has(item.id)) {
      counted.add(item.id)
      if (existing) updated++
      else added++
    }
  })
  // The dish's own price and type follow its varieties (lowest price; veg only if all are)
  out.items = out.items.map((i) => (withOptions.has(i) ? syncFromVariants(i) : i))
  return { menu: out, added, updated, newCategories, problems }
}

/** Reads CSV text (Excel "Save as CSV", Google Sheets download) into rows. */
export function parseCsv(input: string): string[][] {
  const s = input.replace(/^\uFEFF/, '')
  const sep = (s.split('\n')[0].match(/;/g)?.length ?? 0) > (s.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}

const csvCell = (v: string | number) => {
  const t = String(v)
  // A leading = + - @ would run as a formula when the file is opened in Excel
  const safe = /^[=+\-@]/.test(t) ? `'${t}` : t
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

const DIET_LABEL: Record<DraftItem['diet'], string> = { veg: 'Veg', non_veg: 'Non-veg', egg: 'Egg', vegan: 'Vegan' }

/** The whole menu as a sheet in the template's columns (to change rates in Excel and upload again). */
export function menuToCsv(menu: DraftMenu): string {
  const cat = new Map(menu.categories.map((c) => [c.id, c.name]))
  const lines = [TEMPLATE_HEADER.map(csvCell).join(',')]
  const rupees = (m: number) => (m % 100 === 0 ? String(m / 100) : (m / 100).toFixed(2))
  for (const i of menu.items) {
    // One row per variety (same dish name), or one row for an ordinary dish
    for (const v of i.variants.length ? i.variants : [null]) {
      const row = [
        cat.get(i.categoryId) ?? '',
        i.name,
        v?.name ?? '',
        rupees(v?.priceMinor ?? i.priceMinor),
        DIET_LABEL[v?.diet ?? i.diet],
        i.description,
        i.i18n.hi?.name ?? '',
        v?.i18n.hi?.name ?? '',
        i.i18n.hi?.description ?? '',
        i.spiceLevel,
        i.isBestseller ? 'Yes' : 'No',
        (v ? v.isAvailable : i.isAvailable) ? 'Yes' : 'No',
      ]
      lines.push(row.map(csvCell).join(','))
    }
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export const TEMPLATE_CSV = `\uFEFF${[
  TEMPLATE_HEADER.join(','),
  'Starters,Paneer Tikka,,280,Veg,Cottage cheese grilled in the tandoor,पनीर टिक्का,,,2,Yes,Yes',
  'Starters,Chicken 65,,320,Non-veg,Crispy spiced chicken,चिकन 65,,,3,No,Yes',
  'Chinese,Chowmein,Veg,120,Veg,Hakka noodles tossed in the wok,चाउमीन,वेज,,1,Yes,Yes',
  'Chinese,Chowmein,Paneer,150,Veg,,,पनीर,,,,',
  'Chinese,Chowmein,Egg,140,Egg,,,अंडा,,,,',
  'Chinese,Chowmein,Chicken,170,Non-veg,,,चिकन,,,,',
  'South Indian,Masala Dosa,,160,Veg,"Crisp dosa, potato masala, chutney",मसाला डोसा,,,1,Yes,Yes',
  'Desserts,Gulab Jamun,Half,50,Veg,Warm gulab jamuns,गुलाब जामुन,हाफ,,0,No,Yes',
  'Desserts,Gulab Jamun,Full,90,Veg,,,फुल,,,,',
].join('\r\n')}\r\n`
