import { useI18n } from '../../../shared/i18n/I18nProvider'
import type { TranslationKey } from '../../../shared/i18n/resources'
import { LanguageSwitcher } from '../../../shared/ui/LanguageSwitcher'
import { workOnObject } from '../content/works'
import type { FocusableId } from '../domain/look'
import { IcpLink } from './IcpLink'

/** What can be done with each object up close, shown above the sticker hint. */
const objectHints: Record<FocusableId, TranslationKey> = {
  notebook: 'home.desk.hint.notebook',
  keyboard: 'home.desk.hint.keyboard',
  console: 'home.desk.hint.console',
  crate: 'home.desk.hint.crate',
}

/** Computer-key shortcuts, only worth showing where there is a keyboard. */
const keyHints: Partial<Record<FocusableId, TranslationKey>> = {
  keyboard: 'home.desk.hint.keyboardKeys',
  console: 'home.desk.hint.consoleKeys',
}

const chip =
  'inline-flex h-10 items-center gap-2 rounded-full bg-paper/90 px-3.5 text-sm font-medium text-ink shadow-[0_10px_24px_-14px_rgb(32_32_29/0.55)] ring-1 ring-ink/10 backdrop-blur transition hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'

type DeskOverlayProps = {
  look: FocusableId | null
  soundOn: boolean
  onBack: () => void
  onOpenStickers: () => void
  onToggleSound: () => void
}

/** The thin layer of controls over the desk. "← Desk" always sits in the same corner. */
export function DeskOverlay({ look, soundOn, onBack, onOpenStickers, onToggleSound }: DeskOverlayProps) {
  const { t } = useI18n()
  const focusedWork = look ? workOnObject(look) : null

  return (
    <>
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3 sm:p-5">
        <div className="pointer-events-auto">
          <h1 className={look ? 'sr-only' : 'rounded-full bg-paper/90 px-4 py-1.5 font-display text-[1.7rem] leading-none tracking-[-0.03em] shadow-[0_10px_24px_-14px_rgb(32_32_29/0.55)] ring-1 ring-ink/10 backdrop-blur'}>
            {t('home.title')}
          </h1>
          {look ? (
            <button aria-label={t('home.desk.backLabel')} className={chip} onClick={onBack} type="button">
              <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
                <path d="M19 12H6m5-5-5 5 5 5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
              </svg>
              {t('home.desk.back')}
            </button>
          ) : null}
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <button className={chip} onClick={onOpenStickers} type="button">
            <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
              <circle cx="12" cy="12" fill="currentColor" opacity="0.18" r="8.5" />
              <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
              <path d="m8 13.5 8.5-5-3 8-1.5-3.2L8 13.5Z" fill="currentColor" />
            </svg>
            <span className="sr-only sm:not-sr-only">{t('home.desk.stickers')}</span>
          </button>
          <button aria-label={t('home.desk.sound')} aria-pressed={soundOn} className={chip} onClick={onToggleSound} type="button">
            <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
              <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4v-5Z" fill="currentColor" opacity="0.9" />
              {soundOn ? (
                <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
              ) : (
                <path d="m15.5 9.5 5 5m0-5-5 5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
              )}
            </svg>
          </button>
          <div className="rounded-full bg-paper/90 shadow-[0_10px_24px_-14px_rgb(32_32_29/0.55)] backdrop-blur">
            <LanguageSwitcher />
          </div>
        </div>
      </header>
      <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-1.5 px-4 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
        <p aria-live="polite" className="max-w-[min(32rem,100%)] rounded-[1.1rem] bg-paper/85 px-3.5 py-1.5 text-center text-xs leading-5 text-ink/75 backdrop-blur">
          {look ? (
            <span className="block font-medium text-ink/90">
              {t(objectHints[look])}
              {keyHints[look] ? <span className="desk-fine-pointer-only">{` · ${t(keyHints[look])}`}</span> : null}
            </span>
          ) : null}
          {focusedWork ? t('home.desk.hintFocus', { name: t(focusedWork.titleKey) }) : t('home.desk.hintOverview')}
        </p>
        <IcpLink className="pointer-events-auto rounded-full bg-paper/70 px-2 py-0.5 text-[11px] text-ink/60 backdrop-blur" />
      </footer>
    </>
  )
}
