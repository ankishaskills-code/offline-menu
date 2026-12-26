import { useState } from 'react'
import { Button, Confirm, Switch, TextInput, minorToPrice, priceToMinor } from '../admin/ui'
import { DietMark } from '../customer/DietMark'
import { ItemForm } from './ItemForm'
import { countMissingHindi, fillMissingHindi, newCategory, newItem, type DraftCategory, type DraftItem } from './draft'
import { toHindiName } from '../lib/hindiName'
import { sampleMenu } from './sample'
import { useOwner } from './store'

/** Categories and dishes: quick price and "sold out" changes right in the list. */
export function MenuTab({ onGoImport }: { onGoImport: () => void }) {
  const { draft, edit } = useOwner()
  const [editing, setEditing] = useState<DraftItem | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [catEdit, setCatEdit] = useState<DraftCategory | null>(null)
  const [confirm, setConfirm] = useState<{ title: string; message: string; label?: string; danger?: boolean; run: () => void } | null>(null)
  const [query, setQuery] = useState('')
  if (!draft) return null
  const { categories, items } = draft.menu

  const addCategory = () => {
    const c = newCategory('New category')
    edit((d) => void d.menu.categories.push(c))
    setCatEdit(c)
  }
  const addItem = (categoryId: string) => {
    setIsNew(true)
    setEditing(newItem(categoryId, ''))
  }
  const patchItem = (id: string, patch: Partial<DraftItem>) =>
    edit((d) => {
      const i = d.menu.items.find((x) => x.id === id)
      if (i) Object.assign(i, patch)
    })
  const move = <T extends { id: string }>(list: T[], id: string, by: -1 | 1) => {
    const at = list.findIndex((x) => x.id === id)
    const to = at + by
    if (at < 0 || to < 0 || to >= list.length) return
    ;[list[at], list[to]] = [list[to], list[at]]
  }

  if (!categories.length) {
    return (
      <div className="rounded-3xl bg-ink-800 p-6 text-center sm:p-10" data-testid="menu-empty">
        <h2 className="text-2xl font-bold">Let’s add your menu</h2>
        <p className="mx-auto mt-2 max-w-md text-muted">Upload your menu from Excel, add dishes one by one, or start from our sample menu and change it.</p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Button onClick={onGoImport}>Upload Excel / CSV</Button>
          <Button kind="secondary" onClick={addCategory} data-testid="add-first-category">
            Add a category
          </Button>
          <Button kind="secondary" onClick={() => edit((d) => void (d.menu = sampleMenu(d.menu)))} data-testid="use-sample">
            Use sample menu
          </Button>
        </div>
      </div>
    )
  }

  const missingHi = countMissingHindi(draft.menu)
  const q = query.trim().toLowerCase()
  const shown = (catId: string) => items.filter((i) => i.categoryId === catId && (!q || i.name.toLowerCase().includes(q)))

  return (
    <div className="space-y-5">
      <div className="flex gap-3">
        <TextInput type="search" placeholder="Find a dish" value={query} onChange={(e) => setQuery(e.target.value)} className="!py-2.5" />
        <Button kind="secondary" onClick={addCategory} className="shrink-0 !py-2.5 text-sm" data-testid="add-category">
          + Category
        </Button>
      </div>

      {missingHi > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink-800 px-4 py-3 text-sm" data-testid="hindi-missing">
          <span>
            <b>{missingHi}</b> {missingHi === 1 ? 'name has' : 'names have'} no Hindi yet. Guests who tap हि see English there.
          </span>
          <Button kind="secondary" className="!px-4 !py-2 text-sm" onClick={() => edit((d) => fillMissingHindi(d.menu))} data-testid="fill-hindi">
            ✨ Fill Hindi names
          </Button>
        </div>
      )}

      {categories.map((c, ci) => {
        const list = shown(c.id)
        if (q && !list.length) return null
        return (
          <section key={c.id} className="overflow-hidden rounded-2xl bg-ink-800" data-testid="category">
            <div className="flex items-center gap-2 border-b border-ink-700 px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2 className={`truncate text-lg font-semibold ${c.isActive ? '' : 'text-muted line-through'}`}>{c.name}</h2>
                <p className="text-xs text-muted">
                  {items.filter((i) => i.categoryId === c.id).length} dishes{c.isActive ? '' : ' · hidden'}
                </p>
              </div>
              <IconBtn label="Move up" disabled={ci === 0} onClick={() => edit((d) => move(d.menu.categories, c.id, -1))}>
                ↑
              </IconBtn>
              <IconBtn label="Move down" disabled={ci === categories.length - 1} onClick={() => edit((d) => move(d.menu.categories, c.id, 1))}>
                ↓
              </IconBtn>
              <button className="rounded-lg px-3 py-2 text-sm text-gold" onClick={() => setCatEdit(c)}>
                Edit
              </button>
            </div>
            <ul>
              {list.map((i) => (
                <ItemRow
                  key={i.id}
                  item={i}
                  onOpen={() => {
                    setIsNew(false)
                    setEditing(i)
                  }}
                  onPrice={(p) => patchItem(i.id, { priceMinor: p })}
                  onAvailable={(v) => patchItem(i.id, { isAvailable: v })}
                  onUp={() => edit((d) => moveWithin(d.menu.items, i.id, -1))}
                  onDown={() => edit((d) => moveWithin(d.menu.items, i.id, 1))}
                />
              ))}
            </ul>
            <button className="w-full px-4 py-3 text-left text-sm font-semibold text-gold" onClick={() => addItem(c.id)} data-testid="add-item">
              + Add dish
            </button>
          </section>
        )
      })}

      {editing && (
        <ItemForm
          item={editing}
          isNew={isNew}
          onClose={() => setEditing(null)}
          onSave={(item) => {
            edit((d) => {
              const at = d.menu.items.findIndex((x) => x.id === item.id)
              if (at >= 0) d.menu.items[at] = item
              else d.menu.items.push(item)
            })
            setEditing(null)
          }}
          onDelete={() =>
            setConfirm({
              title: `Delete “${editing.name}”?`,
              message: 'The dish is removed from your menu. Guests stop seeing it after you publish.',
              run: () => {
                edit((d) => void (d.menu.items = d.menu.items.filter((x) => x.id !== editing.id)))
                setEditing(null)
              },
            })
          }
        />
      )}

      {catEdit && (
        <CategoryForm
          category={categories.find((c) => c.id === catEdit.id) ?? catEdit}
          count={items.filter((i) => i.categoryId === catEdit.id).length}
          onClose={() => setCatEdit(null)}
          onSave={(c) => {
            edit((d) => {
              const at = d.menu.categories.findIndex((x) => x.id === c.id)
              if (at >= 0) d.menu.categories[at] = c
            })
            setCatEdit(null)
          }}
          onDelete={(n) =>
            setConfirm({
              title: `Delete “${catEdit.name}”?`,
              message: n ? `Its ${n} dish${n === 1 ? '' : 'es'} will be deleted too.` : 'This category is empty.',
              run: () => {
                edit((d) => {
                  d.menu.categories = d.menu.categories.filter((x) => x.id !== catEdit.id)
                  d.menu.items = d.menu.items.filter((x) => x.categoryId !== catEdit.id)
                })
                setCatEdit(null)
              },
            })
          }
        />
      )}

      {confirm && (
        <Confirm
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.label ?? 'Delete'}
          danger={confirm.danger ?? true}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            confirm.run()
            setConfirm(null)
          }}
        />
      )}
    </div>
  )
}

/** Moves a dish up or down among the dishes of its own category. */
function moveWithin(items: DraftItem[], id: string, by: -1 | 1) {
  const at = items.findIndex((x) => x.id === id)
  if (at < 0) return
  const cat = items[at].categoryId
  let to = at + by
  while (to >= 0 && to < items.length && items[to].categoryId !== cat) to += by
  if (to < 0 || to >= items.length) return
  ;[items[at], items[to]] = [items[to], items[at]]
}

function IconBtn({ label, children, ...rest }: { label: string; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button aria-label={label} title={label} className="h-9 w-9 rounded-lg text-cream/70 disabled:opacity-25" {...rest}>
      {children}
    </button>
  )
}

function ItemRow({ item, onOpen, onPrice, onAvailable, onUp, onDown }: {
  item: DraftItem; onOpen: () => void; onPrice: (p: number) => void; onAvailable: (v: boolean) => void; onUp: () => void; onDown: () => void
}) {
  const [price, setPrice] = useState(minorToPrice(item.priceMinor))
  const [focused, setFocused] = useState(false)
  const value = focused ? price : minorToPrice(item.priceMinor)
  const bad = priceToMinor(value) === null
  const photo = item.images[0]
  return (
    <li className="flex items-center gap-3 border-b border-ink-700/60 px-4 py-3 last:border-b-0" data-testid="item-row">
      <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-ink-700">
          {photo && <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" />}
          {item.model && <span className="absolute bottom-0 right-0 rounded-tl-md bg-gold px-1 text-[9px] font-bold text-ink-950">3D</span>}
        </span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <DietMark diet={item.diet} size={14} />
            <span className={`truncate font-medium ${item.isActive ? '' : 'text-muted line-through'}`} data-testid="item-name">
              {item.name}
            </span>
          </span>
          <span className="block truncate text-xs text-muted">
            {!item.isActive ? (
              'Hidden'
            ) : !item.isAvailable ? (
              <span className="text-chili">Sold out</span>
            ) : item.variants.length ? (
              <span data-testid="item-variants">
                {item.variants.length} options · {item.variants.map((v) => v.name).join(', ')}
              </span>
            ) : item.isBestseller ? (
              'Bestseller'
            ) : (
              item.description || 'Tap to edit'
            )}
          </span>
        </span>
      </button>
      <div className="hidden flex-col sm:flex">
        <IconBtn label="Move up" onClick={onUp}>
          ▴
        </IconBtn>
        <IconBtn label="Move down" onClick={onDown}>
          ▾
        </IconBtn>
      </div>
      {item.variants.length ? (
        // Each variety has its own price: change them in the dish form
        <button onClick={onOpen} className="w-24 shrink-0 rounded-xl border border-ink-600 py-2 pr-2 text-right text-sm text-muted" data-testid="item-price-from">
          from ₹{minorToPrice(item.priceMinor)}
        </button>
      ) : (
        <label className="relative w-24 shrink-0">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">₹</span>
          <input
            inputMode="decimal"
            aria-label={`Price of ${item.name}`}
            value={value}
            onFocus={(e) => {
              setPrice(minorToPrice(item.priceMinor))
              setFocused(true)
              e.target.select()
            }}
            onChange={(e) => setPrice(e.target.value)}
            onBlur={() => {
              setFocused(false)
              const p = priceToMinor(price)
              if (p !== null && p !== item.priceMinor) onPrice(p)
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className={`w-full rounded-xl border bg-ink-900 py-2 pl-7 pr-2 text-right outline-none ${bad ? 'border-chili' : 'border-ink-600 focus:border-gold'}`}
            data-testid="item-price"
          />
        </label>
      )}
      <button
        onClick={() => onAvailable(!item.isAvailable)}
        className="flex shrink-0 flex-col items-center gap-0.5"
        role="switch"
        aria-checked={item.isAvailable}
        aria-label={`${item.name} available`}
        data-testid="item-available"
      >
        <Switch on={item.isAvailable} />
        <span className="text-[10px] text-muted">{item.isAvailable ? 'In stock' : 'Sold out'}</span>
      </button>
    </li>
  )
}

function CategoryForm({ category, count, onSave, onClose, onDelete }: {
  category: DraftCategory; count: number; onSave: (c: DraftCategory) => void; onClose: () => void; onDelete: (count: number) => void
}) {
  const [c, setC] = useState(category)
  // The Hindi name follows the English one until the owner changes it by hand
  const [hiAuto, setHiAuto] = useState(() => !category.i18n.hi?.name || category.i18n.hi.name === toHindiName(category.name))
  const setHiName = (name: string) => setC((x) => ({ ...x, i18n: { ...x.i18n, hi: { ...x.i18n.hi, name } } }))
  return (
    <Sheet title="Category" onClose={onClose}>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Name (English)</span>
        <TextInput
          autoFocus
          maxLength={60}
          value={c.name}
          onChange={(e) => {
            const name = e.target.value
            setC((x) => ({ ...x, name }))
            if (hiAuto) setHiName(toHindiName(name))
          }}
          data-testid="cat-name"
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Name (हिंदी) · optional</span>
        <TextInput
          lang="hi"
          maxLength={60}
          value={c.i18n.hi?.name ?? ''}
          onChange={(e) => {
            setHiName(e.target.value)
            setHiAuto(!e.target.value)
          }}
          data-testid="cat-name-hi"
        />
        {hiAuto && c.i18n.hi?.name && <span className="mt-1 block text-xs text-muted">✨ Written for you · change it if it’s wrong</span>}
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Short line under the name · optional</span>
        <TextInput maxLength={200} value={c.description} onChange={(e) => setC({ ...c, description: e.target.value })} />
      </label>
      <button type="button" onClick={() => setC({ ...c, isActive: !c.isActive })} className="flex w-full items-center justify-between py-1" role="switch" aria-checked={c.isActive}>
        <span>Show to guests</span>
        <Switch on={c.isActive} />
      </button>
      <div className="flex flex-wrap justify-between gap-3 pt-2">
        <Button kind="ghost" className="!text-chili" onClick={() => onDelete(count)}>
          Delete
        </Button>
        <Button disabled={!c.name.trim()} onClick={() => onSave({ ...c, name: c.name.trim() })} data-testid="cat-save">
          Save
        </Button>
      </div>
    </Sheet>
  )
}

/** A panel that slides over the page: full screen on phones, a dialog on bigger screens. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-6" onClick={onClose}>
      <div
        className={`flex max-h-[100dvh] w-full flex-col overflow-hidden bg-ink-800 sm:max-h-[90vh] sm:rounded-3xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="flex items-center justify-between border-b border-ink-700 px-5 py-4">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="h-9 w-9 rounded-full bg-ink-700 text-lg">
            ✕
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
  )
}
