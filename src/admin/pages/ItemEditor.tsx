import { useRef, useState } from 'react'
import { removeUnusedAssets, saveItem, type ItemInput } from '../../data/repos/adminRepo'
import { getDatabase } from '../../data/db'
import { assetUrl } from '../../data/storage'
import type { Diet, Menu, MenuItem } from '../../data/types'
import { importModel, importPhoto } from '../media'
import { useAdmin, type DirtyRef } from '../adminStore'
import { Bilingual, Button, Field, Page, Section, Segmented, Select, TextInput, Toggle, minorToPrice, priceToMinor } from '../ui'

type Form = Omit<ItemInput, 'priceMinor' | 'prepTimeMin' | 'serves' | 'calories'> & { price: string; prep: string; serves: string; kcal: string }

const MAX_PHOTOS = 6

function toForm(menu: Menu, it: MenuItem | null): Form {
  if (!it) {
    return {
      categoryId: menu.categories[0]?.id ?? '', name: '', shortDesc: '', description: '', price: '', diet: 'veg', spiceLevel: 0,
      prep: '', serves: '', kcal: '', isBestseller: false, isAvailable: true, isActive: true, imageAssetIds: [], modelAssetId: null,
      modelConfig: {}, ingredients: [], allergenIds: [], i18n: {},
    }
  }
  return {
    id: it.id, categoryId: it.categoryId, name: it.name, shortDesc: it.shortDesc, description: it.description, price: minorToPrice(it.priceMinor),
    diet: it.diet, spiceLevel: it.spiceLevel, prep: it.prepTimeMin?.toString() ?? '', serves: it.serves?.toString() ?? '', kcal: it.calories?.toString() ?? '',
    isBestseller: it.isBestseller, isAvailable: it.isAvailable, isActive: it.isActive, imageAssetIds: [...it.imageAssetIds], modelAssetId: it.modelAssetId,
    modelConfig: { ...it.modelConfig }, ingredients: it.ingredients.map((g) => ({ name: g.name, i18n: g.i18n })), allergenIds: [...it.allergenIds], i18n: it.i18n,
  }
}

const num = (s: string) => (s.trim() === '' ? null : Number(s))

export default function ItemEditor({ menu, item, dirtyRef, onClose }: { menu: Menu; item: MenuItem | null; dirtyRef: DirtyRef; onClose: () => void }) {
  const { run, notify } = useAdmin()
  const [f, setF] = useState<Form>(() => toForm(menu, item))
  const [busy, setBusy] = useState<string | null>(null)
  const [priceError, setPriceError] = useState<string | null>(null)
  const [modelInfo, setModelInfo] = useState<{ triangles: number; warnings: string[] } | null>(null)
  // Uploaded files aren't in the menu yet, so keep their preview URLs here.
  const [localUrls, setLocalUrls] = useState<Record<string, string>>({})
  const photoInput = useRef<HTMLInputElement>(null)
  const modelInput = useRef<HTMLInputElement>(null)

  const patch = (p: Partial<Form>) => {
    dirtyRef.current = true
    setF((x) => ({ ...x, ...p }))
  }
  const hi = (field: string, v: string) => patch({ i18n: { ...f.i18n, hi: { ...(f.i18n.hi ?? {}), [field]: v } } })
  const photoUrl = (id: string) => localUrls[id] ?? assetUrl(menu.assets[menu.assets[id]?.thumbAssetId ?? ''] ?? menu.assets[id])

  async function addPhotos(files: File[]) {
    if (!files.length) return
    const db = await getDatabase()
    const room = MAX_PHOTOS - f.imageAssetIds.length
    const list = files.slice(0, room)
    if (files.length > room) notify(`Only ${MAX_PHOTOS} photos per dish`, 'error')
    const added: string[] = []
    const urls: Record<string, string> = {}
    for (const [k, file] of list.entries()) {
      setBusy(`Adding photo ${k + 1} of ${list.length}…`)
      try {
        const id = await importPhoto(db, file)
        if (!f.imageAssetIds.includes(id) && !added.includes(id)) added.push(id)
        urls[id] = URL.createObjectURL(file)
      } catch (err) {
        notify(`${file.name}: ${err instanceof Error ? err.message : String(err)}`, 'error')
      }
    }
    setBusy(null)
    setLocalUrls((u) => ({ ...u, ...urls }))
    if (added.length) patch({ imageAssetIds: [...f.imageAssetIds, ...added] })
  }

  async function addModel(file: File | undefined) {
    if (!file) return
    setBusy('Checking 3D model…')
    try {
      const db = await getDatabase()
      const m = await importModel(db, file)
      setModelInfo({ triangles: m.triangles, warnings: m.warnings })
      patch({ modelAssetId: m.id })
      notify('3D model added. Save to keep it.')
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setBusy(null)
    }
  }

  const movePhoto = (i: number, d: -1 | 1) => {
    const ids = [...f.imageAssetIds]
    ;[ids[i], ids[i + d]] = [ids[i + d], ids[i]]
    patch({ imageAssetIds: ids })
  }

  async function save() {
    const priceMinor = priceToMinor(f.price)
    if (priceMinor === null) {
      setPriceError('Enter a price like 249 or 249.50')
      return
    }
    setPriceError(null)
    const { price: _p, prep, serves, kcal, ...rest } = f
    void _p
    const input: ItemInput = { ...rest, priceMinor, prepTimeMin: num(prep), serves: num(serves), calories: num(kcal) }
    const ok = await run(async (db) => {
      await saveItem(db, input)
      await removeUnusedAssets(db)
    }, item ? 'Dish saved' : 'Dish added')
    if (ok) {
      Object.values(localUrls).forEach((u) => URL.revokeObjectURL(u))
      onClose()
    }
  }

  const cancel = () => {
    if (dirtyRef.current && !window.confirm('Discard your changes to this dish?')) return
    Object.values(localUrls).forEach((u) => URL.revokeObjectURL(u))
    onClose()
  }

  const ingredients = f.ingredients
  const setIng = (k: number, p: { name?: string; hi?: string }) =>
    patch({
      ingredients: ingredients.map((g, i) =>
        i !== k ? g : { name: p.name ?? g.name, i18n: p.hi === undefined ? g.i18n : { ...g.i18n, hi: { ...(g.i18n.hi ?? {}), name: p.hi } } },
      ),
    })

  const modelAsset = f.modelAssetId ? menu.assets[f.modelAssetId] : null

  return (
    <Page
      title={item ? `Edit: ${item.name}` : 'New dish'}
      actions={
        <>
          <Button kind="secondary" onClick={cancel} data-testid="item-cancel">
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={!!busy} data-testid="item-save">
            Save dish
          </Button>
        </>
      }
    >
      <div className="max-w-4xl">
        <Section title="Basics">
          <Bilingual label="Dish name" max={80} required en={f.name} hi={f.i18n.hi?.name ?? ''} onEn={(v) => patch({ name: v })} onHi={(v) => hi('name', v)} testId="item-name" />
          <div className="grid grid-cols-2 gap-4">
            <Field label="Category *">
              <Select value={f.categoryId} onChange={(v) => patch({ categoryId: v })} options={menu.categories.map((c) => ({ value: c.id, label: c.name + (c.isActive ? '' : ' (hidden)') }))} testId="item-category" />
            </Field>
            <Field label={`Price (${menu.restaurant.currencySymbol}) *`} error={priceError}>
              <TextInput inputMode="decimal" value={f.price} onChange={(e) => patch({ price: e.target.value })} placeholder="249" data-testid="item-price" />
            </Field>
          </div>
          <Field label="Food type">
            <Segmented<Diet>
              value={f.diet}
              onChange={(v) => patch({ diet: v })}
              options={[
                { value: 'veg', label: '🟢 Veg' },
                { value: 'non_veg', label: '🔺 Non-veg' },
                { value: 'egg', label: '🥚 Egg' },
                { value: 'vegan', label: '🌱 Vegan' },
              ]}
              testId="item-diet"
            />
          </Field>
          <Field label="Spice level">
            <Segmented<number>
              value={f.spiceLevel}
              onChange={(v) => patch({ spiceLevel: v as 0 | 1 | 2 | 3 })}
              options={[
                { value: 0, label: 'None' },
                { value: 1, label: '🌶️ Mild' },
                { value: 2, label: '🌶️🌶️ Medium' },
                { value: 3, label: '🌶️🌶️🌶️ Hot' },
              ]}
            />
          </Field>
          <div className="grid grid-cols-3 gap-4">
            <Field label="Prep time (minutes)">
              <TextInput inputMode="numeric" value={f.prep} onChange={(e) => patch({ prep: e.target.value.replace(/\D/g, '') })} />
            </Field>
            <Field label="Serves (people)">
              <TextInput inputMode="numeric" value={f.serves} onChange={(e) => patch({ serves: e.target.value.replace(/\D/g, '') })} />
            </Field>
            <Field label="Calories (kcal)">
              <TextInput inputMode="numeric" value={f.kcal} onChange={(e) => patch({ kcal: e.target.value.replace(/\D/g, '') })} />
            </Field>
          </div>
        </Section>

        <Section title="On the menu">
          <Toggle label="Available" hint="Turn off when sold out. The dish stays on the menu, marked Sold out." checked={f.isAvailable} onChange={(v) => patch({ isAvailable: v })} />
          <Toggle label="Show on the menu" hint="Hidden dishes are kept but customers don't see them." checked={f.isActive} onChange={(v) => patch({ isActive: v })} />
          <Toggle label="Bestseller label" checked={f.isBestseller} onChange={(v) => patch({ isBestseller: v })} />
        </Section>

        <Section title="Descriptions">
          <Bilingual label="Short line (on the card)" max={140} en={f.shortDesc} hi={f.i18n.hi?.shortDesc ?? ''} onEn={(v) => patch({ shortDesc: v })} onHi={(v) => hi('shortDesc', v)} testId="item-short" />
          <Bilingual label="Full description" max={1000} multiline en={f.description} hi={f.i18n.hi?.description ?? ''} onEn={(v) => patch({ description: v })} onHi={(v) => hi('description', v)} />
        </Section>

        <Section title="Photos" hint={`Up to ${MAX_PHOTOS}. The first one is used on the menu card. Big photos are shrunk automatically.`}>
          <div className="flex flex-wrap gap-3" data-testid="item-photos">
            {f.imageAssetIds.map((id, i) => (
              <div key={id} className="relative h-32 w-32 overflow-hidden rounded-xl bg-ink-700">
                {photoUrl(id) && <img src={photoUrl(id) ?? ''} alt="" className="h-full w-full object-cover" />}
                {i === 0 && <span className="absolute left-1 top-1 rounded bg-gold px-1.5 text-xs font-semibold text-ink-950">Card</span>}
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/60 text-lg">
                  <button type="button" className="px-2 py-1 disabled:opacity-20" disabled={i === 0} onClick={() => movePhoto(i, -1)} aria-label="Move left">
                    ◀
                  </button>
                  <button type="button" className="px-2 py-1" onClick={() => patch({ imageAssetIds: f.imageAssetIds.filter((x) => x !== id) })} aria-label="Remove photo">
                    ✕
                  </button>
                  <button type="button" className="px-2 py-1 disabled:opacity-20" disabled={i === f.imageAssetIds.length - 1} onClick={() => movePhoto(i, 1)} aria-label="Move right">
                    ▶
                  </button>
                </div>
              </div>
            ))}
            {f.imageAssetIds.length < MAX_PHOTOS && (
              <button type="button" onClick={() => photoInput.current?.click()} className="flex h-32 w-32 flex-col items-center justify-center rounded-xl border-2 border-dashed border-ink-600 text-muted" data-testid="photo-add">
                <span className="text-3xl">+</span>
                <span className="text-sm">Add photo</span>
              </button>
            )}
          </div>
          <input
            ref={photoInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(e) => {
              // copy first: clearing the input empties its live FileList
              void addPhotos([...(e.target.files ?? [])])
              e.target.value = ''
            }}
            data-testid="photo-input"
          />
        </Section>

        <Section title="3D model" hint="A .glb file (or .gltf with everything inside). Under 10 MB and 50,000 triangles runs best on budget tablets.">
          {f.modelAssetId ? (
            <div className="flex items-center gap-4 rounded-xl bg-ink-900 p-4" data-testid="model-info">
              <span className="text-3xl">🧊</span>
              <div className="flex-1 text-sm">
                <p className="font-medium">{modelAsset ? `${(modelAsset.sizeBytes / 1024 / 1024).toFixed(1)} MB` : 'New model'}{modelInfo ? ` · ${modelInfo.triangles.toLocaleString()} triangles` : ''}</p>
                {modelInfo?.warnings.map((w) => (
                  <p key={w} className="text-gold">
                    ⚠ {w}
                  </p>
                ))}
              </div>
              <Button kind="secondary" onClick={() => modelInput.current?.click()}>
                Replace
              </Button>
              <Button kind="ghost" onClick={() => (patch({ modelAssetId: null }), setModelInfo(null))}>
                Remove
              </Button>
            </div>
          ) : (
            <Button kind="secondary" onClick={() => modelInput.current?.click()} data-testid="model-add">
              + Add 3D model
            </Button>
          )}
          <input
            ref={modelInput}
            type="file"
            accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
            hidden
            onChange={(e) => {
              void addModel(e.target.files?.[0])
              e.target.value = ''
            }}
            data-testid="model-input"
          />
          <Field label="Steam (hot dishes)" hint="Shows rising steam in 3D and on the photo.">
            <Segmented<number>
              value={f.modelConfig.steam ?? 0}
              onChange={(v) => patch({ modelConfig: { ...f.modelConfig, steam: v as 0 | 1 | 2 | 3 } })}
              options={[
                { value: 0, label: 'Off' },
                { value: 1, label: 'Light' },
                { value: 2, label: 'Medium' },
                { value: 3, label: 'Strong' },
              ]}
              testId="item-steam"
            />
          </Field>
          {f.modelAssetId && (
            <div className="grid grid-cols-2 gap-4">
              <Field label="Size in 3D" hint="1 = automatic fit">
                <input type="range" min={0.5} max={2} step={0.05} value={f.modelConfig.scale ?? 1} onChange={(e) => patch({ modelConfig: { ...f.modelConfig, scale: Number(e.target.value) } })} className="w-full accent-[#c8a96a]" />
              </Field>
              <Field label="Starting angle" hint="Which side faces the customer first">
                <input type="range" min={0} max={360} step={5} value={Math.round(((f.modelConfig.rotationY ?? 0) * 180) / Math.PI)} onChange={(e) => patch({ modelConfig: { ...f.modelConfig, rotationY: (Number(e.target.value) * Math.PI) / 180 } })} className="w-full accent-[#c8a96a]" />
              </Field>
            </div>
          )}
        </Section>

        <Section title="Ingredients">
          {ingredients.map((g, k) => (
            <div key={k} className="flex gap-3">
              <TextInput placeholder="English" value={g.name} onChange={(e) => setIng(k, { name: e.target.value })} />
              <TextInput placeholder="हिंदी (optional)" lang="hi" value={g.i18n.hi?.name ?? ''} onChange={(e) => setIng(k, { hi: e.target.value })} />
              <Button kind="ghost" onClick={() => patch({ ingredients: ingredients.filter((_, i) => i !== k) })} aria-label="Remove ingredient">
                ✕
              </Button>
            </div>
          ))}
          <Button kind="secondary" onClick={() => patch({ ingredients: [...ingredients, { name: '', i18n: {} }] })} data-testid="ing-add">
            + Add ingredient
          </Button>
        </Section>

        <Section title="Allergens" hint="Tick everything the dish contains.">
          <div className="grid grid-cols-3 gap-2">
            {menu.allergens.map((a) => {
              const on = f.allergenIds.includes(a.id)
              return (
                <button
                  type="button"
                  key={a.id}
                  onClick={() => patch({ allergenIds: on ? f.allergenIds.filter((x) => x !== a.id) : [...f.allergenIds, a.id] })}
                  className={`flex items-center gap-2 rounded-xl px-4 py-3 text-left ${on ? 'bg-gold/20 text-gold ring-1 ring-gold' : 'bg-ink-900 text-cream/80'}`}
                  aria-pressed={on}
                >
                  <span>{a.icon}</span>
                  {a.name}
                </button>
              )
            })}
          </div>
        </Section>

        <div className="mb-10 flex gap-3">
          <Button onClick={() => void save()} disabled={!!busy}>
            Save dish
          </Button>
          <Button kind="secondary" onClick={cancel}>
            Cancel
          </Button>
        </div>
      </div>

      {busy && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/60">
          <div className="flex items-center gap-4 rounded-2xl bg-ink-800 px-6 py-5">
            <div className="h-7 w-7 animate-spin rounded-full border-4 border-ink-600 border-t-gold" />
            {busy}
          </div>
        </div>
      )}
    </Page>
  )
}
