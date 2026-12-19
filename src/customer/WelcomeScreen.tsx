import { LANG_LABEL_LONG, t, tr } from '../i18n'
import { assetUrl } from '../data/storage'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { hexToRgba } from '../lib/util'
import { useLongPress } from './useLongPress'

export function WelcomeScreen() {
  const { menu, settings, lang, setLang, openPin } = useApp()
  const enterMenu = useCustomer((s) => s.enterMenu)
  const adminPress = useLongPress(openPin)
  if (!menu || !settings) return null
  const r = menu.restaurant
  const logo = assetUrl(menu.assets[r.logoAssetId ?? ''])
  const cover = assetUrl(menu.assets[r.coverAssetId ?? ''])
  const languages = settings['ui.languages']

  return (
    <button
      type="button"
      onClick={() => !adminPress.fired() && enterMenu()}
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden text-center"
      data-testid="welcome"
    >
      {cover ? (
        <img src={cover} alt="" className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at 50% 35%, ${hexToRgba(r.primaryColor, 0.28)} 0%, #0f0d0b 70%)` }} />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/40 to-black/80" />

      <div className="relative flex flex-col items-center gap-5 px-10">
        {logo && <img src={logo} alt="" className="h-32 w-32 rounded-full shadow-2xl" {...adminPress.props} draggable={false} data-testid="welcome-logo" />}
        <p className="text-sm font-semibold caps text-[var(--brand)]">{tr(r, 'welcomeTitle', lang)}</p>
        <h1 className="text-6xl font-semibold tracking-tight text-cream">{tr(r, 'name', lang)}</h1>
        {r.tagline && <p className="text-xl text-muted">{tr(r, 'tagline', lang)}</p>}
        <div className="my-3 h-px w-24 bg-[var(--brand)] opacity-60" />
        <p className="max-w-xl text-lg text-cream/90">{tr(r, 'welcomeMessage', lang) || t(lang, 'tapToStart')}</p>

        {languages.length > 1 && (
          <div className="mt-6 flex gap-4">
            {languages.map((l) => (
              <span
                key={l}
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation()
                  setLang(l)
                  enterMenu()
                }}
                className={`rounded-full border px-8 py-3.5 text-lg font-semibold ${
                  lang === l ? 'border-[var(--brand)] bg-[var(--brand)] text-ink-950' : 'border-cream/40 text-cream'
                }`}
                data-testid={`welcome-lang-${l}`}
              >
                {LANG_LABEL_LONG[l]}
              </span>
            ))}
          </div>
        )}
      </div>
    </button>
  )
}
