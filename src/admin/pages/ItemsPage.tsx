import { useMemo, useState } from 'react'
import { deleteItem, moveItem, removeUnusedAssets, setItemFlags } from '../../data/repos/adminRepo'
import { assetUrl } from '../../data/storage'
import type { Menu, MenuItem } from '../../data/types'
import { formatPrice } from '../../lib/util'
import { DietMark } from '../../customer/DietMark'
import { useAdmin, type DirtyRef } from '../adminStore'
import { Button, Confirm, Page, TextInput } from '../ui'
import ItemEditor from './ItemEditor'

export default function ItemsPage({ menu, dirtyRef }: { menu: Menu; dirtyRef: DirtyRef }) {
  const { run } = useAdmin()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<MenuItem | 'new' | null>(null)
  const [deleting, setDeleting] = useState<MenuItem | null>(null)
  const sym = menu.restaurant.currencySymbol

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    return menu.categories
      .map((c) => ({
        cat: c,
        items: menu.items.filter((i) => i.categoryId === c.id && (!q || i.name.toLowerCase().includes(q) || (i.i18n.hi?.name ?? '').includes(q))),
      }))
      .filter((g) => g.items.length || !q)
  }, [menu, query])

  if (editing) {
    return (
      <ItemEditor
        menu={menu}
        item={editing === 'new' ? null : editing}
        dirtyRef={dirtyRef}
        onClose={() => {
          dirtyRef.current = false
          setEditing(null)
        }}
      />
    )
  }

  const total = menu.items.length
  const soldOut = menu.items.filter((i) => !i.isAvailable).length

  return (
    <Page
      title="Dishes"
      actions={
        <Button onClick={() => setEditing('new')} disabled={!menu.categories.length} data-testid="item-add">
          + Add dish
        </Button>
      }
    >
      <div className="mb-5 flex items-center gap-4">
        <TextInput placeholder="Search dishes…" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-md" data-testid="admin-search" />
        <p className="text-sm text-muted">
          {total} dishes · {soldOut} sold out
        </p>
      </div>
      {!menu.categories.length && <p className="text-muted">Add a category first (Categories tab).</p>}
      {groups.map(({ cat, items }) => (
        <section key={cat.id} className="mb-7">
          <h2 className={`mb-2 text-sm font-semibold uppercase tracking-wider ${cat.isActive ? 'text-gold' : 'text-muted line-through'}`}>{cat.name}</h2>
          {!items.length && <p className="text-sm text-muted">No dishes yet.</p>}
          <ul className="space-y-2">
            {items.map((it, idx) => {
              const img = assetUrl(menu.assets[it.thumbnailAssetId ?? ''])
              return (
                <li key={it.id} className={`flex items-center gap-4 rounded-2xl bg-ink-800 p-3 pr-4 ${it.isActive ? '' : 'opacity-60'}`} data-testid={`admin-item-${it.id}`}>
                  <div className="flex flex-col">
                    <button type="button" aria-label="Move up" disabled={idx === 0 || !!query} onClick={() => void run((db) => moveItem(db, it.id, -1))} className="px-2 disabled:opacity-20">
                      ▲
                    </button>
                    <button type="button" aria-label="Move down" disabled={idx === items.length - 1 || !!query} onClick={() => void run((db) => moveItem(db, it.id, 1))} className="px-2 disabled:opacity-20">
                      ▼
                    </button>
                  </div>
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-ink-700">{img && <img src={img} alt="" className="h-full w-full object-cover" loading="lazy" />}</div>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(it)} data-testid="admin-item-open">
                    <p className="flex items-center gap-2 truncate text-lg font-medium">
                      <DietMark diet={it.diet} />
                      {it.name}
                      {it.modelAssetId && <span className="rounded bg-ink-700 px-1.5 text-xs text-gold">3D</span>}
                      {it.isBestseller && <span className="text-xs text-gold">★</span>}
                    </p>
                    <p className="text-sm text-muted">{formatPrice(it.priceMinor, sym, menu.restaurant.currencyCode)}</p>
                  </button>
                  <QuickToggle
                    on={it.isAvailable}
                    labelOn="In stock"
                    labelOff="Sold out"
                    testId="toggle-available"
                    onClick={() => void run((db) => setItemFlags(db, it.id, { isAvailable: !it.isAvailable }), it.isAvailable ? `${it.name}: sold out` : `${it.name}: back in stock`)}
                  />
                  <QuickToggle
                    on={it.isActive}
                    labelOn="Shown"
                    labelOff="Hidden"
                    testId="toggle-active"
                    onClick={() => void run((db) => setItemFlags(db, it.id, { isActive: !it.isActive }), it.isActive ? `${it.name}: hidden` : `${it.name}: shown`)}
                  />
                  <Button kind="ghost" onClick={() => setDeleting(it)} aria-label={`Delete ${it.name}`}>
                    🗑
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {deleting && (
        <Confirm
          title={`Delete "${deleting.name}"?`}
          message="The dish, its photos and its 3D model will be removed from this tablet. To hide it for a while, use Hidden instead."
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const it = deleting
            setDeleting(null)
            void run(async (db) => {
              await deleteItem(db, it.id)
              await removeUnusedAssets(db)
            }, 'Dish deleted')
          }}
        />
      )}
    </Page>
  )
}

function QuickToggle({ on, labelOn, labelOff, onClick, testId }: { on: boolean; labelOn: string; labelOff: string; onClick: () => void; testId: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-28 shrink-0 rounded-xl px-3 py-3 text-sm font-semibold ${on ? 'bg-veg/20 text-veg' : 'bg-chili/20 text-chili'}`}
      aria-pressed={on}
      data-testid={testId}
    >
      {on ? labelOn : labelOff}
    </button>
  )
}
