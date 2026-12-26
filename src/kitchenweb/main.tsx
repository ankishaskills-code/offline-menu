import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '../index.css'
import '../owner/owner.css'
import { KitchenBoard } from './KitchenBoard'

/** Kitchen screen for any phone or tablet: <site>/kitchen/?r=<restaurant>#k=<secret key>. No login. */
function KitchenPage() {
  const slug = (new URLSearchParams(location.search).get('r') ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '')
  const key = new URLSearchParams(location.hash.slice(1)).get('k') ?? ''
  document.title = `Kitchen · ${slug}`
  return (
    <div className="min-h-screen p-4">
      <h1 className="mb-4 text-lg font-bold">
        Orders <span className="text-muted">· {slug || '—'}</span>
      </h1>
      {slug && key ? <KitchenBoard slug={slug} kitchenKey={key} /> : <p className="text-chili">Open the kitchen link from the dashboard (Orders tab).</p>}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <KitchenPage />
  </StrictMode>,
)
