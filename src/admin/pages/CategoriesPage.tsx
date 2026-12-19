import { useState } from 'react'
import { deleteCategory, moveCategory, saveCategory, setCategoryActive, type CategoryInput } from '../../data/repos/adminRepo'
import type { Category, Menu } from '../../data/types'
import { useAdmin, type DirtyRef } from '../adminStore'
import { Bilingual, Button, Confirm, Page, Section, Switch, Toggle } from '../ui'

const blank = (): CategoryInput => ({ name: '', description: '', isActive: true, i18n: {} })
const toInput = (c: Category): CategoryInput => ({ id: c.id, name: c.name, description: c.description, isActive: c.isActive, i18n: c.i18n })

export default function CategoriesPage({ menu, dirtyRef }: { menu: Menu; dirtyRef: DirtyRef }) {
  const { run } = useAdmin()
  const [editing, setEditing] = useState<CategoryInput | null>(null)
  const [deleting, setDeleting] = useState<Category | null>(null)
  const counts = new Map<string, number>()
  for (const i of menu.items) counts.set(i.categoryId, (counts.get(i.categoryId) ?? 0) + 1)

  const edit = (c: CategoryInput | null) => {
    dirtyRef.current = false
    setEditing(c)
  }
  const patch = (p: Partial<CategoryInput>) => {
    dirtyRef.current = true
    setEditing((e) => (e ? { ...e, ...p } : e))
  }
  const hi = (field: 'name' | 'description', v: string) =>
    editing && patch({ i18n: { ...editing.i18n, hi: { ...(editing.i18n.hi ?? {}), [field]: v } } })

  async function save() {
    if (!editing) return
    const ok = await run((db) => saveCategory(db, editing), editing.id ? 'Category saved' : 'Category added')
    if (ok) edit(null)
  }

  return (
    <Page
      title="Categories"
      actions={
        !editing && (
          <Button onClick={() => edit(blank())} data-testid="cat-add">
            + Add category
          </Button>
        )
      }
    >
      {editing ? (
        <div className="max-w-3xl">
          <Section title={editing.id ? 'Edit category' : 'New category'}>
            <Bilingual label="Name" max={60} required en={editing.name} hi={editing.i18n.hi?.name ?? ''} onEn={(v) => patch({ name: v })} onHi={(v) => hi('name', v)} testId="cat-name" />
            <Bilingual label="Short description" max={200} en={editing.description} hi={editing.i18n.hi?.description ?? ''} onEn={(v) => patch({ description: v })} onHi={(v) => hi('description', v)} />
            <Toggle label="Show on the menu" hint="Hidden categories and their dishes are not shown to customers." checked={editing.isActive} onChange={(v) => patch({ isActive: v })} />
          </Section>
          <div className="flex gap-3">
            <Button onClick={() => void save()} data-testid="cat-save">
              Save
            </Button>
            <Button kind="secondary" onClick={() => edit(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <ul className="max-w-4xl space-y-2" data-testid="cat-list">
          {menu.categories.map((c, idx) => (
            <li key={c.id} className="flex items-center gap-3 rounded-2xl bg-ink-800 px-5 py-3">
              <div className="flex flex-col">
                <button type="button" aria-label="Move up" disabled={idx === 0} onClick={() => void run((db) => moveCategory(db, c.id, -1))} className="px-2 text-lg disabled:opacity-20">
                  ▲
                </button>
                <button type="button" aria-label="Move down" disabled={idx === menu.categories.length - 1} onClick={() => void run((db) => moveCategory(db, c.id, 1))} className="px-2 text-lg disabled:opacity-20">
                  ▼
                </button>
              </div>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-lg font-medium ${c.isActive ? '' : 'text-muted line-through'}`}>{c.name}</p>
                <p className="text-sm text-muted">
                  {counts.get(c.id) ?? 0} dishes{c.i18n.hi?.name ? ` · ${c.i18n.hi.name}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => void run((db) => setCategoryActive(db, c.id, !c.isActive), c.isActive ? 'Hidden from menu' : 'Shown on menu')} className="flex items-center gap-2 text-sm text-muted" aria-label="Show on menu">
                {c.isActive ? 'Shown' : 'Hidden'} <Switch on={c.isActive} />
              </button>
              <Button kind="secondary" onClick={() => edit(toInput(c))}>
                Edit
              </Button>
              <Button kind="ghost" onClick={() => setDeleting(c)} aria-label={`Delete ${c.name}`}>
                🗑
              </Button>
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <Confirm
          title={`Delete "${deleting.name}"?`}
          message={(counts.get(deleting.id) ?? 0) > 0 ? `It still has ${counts.get(deleting.id)} dishes. Move or delete them first.` : 'This cannot be undone.'}
          confirmLabel={(counts.get(deleting.id) ?? 0) > 0 ? 'OK' : 'Delete'}
          danger={(counts.get(deleting.id) ?? 0) === 0}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const c = deleting
            setDeleting(null)
            if ((counts.get(c.id) ?? 0) === 0) void run((db) => deleteCategory(db, c.id), 'Category deleted')
          }}
        />
      )}
    </Page>
  )
}
