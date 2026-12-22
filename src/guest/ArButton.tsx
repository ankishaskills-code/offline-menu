import { useState } from 'react'
import { assetUrl } from '../data/storage'
import type { MenuItem } from '../data/types'
import { tr } from '../i18n'
import { useApp } from '../store/appStore'
import { arSupport, openAr } from './ar'
import { g } from './strings'

const kind = arSupport()

/** "See it on your table" — shown only on phones that have an AR viewer. */
export function ArButton({ item, variant = 'solid' }: { item: MenuItem; variant?: 'solid' | 'glass' }) {
  const { menu, lang } = useApp()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const url = menu && item.modelAssetId ? assetUrl(menu.assets[item.modelAssetId]) : null
  if (!kind || !url) return null

  const go = async () => {
    setBusy(true)
    setFailed(false)
    try {
      await openAr(kind, url, tr(item, 'name', lang))
    } catch (err) {
      console.warn('AR', err)
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const look = variant === 'glass' ? 'bg-white/15 text-white backdrop-blur' : 'bg-cream text-ink-950'
  return (
    <button onClick={go} disabled={busy} className={`flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold ${look} disabled:opacity-60`} data-testid="ar-button">
      <ArIcon />
      {busy ? g(lang, 'arPreparing') : failed ? g(lang, 'arFailed') : g(lang, 'seeOnTable')}
    </button>
  )
}

function ArIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
      <path d="M12 2 3 7v10l9 5 9-5V7z" />
      <path d="m3 7 9 5 9-5M12 12v10" />
    </svg>
  )
}
