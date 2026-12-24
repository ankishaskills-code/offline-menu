/*
 * Where the SaaS keeps restaurants' menus (Supabase project "menu3d").
 * The URL and publishable key are public by design: every browser needs them, and the
 * database's row-level security decides what each signed-in owner may read or change.
 * Override with VITE_SUPABASE_URL / VITE_SUPABASE_KEY for another project.
 */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || 'https://ldzwggxrpjraiovwupgf.supabase.co'
export const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_KEY as string | undefined) || 'sb_publishable_9BRhT8thqr5VcXWJKFj1pw__sunF2z4'

/** The one storage bucket: photos, models and turning sheets under r/<restaurant id>/, menus under published/<slug>/. */
export const BUCKET = 'menu'

export const publicFileUrl = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`

export const publishedMenuPath = (slug: string) => `published/${slug}/menu.json`

/** The guest site (QR menu) next to the dashboard: <base>/ for guests, <base>/admin/ for owners. */
export function guestSiteUrl(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href
}

/** The link a table's QR code opens. */
export function tableLink(slug: string, table?: string | number): string {
  const u = new URL(guestSiteUrl())
  u.searchParams.set('r', slug)
  if (table !== undefined && String(table) !== '') u.searchParams.set('t', String(table))
  return u.href
}
