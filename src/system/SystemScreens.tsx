import { t } from '../i18n'
import { useApp } from '../store/appStore'

export function BootScreen() {
  const lang = useApp((s) => s.lang)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6" data-testid="boot">
      <div className="h-12 w-12 animate-spin rounded-full border-4 border-ink-700 border-t-gold" />
      <p className="text-lg text-muted">{t(lang, 'loading')}</p>
    </div>
  )
}

export function ErrorScreen() {
  const { lang, error, boot } = useApp()
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 p-10 text-center" data-testid="boot-error">
      <h1 className="text-2xl font-semibold">{t(lang, 'startupError')}</h1>
      <pre className="max-w-2xl whitespace-pre-wrap rounded-xl bg-ink-800 p-4 text-left text-sm text-muted">{error}</pre>
      <button className="rounded-full bg-gold px-8 py-3 font-semibold text-ink-950" onClick={() => void boot()}>
        {t(lang, 'retry')}
      </button>
    </div>
  )
}
