import { useRef, useState } from 'react'
import { Button, Field, Segmented, Select, TextArea, TextInput, Toggle, minorToPrice, priceToMinor } from '../admin/ui'
import { ALLERGENS } from '../data/allergenList'
import { uploadModel, uploadPhoto } from './api'
import type { DraftItem } from './draft'
import { Sheet } from './MenuTab'
import { MovingPhoto } from '../guest/MovingPhoto'
import '../guest/guest-motion.css'
import { useOwner } from './store'
import { VariantsEditor, blank, fromRows, toRows } from './VariantsEditor'
import { syncFromVariants } from '../lib/variants'
import { toHindiName } from '../lib/hindiName'

type I18nKey = 'name' | 'description'

/** Everything about one dish. Changes are kept only when Save is pressed. */
export function ItemForm({ item, isNew, onSave, onClose, onDelete }: { item: DraftItem; isNew: boolean; onSave: (i: DraftItem) => void; onClose: () => void; onDelete: () => void }) {
  const { draft, restaurant, edit } = useOwner()
  const [it, setIt] = useState<DraftItem>(structuredClone(item))
  const [price, setPrice] = useState(isNew ? '' : minorToPrice(item.priceMinor))
  const [ingredients, setIngredients] = useState(item.ingredients.map((g) => (typeof g === 'string' ? g : g.name)).join(', '))
  const [busy, setBusy] = useState<'' | 'photo' | 'model'>('')
  const [err, setErr] = useState('')
  const [warn, setWarn] = useState<string[]>([])
  const [show3d, setShow3d] = useState(!!item.model)
  const [rows, setRows] = useState(() => toRows(item.variants))
  // One price, or a price per variety (Fried Rice: Veg ₹120, Paneer ₹150 — no price for "Fried Rice" itself)
  const [many, setMany] = useState(() => (item.variants?.length ?? 0) > 0)
  // The Hindi name follows the English one until the owner changes it by hand
  const [hiAuto, setHiAuto] = useState(() => !item.i18n.hi?.name || item.i18n.hi.name === toHindiName(item.name))
  const photoInput = useRef<HTMLInputElement>(null)
  const modelInput = useRef<HTMLInputElement>(null)
  if (!draft || !restaurant) return null

  const set = (patch: Partial<DraftItem>) => setIt((x) => ({ ...x, ...patch }))
  const setHi = (key: I18nKey, v: string) => setIt((x) => ({ ...x, i18n: { ...x.i18n, hi: { ...x.i18n.hi, [key]: v } } }))
  const setCfg = (patch: Partial<DraftItem['modelConfig']>) => setIt((x) => ({ ...x, modelConfig: { ...x.modelConfig, ...patch } }))
  const priceMinor = priceToMinor(price)

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return
    setErr('')
    setBusy('photo')
    try {
      const urls: string[] = []
      for (const f of [...files].slice(0, 10 - it.images.length)) {
        const { url, thumb } = await uploadPhoto(restaurant.id, f)
        urls.push(url)
        edit((d) => void (d.thumbs[url] = thumb))
      }
      setIt((x) => ({ ...x, images: [...x.images, ...urls].slice(0, 10) }))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }
  const addModel = async (file: File | undefined) => {
    if (!file) return
    setErr('')
    setWarn([])
    setBusy('model')
    try {
      const { url, warnings } = await uploadModel(restaurant.id, file)
      setWarn(warnings)
      setIt((x) => ({ ...x, model: url, modelConfig: { steam: x.modelConfig.steam } }))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }

  const save = () => {
    if (!it.name.trim() || it.name === 'New dish') return setErr('Give the dish a name.')
    const opts = many ? fromRows(rows) : { variants: [] }
    if ('error' in opts && opts.error) return setErr(opts.error)
    if (many && !opts.variants.length) return setErr('Add the varieties with their prices (e.g. Veg 120, Paneer 150), or choose “One price”.')
    if (!opts.variants.length && priceMinor === null) return setErr('Enter the price in rupees, e.g. 249 or 249.50.')
    const ing = ingredients
      .split(',')
      .map((s) => s.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 40)
    // With varieties, the dish's own price and type follow them (lowest price, veg only if all are)
    onSave(syncFromVariants({ ...it, name: it.name.trim(), priceMinor: priceMinor ?? 0, ingredients: ing, variants: opts.variants }))
  }

  return (
    <Sheet title={isNew ? 'New dish' : 'Edit dish'} onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Dish name *">
          <TextInput
            autoFocus={isNew}
            maxLength={80}
            value={it.name === 'New dish' ? '' : it.name}
            onChange={(e) => {
              const name = e.target.value
              setIt((x) => ({ ...x, name, ...(hiAuto ? { i18n: { ...x.i18n, hi: { ...x.i18n.hi, name: toHindiName(name) } } } : {}) }))
            }}
            placeholder="Paneer Tikka"
            data-testid="item-form-name"
          />
        </Field>
        <Field label="Name in Hindi" hint={hiAuto && it.i18n.hi?.name ? '✨ Written for you · change it if it’s wrong' : 'Shown when a guest taps हि'}>
          <TextInput
            lang="hi"
            maxLength={80}
            value={it.i18n.hi?.name ?? ''}
            onChange={(e) => {
              setHi('name', e.target.value)
              setHiAuto(!e.target.value)
            }}
            placeholder="पनीर टिक्का"
            data-testid="item-form-name-hi"
          />
        </Field>
        <Field label="Category">
          <Select value={it.categoryId} onChange={(v) => set({ categoryId: v })} options={draft.menu.categories.map((c) => ({ value: c.id, label: c.name }))} />
        </Field>
      </div>

      {/* Price: one rate, or one per variety (then the dish has no rate of its own) */}
      <div className="space-y-3">
        <p className="text-sm font-medium text-cream/90">Price *</p>
        <Segmented
          value={many ? 'many' : 'one'}
          onChange={(v) => {
            setMany(v === 'many')
            if (v === 'many' && !rows.length) setRows([blank(it.diet), blank(it.diet)])
          }}
          options={[
            { value: 'one', label: 'One price' },
            { value: 'many', label: 'Varieties / sizes' },
          ]}
          testId="price-mode"
        />
        {many ? (
          <VariantsEditor rows={rows} onChange={setRows} defaultDiet={it.diet} />
        ) : (
          <div className="max-w-xs">
            <TextInput inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="₹ 249" aria-label="Price (₹)" data-testid="item-form-price" />
            <p className="mt-1 text-xs text-muted">Veg / Paneer / Chicken, or Half / Full with different rates? Choose “Varieties / sizes”.</p>
          </div>
        )}
      </div>

      {/* With varieties, each one has its own veg / non-veg mark */}
      {!many && (
        <Field label="Type">
          <Segmented
            value={it.diet}
            onChange={(v) => set({ diet: v })}
            options={[
              { value: 'veg', label: '🟢 Veg' },
              { value: 'non_veg', label: '🔺 Non-veg' },
              { value: 'egg', label: '🥚 Egg' },
              { value: 'vegan', label: '🌱 Vegan' },
            ]}
          />
        </Field>
      )}

      {/* Photos */}
      <div>
        <p className="mb-1.5 text-sm font-medium">Photos</p>
        <div className="flex flex-wrap gap-3">
          {it.images.map((src, k) => (
            <div key={src} className="relative h-20 w-20 overflow-hidden rounded-xl bg-ink-700">
              <img src={src} alt="" className="h-full w-full object-cover" />
              {k === 0 && <span className="absolute left-0 top-0 rounded-br-md bg-gold px-1.5 text-[10px] font-bold text-ink-950">Cover</span>}
              <button onClick={() => set({ images: it.images.filter((x) => x !== src) })} className="absolute right-1 top-1 h-6 w-6 rounded-full bg-black/70 text-xs" aria-label="Remove photo">
                ✕
              </button>
              {k > 0 && (
                <button onClick={() => set({ images: [src, ...it.images.filter((x) => x !== src)] })} className="absolute bottom-0 left-0 right-0 bg-black/60 text-[10px]">
                  Make cover
                </button>
              )}
            </div>
          ))}
          {it.images.length < 10 && (
            <button onClick={() => photoInput.current?.click()} disabled={!!busy} className="flex h-20 w-20 flex-col items-center justify-center rounded-xl border-2 border-dashed border-ink-600 text-xs text-muted" data-testid="add-photo">
              {busy === 'photo' ? 'Uploading…' : <>＋<br />Photo</>}
            </button>
          )}
        </div>
        <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void addPhotos(e.target.files).finally(() => (e.target.value = ''))} data-testid="photo-input" />
      </div>

      {/* How the photo moves on the menu (dishes without 3D) */}
      {it.images[0] && !it.model && (
        <div className="flex gap-4 rounded-2xl bg-ink-900 p-4">
          <div className="relative aspect-[4/3] w-32 shrink-0 overflow-hidden rounded-xl bg-ink-700" data-testid="motion-preview">
            <MovingPhoto src={draft.thumbs[it.images[0]] ?? it.images[0]} motion={it.photoMotion} eager />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-medium">Movement on the menu</p>
            <Segmented
              value={it.photoMotion}
              onChange={(v) => set({ photoMotion: v })}
              testId="photo-motion"
              options={[
                { value: 'zoom', label: 'Slow zoom' },
                { value: 'turn', label: 'Plate turns' },
                { value: 'none', label: 'Still' },
              ]}
            />
            <p className="text-xs text-muted">“Plate turns” suits round plates photographed from above.</p>
          </div>
        </div>
      )}

      {/* 3D model: optional add-on */}
      {!restaurant?.allow_3d && !it.model ? (
        <div className="rounded-2xl border border-dashed border-ink-600 px-4 py-3 text-sm" data-testid="3d-locked">
          <span className="font-medium">🔒 3D model</span> <span className="text-muted">· a paid add-on (Pro plan). Photos already move on the menu. See Account to upgrade.</span>
        </div>
      ) : !show3d ? (
        <button onClick={() => setShow3d(true)} className="w-full rounded-2xl border border-dashed border-ink-600 px-4 py-3 text-left text-sm" data-testid="show-3d">
          <span className="font-medium">＋ 3D model</span> <span className="text-muted">· optional add-on for special dishes (turn around + see on table)</span>
        </button>
      ) : (
      <div className="rounded-2xl bg-ink-900 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="font-medium">3D model <span className="text-xs font-normal text-muted">(optional)</span></p>
            <p className="text-xs text-muted">{it.model ? 'Guests can turn this dish around and see it on their table (AR).' : 'Upload a .glb file of the dish (we can make one for you).'}</p>
          </div>
          <div className="flex shrink-0 gap-2">
            {it.model && (
              <Button kind="ghost" className="!px-3 !text-chili text-sm" onClick={() => set({ model: undefined, modelConfig: { steam: it.modelConfig.steam } })}>
                Remove
              </Button>
            )}
            <Button kind="secondary" className="!px-4 text-sm" disabled={!!busy || !restaurant?.allow_3d} onClick={() => modelInput.current?.click()} data-testid="add-model">
              {busy === 'model' ? 'Checking…' : it.model ? 'Replace' : 'Upload'}
            </Button>
          </div>
        </div>
        <input ref={modelInput} type="file" accept=".glb,model/gltf-binary" hidden onChange={(e) => void addModel(e.target.files?.[0]).finally(() => (e.target.value = ''))} data-testid="model-input" />
        {it.model && (
          <div className="mt-4 space-y-3">
            <p className="text-xs text-gold" data-testid="model-ok">
              ✓ 3D model added
            </p>
            <Field label={`Size on the plate: ${Math.round((it.modelConfig.scale ?? 1) * 100)}%`}>
              <input type="range" min={0.6} max={1.4} step={0.05} value={it.modelConfig.scale ?? 1} onChange={(e) => setCfg({ scale: Number(e.target.value) })} className="w-full accent-[#c8a96a]" />
            </Field>
          </div>
        )}
        {warn.map((w) => (
          <p key={w} className="mt-2 text-xs text-gold">
            ⚠ {w}
          </p>
        ))}
      </div>
      )}

      <Field label="Hot steam">
        <Segmented
          value={it.modelConfig.steam ?? 0}
          onChange={(v) => setCfg({ steam: v as 0 | 1 | 2 | 3 })}
          options={[
            { value: 0, label: 'Off' },
            { value: 1, label: 'Light' },
            { value: 2, label: 'Medium' },
            { value: 3, label: 'Strong' },
          ]}
        />
      </Field>

      <Field label="Description">
        <TextArea maxLength={1000} value={it.description} onChange={(e) => set({ description: e.target.value })} placeholder="Soft paneer cubes marinated in spices, grilled in the tandoor" />
      </Field>
      <Field label="Description in Hindi" hint="Optional">
        <TextArea lang="hi" maxLength={1000} value={it.i18n.hi?.description ?? ''} onChange={(e) => setHi('description', e.target.value)} />
      </Field>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Field label="Spice">
          <Select value={String(it.spiceLevel)} onChange={(v) => set({ spiceLevel: Number(v) })} options={['Not spicy', '🌶 Mild', '🌶🌶 Medium', '🌶🌶🌶 Hot'].map((l, k) => ({ value: String(k), label: l }))} />
        </Field>
        <Field label="Ready in (min)">
          <TextInput inputMode="numeric" value={it.prepTimeMin ?? ''} onChange={(e) => set({ prepTimeMin: e.target.value ? Math.min(600, parseInt(e.target.value, 10) || 0) : null })} />
        </Field>
        <Field label="Serves">
          <TextInput inputMode="numeric" value={it.serves ?? ''} onChange={(e) => set({ serves: e.target.value ? Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)) : null })} />
        </Field>
      </div>

      <Field label="Ingredients" hint="Separate with commas">
        <TextInput maxLength={1200} value={ingredients} onChange={(e) => setIngredients(e.target.value)} placeholder="Paneer, curd, capsicum, onion" />
      </Field>

      <div>
        <p className="mb-1.5 text-sm font-medium">Allergens</p>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => {
            const on = it.allergens.includes(a.id)
            return (
              <button
                key={a.id}
                onClick={() => set({ allergens: on ? it.allergens.filter((x) => x !== a.id) : [...it.allergens, a.id] })}
                className={`rounded-full px-3 py-1.5 text-sm ${on ? 'bg-cream text-ink-950' : 'bg-ink-900 text-cream/80'}`}
              >
                {a.icon} {a.name}
              </button>
            )
          })}
        </div>
      </div>

      <div className="space-y-2 rounded-2xl bg-ink-900 px-4 py-3">
        <Toggle label="Bestseller" hint="Shows a badge on the menu" checked={it.isBestseller} onChange={(v) => set({ isBestseller: v })} />
        <Toggle label="In stock" hint="Off shows “Sold out”" checked={it.isAvailable} onChange={(v) => set({ isAvailable: v })} />
        <Toggle label="Show on menu" hint="Off hides the dish without deleting it" checked={it.isActive} onChange={(v) => set({ isActive: v })} />
      </div>

      {err && (
        <p className="rounded-xl bg-chili/15 px-4 py-3 text-sm text-chili" role="alert" data-testid="item-form-error">
          {err}
        </p>
      )}
      <div className="sticky bottom-0 -mx-5 -mb-5 flex justify-between gap-3 border-t border-ink-700 bg-ink-800 px-5 py-4">
        {!isNew ? (
          <Button kind="ghost" className="!text-chili" onClick={onDelete}>
            Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-3">
          <Button kind="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!!busy} data-testid="item-form-save">
            Save
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
