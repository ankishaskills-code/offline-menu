import { createClient } from '@supabase/supabase-js'
import type { ModelConfig } from '../data/types'
import { BUCKET, SUPABASE_KEY, SUPABASE_URL, publicFileUrl, publishedMenuPath } from '../lib/cloud'
import { MAX_PHOTO_BYTES, MediaError, WARN_TRIANGLES, checkModelBytes, decode, resize, sniffPhoto } from '../lib/mediaCheck'
import { draftSig, readDraft, spinKey, staleSpins, toPublishedFile, type Draft } from './draft'

/** Talks to the cloud: sign-in, restaurants, the saved menu, files and publishing. */
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export interface RestaurantRow {
  id: string
  slug: string
  name: string
  plan: 'trial' | 'basic' | 'pro'
  is_active: boolean
  trial_ends_at: string
  published_at: string | null
  created_at: string
}

const fail = (what: string, err: { message: string } | null) => {
  if (err) throw new Error(`${what}: ${err.message}`)
}

export async function myRestaurants(): Promise<RestaurantRow[]> {
  const { data, error } = await sb.from('restaurants').select('*').order('created_at')
  fail('Could not load your restaurants', error)
  return (data ?? []) as RestaurantRow[]
}

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/

/** Suggests a link name from the restaurant name: "Sharma's Dhaba" → "sharmas-dhaba". */
export function slugFrom(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/[\s-]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '')
}

export async function slugAvailable(slug: string): Promise<boolean> {
  const { data, error } = await sb.rpc('slug_available', { p_slug: slug })
  fail('Could not check the link name', error)
  return data === true
}

export async function createRestaurant(name: string, slug: string, draft: Draft): Promise<RestaurantRow> {
  const { data, error } = await sb.from('restaurants').insert({ name, slug }).select('*').single()
  if (error?.code === '23505') throw new Error('This link name is taken. Try another.')
  if (error?.code === '23514') throw new Error('This link name is not allowed. Use small letters, numbers and "-".')
  fail('Could not create the restaurant', error)
  const row = data as RestaurantRow
  await saveDraft(row.id, draft)
  return row
}

export async function loadDraft(r: RestaurantRow): Promise<Draft> {
  const { data, error } = await sb.from('menus').select('data').eq('restaurant_id', r.id).maybeSingle()
  fail('Could not load the menu', error)
  return readDraft(data?.data, r.name)
}

export async function saveDraft(restaurantId: string, draft: Draft): Promise<void> {
  const { error } = await sb.from('menus').upsert({ restaurant_id: restaurantId, data: draft, updated_at: new Date().toISOString() })
  fail('Could not save', error)
}

export async function renameRestaurant(id: string, name: string): Promise<void> {
  const { error } = await sb.from('restaurants').update({ name }).eq('id', id)
  fail('Could not save the name', error)
}

/* ---------------- Files ---------------- */

const randomName = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('')

async function upload(path: string, body: Blob, contentType: string, cacheSeconds: number): Promise<string> {
  const { error } = await sb.storage.from(BUCKET).upload(path, body, { contentType, upsert: true, cacheControl: String(cacheSeconds) })
  fail('Upload failed', error)
  return publicFileUrl(path)
}

/** A photo, made smaller (max 1200 px, WebP) before it is uploaded. Returns its public URL. */
export async function uploadPhoto(restaurantId: string, file: File, kind: 'photo' | 'logo' = 'photo'): Promise<string> {
  if (file.size > MAX_PHOTO_BYTES) throw new MediaError(`Photo is too large (${(file.size / 1048576).toFixed(0)} MB). The limit is 25 MB.`)
  const buf = await file.arrayBuffer()
  const format = sniffPhoto(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)))
  if (!format) throw new MediaError(`"${file.name}" is not a JPEG, PNG or WebP photo.`)
  const bitmap = await decode(new Blob([buf], { type: `image/${format}` }))
  try {
    const { blob } = await resize(bitmap, kind === 'logo' ? 512 : 1200, format !== 'jpeg')
    const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg'
    return await upload(`r/${restaurantId}/${kind === 'logo' ? 'logo' : 'img'}/${randomName()}.${ext}`, blob, blob.type, 31536000)
  } finally {
    if ('close' in bitmap) bitmap.close()
  }
}

export interface UploadedModel {
  url: string
  warnings: string[]
}

/** A 3D model (.glb). It is opened first, to catch broken files. */
export async function uploadModel(restaurantId: string, file: File): Promise<UploadedModel> {
  const buf = await file.arrayBuffer()
  const { format, warnings } = checkModelBytes(buf, file.name)
  if (format !== 'glb') throw new MediaError('Please upload the model as a single .glb file.')
  if (buf.byteLength > 15 * 1048576) throw new MediaError('The model is over 15 MB. Compress it first (guests open it on mobile data).')
  const { inspectModel } = await import('../viewer/engine')
  let triangles = 0
  try {
    triangles = await inspectModel(buf)
  } catch (err) {
    throw new MediaError(`The 3D model could not be opened: ${err instanceof Error ? err.message : String(err)}`)
  }
  if (triangles === 0) throw new MediaError('The 3D model has no visible surfaces.')
  if (triangles > WARN_TRIANGLES) warnings.push(`${triangles.toLocaleString()} triangles: heavy for budget phones. Under 50,000 is best.`)
  const url = await upload(`r/${restaurantId}/models/${randomName()}.glb`, new Blob([buf], { type: 'model/gltf-binary' }), 'model/gltf-binary', 31536000)
  return { url, warnings }
}

/* ---------------- Publish ---------------- */

export type PublishStep = { stage: 'spins'; done: number; total: number; name: string } | { stage: 'upload' }

/**
 * Makes the turning pictures of new or changed 3D dishes (in this browser), then uploads the
 * menu file that guests' phones load. Returns the draft with the new pictures recorded.
 */
export async function publish(r: RestaurantRow, draft: Draft, onStep: (s: PublishStep) => void): Promise<Draft> {
  const next: Draft = structuredClone(draft)
  const todo = staleSpins(next)
  if (todo.length) {
    const [{ Studio }, { loadModelFresh }, { disposeObject }] = await Promise.all([import('../viewer/spinStudio'), import('../viewer/engine'), import('../viewer/modelCache')])
    const studio = new Studio(() => new Promise((res) => setTimeout(res, 0)))
    for (const [k, item] of todo.entries()) {
      onStep({ stage: 'spins', done: k, total: todo.length, name: item.name })
      try {
        const gltf = await loadModelFresh(item.model!)
        const blob = await studio.shoot(gltf, item.modelConfig as ModelConfig)
        disposeObject(gltf.scene)
        const url = await upload(`r/${r.id}/spins/${item.id}-${randomName()}.webp`, blob, blob.type || 'image/webp', 31536000)
        next.spins[item.id] = { url, key: spinKey(item)! }
      } catch (err) {
        // The dish still shows (photo + 3D viewer); only its turning card is missing
        console.warn('spin', item.name, err)
      }
    }
    onStep({ stage: 'spins', done: todo.length, total: todo.length, name: '' })
  }
  // Forget pictures of deleted dishes
  const ids = new Set(next.menu.items.map((i) => i.id))
  for (const id of Object.keys(next.spins)) if (!ids.has(id)) delete next.spins[id]

  onStep({ stage: 'upload' })
  const now = new Date().toISOString()
  const file = toPublishedFile(next, now)
  await upload(publishedMenuPath(r.slug), new Blob([JSON.stringify(file)], { type: 'application/json' }), 'application/json', 30)
  next.publishedSig = draftSig(next)
  await saveDraft(r.id, next)
  const { error } = await sb.from('restaurants').update({ published_at: now }).eq('id', r.id)
  fail('Published, but could not record the time', error)
  return next
}
