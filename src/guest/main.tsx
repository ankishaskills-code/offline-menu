import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fonts are served with the site (no Google Fonts)
import '@fontsource-variable/inter'
import '@fontsource/noto-sans-devanagari/400.css'
import '@fontsource/noto-sans-devanagari/600.css'
import '../index.css'
import './guest.css'
import './guest-motion.css'
import { GuestApp } from './GuestApp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <GuestApp />
  </StrictMode>,
)
