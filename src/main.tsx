import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are bundled in the app (no Google Fonts / CDN)
import '@fontsource-variable/inter'
import '@fontsource/noto-sans-devanagari/400.css'
import '@fontsource/noto-sans-devanagari/600.css'
import './index.css'
import App from './App'

// Block the browser's context menu (long-press) on the kiosk
window.addEventListener('contextmenu', (e) => e.preventDefault())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
