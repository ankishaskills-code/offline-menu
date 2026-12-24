import { publicFileUrl, publishedMenuPath } from '../lib/cloud'

/*
 * Which restaurant and table the QR code points to.
 *   https://<site>/r/<slug>?t=<table>     (own domain, Phase 5)
 *   https://<site>/?r=<slug>&t=<table>    (any static host, e.g. the GitHub Pages demo)
 */
export interface GuestTarget {
  slug: string
  table: string
}

export function readTarget(loc: Location = window.location): GuestTarget {
  const q = new URLSearchParams(loc.search)
  const fromPath = loc.pathname.match(/\/r\/([a-z0-9-]{1,60})\/?$/i)?.[1]
  const slug = (q.get('r') ?? fromPath ?? 'demo').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60) || 'demo'
  const table = (q.get('t') ?? '').replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 12)
  return { slug, table }
}

/**
 * Where a restaurant's published menu.json lives. The demo is a file next to the site;
 * every other restaurant's is in cloud storage, written by the dashboard's "Publish".
 * VITE_MENU_URL (with "{slug}") overrides both, e.g. for a test server.
 */
export function menuFileUrl(slug: string): string {
  const tpl = import.meta.env.VITE_MENU_URL as string | undefined
  if (tpl) return new URL(tpl.replace('{slug}', encodeURIComponent(slug)), window.location.href).href
  if (slug === 'demo') return new URL(`${import.meta.env.BASE_URL}r/demo/menu.json`, window.location.href).href
  return publicFileUrl(publishedMenuPath(slug))
}
