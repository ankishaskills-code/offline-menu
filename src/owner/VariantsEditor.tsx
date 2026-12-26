import { Button, TextInput, minorToPrice, priceToMinor } from '../admin/ui'
import type { Diet, Variant } from '../data/types'
import { newId } from './draft'
import { toHindiName } from '../lib/hindiName'

/** One row while editing: the price stays text until Save. */
export interface VariantRow {
  id: string
  name: string
  nameHi: string
  price: string
  diet: Diet
  isAvailable: boolean
  /** The Hindi name follows the English one until the owner types their own */
  hiAuto: boolean
}

export const toRows = (list: Variant[] = []): VariantRow[] =>
  list.map((v) => ({
    id: v.id,
    name: v.name,
    nameHi: v.i18n.hi?.name ?? '',
    price: minorToPrice(v.priceMinor),
    diet: v.diet,
    isAvailable: v.isAvailable,
    hiAuto: !v.i18n.hi?.name || v.i18n.hi.name === toHindiName(v.name),
  }))

/** Rows → options, or the first problem to show. Empty rows are dropped. */
export function fromRows(rows: VariantRow[]): {
  variants: Variant[]
  error?: string
} {
  const filled = rows.filter((r) => r.name.trim() || r.price.trim())
  const variants: Variant[] = []
  for (const [k, r] of filled.entries()) {
    const price = priceToMinor(r.price)
    if (!r.name.trim())
      return {
        variants,
        error: `Option ${k + 1}: give it a name (e.g. Veg, Half).`,
      }
    if (price === null)
      return {
        variants,
        error: `Option “${r.name.trim()}”: enter the price, e.g. 120.`,
      }
    variants.push({
      id: r.id,
      name: r.name.trim().slice(0, 60),
      priceMinor: price,
      diet: r.diet,
      isAvailable: r.isAvailable,
      i18n: r.nameHi.trim() ? { hi: { name: r.nameHi.trim().slice(0, 60) } } : {},
    })
  }
  const names = variants.map((v) => v.name.toLowerCase())
  const dup = names.find((n, i) => names.indexOf(n) !== i)
  if (dup) return { variants, error: `Two options are called “${dup}”.` }
  if (variants.length === 1)
    return {
      variants,
      error: 'Add at least 2 options, or remove the option and use the dish price.',
    }
  return { variants }
}

const blank = (diet: Diet): VariantRow => ({
  id: newId('v'),
  name: '',
  nameHi: '',
  price: '',
  diet,
  isAvailable: true,
  hiAuto: true,
})

const DIETS: { value: Diet; label: string }[] = [
  { value: 'veg', label: '🟢' },
  { value: 'non_veg', label: '🔺' },
  { value: 'egg', label: '🥚' },
]

/** "Varieties / sizes": Veg ₹120, Paneer ₹150, Chicken ₹170 — or Half / Full. */
export function VariantsEditor({ rows, onChange, defaultDiet }: { rows: VariantRow[]; onChange: (r: VariantRow[]) => void; defaultDiet: Diet }) {
  const set = (k: number, patch: Partial<VariantRow>) => onChange(rows.map((r, i) => (i === k ? { ...r, ...patch } : r)))
  const add = () => onChange([...rows, blank(defaultDiet)])
  const move = (k: number, d: -1 | 1) => {
    const next = [...rows]
    const [r] = next.splice(k, 1)
    next.splice(k + d, 0, r)
    onChange(next)
  }

  return (
    <div className="rounded-2xl bg-ink-900 p-4" data-testid="variants-editor">
      <p className="font-medium">Varieties / sizes</p>
      <p className="text-xs text-muted">
        {rows.length
          ? 'Each option has its own price. Guests see “from ₹…” on the menu and all options on the dish page.'
          : 'One dish, many options: Veg / Paneer / Chicken, or Half / Full. Optional.'}
      </p>
      {rows.length > 0 && (
        <div className="mt-3 space-y-2">
          {rows.map((r, k) => (
            <div key={r.id} className={`rounded-xl bg-ink-800 p-2 ${r.isAvailable ? '' : 'opacity-60'}`} data-testid="variant-row">
              <div className="flex flex-wrap items-center gap-2">
                <TextInput
                  value={r.name}
                  onChange={(e) => set(k, { name: e.target.value, ...(r.hiAuto ? { nameHi: toHindiName(e.target.value) } : {}) })}
                  maxLength={60}
                  placeholder={k === 0 ? 'Veg' : k === 1 ? 'Paneer' : 'Option'}
                  className="min-w-0 flex-1 !py-2"
                  data-testid="variant-name"
                />
                <TextInput value={r.price} onChange={(e) => set(k, { price: e.target.value })} inputMode="decimal" placeholder="₹" className="!w-24 !py-2" data-testid="variant-price-input" />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <TextInput
                  lang="hi"
                  value={r.nameHi}
                  onChange={(e) => set(k, { nameHi: e.target.value, hiAuto: !e.target.value })}
                  maxLength={60}
                  placeholder="हिंदी नाम (optional)"
                  className="min-w-0 flex-1 !py-1.5 text-sm"
                />
                <div className="inline-flex rounded-lg bg-ink-900 p-0.5">
                  {DIETS.map((d) => (
                    <button
                      key={d.value}
                      onClick={() => set(k, { diet: d.value })}
                      className={`rounded-md px-2 py-1 text-sm ${r.diet === d.value ? 'bg-ink-600' : 'opacity-50'}`}
                      aria-label={d.value}
                      data-testid={`variant-diet-${d.value}`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => set(k, { isAvailable: !r.isAvailable })}
                  className={`rounded-lg px-2 py-1 text-xs ${r.isAvailable ? 'bg-veg/20 text-veg' : 'bg-chili/20 text-chili'}`}
                  data-testid="variant-available"
                >
                  {r.isAvailable ? 'In stock' : 'Sold out'}
                </button>
                <button onClick={() => k > 0 && move(k, -1)} disabled={k === 0} className="px-1 text-muted disabled:opacity-30" aria-label="Move up">
                  ↑
                </button>
                <button onClick={() => k < rows.length - 1 && move(k, 1)} disabled={k === rows.length - 1} className="px-1 text-muted disabled:opacity-30" aria-label="Move down">
                  ↓
                </button>
                <button onClick={() => onChange(rows.filter((_, i) => i !== k))} className="px-1 text-chili" aria-label="Remove option" data-testid="variant-remove">
                  ✕
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Button
        kind="secondary"
        className="mt-3 !px-4 !py-2 text-sm"
        onClick={() => (rows.length ? add() : onChange([blank(defaultDiet), blank(defaultDiet)]))}
        data-testid="variant-add"
        disabled={rows.length >= 20}
      >
        ＋ {rows.length ? 'Add option' : 'Add varieties / sizes'}
      </Button>
    </div>
  )
}
