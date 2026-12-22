/*
 * "See it on your table": shows the dish in augmented reality with the phone's own AR viewer.
 *  - Android: Google Scene Viewer (Google app / ARCore). Needs the model at a public https URL.
 *  - iPhone / iPad: Apple AR Quick Look. Needs USDZ, so the GLB is converted in the browser.
 * Demo models are made at real size, so the dish appears as big as on a real table.
 */

export type ArKind = 'android' | 'ios' | null

export function arSupport(): ArKind {
  if (typeof navigator === 'undefined') return null
  const ua = navigator.userAgent
  if (/android/i.test(ua) && !/wv\)/.test(ua)) return 'android'
  // AR Quick Look support is announced through <a rel="ar">
  const a = document.createElement('a')
  if (a.relList?.supports?.('ar')) return 'ios'
  return null
}

export function androidArUrl(modelUrl: string, title: string, fallbackUrl: string): string {
  const params = new URLSearchParams({ file: modelUrl, mode: 'ar_preferred', title, resizable: 'false' })
  return (
    `intent://arvr.google.com/scene-viewer/1.2?${params.toString()}` +
    `#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;` +
    `S.browser_fallback_url=${encodeURIComponent(fallbackUrl)};end;`
  )
}

const usdzCache = new Map<string, Promise<string>>()

async function makeUsdz(modelUrl: string): Promise<string> {
  const [{ loadModelFresh }, { USDZExporter }] = await Promise.all([import('../viewer/engine'), import('three/examples/jsm/exporters/USDZExporter.js')])
  const gltf = await loadModelFresh(modelUrl)
  const bytes = await new USDZExporter().parseAsync(gltf.scene)
  return URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'model/vnd.usdz+zip' }))
}

/** Opens the phone's AR viewer. Resolves when it has been asked to open. */
export async function openAr(kind: Exclude<ArKind, null>, modelUrl: string, title: string): Promise<void> {
  if (kind === 'android') {
    window.location.href = androidArUrl(modelUrl, title, window.location.href)
    return
  }
  let p = usdzCache.get(modelUrl)
  if (!p) {
    p = makeUsdz(modelUrl)
    usdzCache.set(modelUrl, p)
    p.catch(() => usdzCache.delete(modelUrl))
  }
  const href = await p
  const a = document.createElement('a')
  a.rel = 'ar'
  a.href = href
  a.download = 'dish.usdz'
  a.appendChild(document.createElement('img')) // Quick Look wants an image inside the link
  document.body.appendChild(a)
  a.click()
  a.remove()
}
