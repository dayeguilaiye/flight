import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { LanguageSwitcher } from '../../../shared/ui/LanguageSwitcher'
import { works } from '../content/works'
import { stickerUrlFor } from '../desk/sticker/stickerArt'
import { IcpLink } from './IcpLink'

/** The sheet of stickers: one per work, each one a link to it. */
function StickerSheet() {
  const { t } = useI18n()

  return (
    <nav aria-label={t('home.stickers.label')}>
      <ul className="grid gap-3 rounded-[22px] bg-[#fbf8f1] p-4 shadow-[0_1px_0_rgb(32_32_29/0.05),0_24px_48px_-28px_rgb(32_32_29/0.45)] ring-1 ring-ink/10 sm:grid-cols-3 sm:gap-6 sm:p-7">
        {works.map((work) => {
          const title = t(work.titleKey)
          return (
            <li key={work.id}>
              <Link
                aria-label={t('home.desk.enter', { name: title })}
                className="group flex items-center gap-4 rounded-2xl p-2 transition-colors hover:bg-ink/[0.03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:flex-col sm:items-center sm:gap-0 sm:p-4 sm:text-center"
                to={work.path}
              >
                <span className="relative grid h-20 w-20 shrink-0 place-items-center sm:h-28 sm:w-28">
                  {/* The die-cut outline left on the backing paper. */}
                  <span aria-hidden="true" className="absolute inset-1 rounded-full border border-dashed border-ink/15" />
                  <img
                    alt=""
                    className="relative h-full w-full drop-shadow-[0_6px_6px_rgb(32_32_29/0.18)] transition-transform duration-300 ease-out group-hover:-translate-y-1 group-hover:-rotate-6 group-focus-visible:-translate-y-1 group-focus-visible:-rotate-6 motion-reduce:transition-none"
                    draggable={false}
                    src={stickerUrlFor(work)}
                  />
                </span>
                <span className="min-w-0 sm:mt-4">
                  <span className="flex flex-wrap items-center gap-2 sm:justify-center">
                    <span className="font-display text-xl tracking-[-0.01em] sm:text-2xl">{title}</span>
                    {work.ownerOnly ? (
                      <span className="rounded-full bg-moss/15 px-2 py-0.5 text-[11px] font-semibold text-moss-accessible">{t('home.stickers.ownerOnly')}</span>
                    ) : null}
                  </span>
                  <span className="mt-1.5 block text-sm leading-6 text-ink/65">{t(work.descriptionKey)}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** The whole home page when the device cannot draw the 3D desk. */
export function StickerBookPage() {
  const { locale, t } = useI18n()

  return (
    <main className="min-h-[100dvh] bg-paper text-ink" lang={locale}>
      <div className="mx-auto flex min-h-[100dvh] max-w-5xl flex-col px-5 py-6 sm:px-10 sm:py-10">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-5xl leading-none tracking-[-0.03em] sm:text-7xl">{t('home.title')}</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/65 sm:mt-5 sm:text-base sm:leading-7">{t('home.intro')}</p>
          </div>
          <LanguageSwitcher />
        </header>
        <section aria-labelledby="sticker-book-title" className="mt-8 sm:mt-12">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-2xl" id="sticker-book-title">
              {t('home.stickers.title')}
            </h2>
            <p className="text-sm text-moss-accessible">{t('home.stickers.fallback')}</p>
          </div>
          <StickerSheet />
        </section>
        <footer className="mt-auto pt-10 text-center text-xs text-ink/60">
          <IcpLink />
        </footer>
      </div>
    </main>
  )
}

type StickerBookDialogProps = {
  open: boolean
  onClose: () => void
}

/** The sticker book opened over the desk. */
export function StickerBookDialog({ open, onClose }: StickerBookDialogProps) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  return (
    <dialog
      aria-labelledby="sticker-dialog-title"
      className="m-auto w-[min(56rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-[28px] bg-paper p-0 text-ink shadow-[0_40px_80px_-32px_rgb(32_32_29/0.6)] backdrop:bg-ink/35 backdrop:backdrop-blur-[3px]"
      onClick={(event) => {
        // A click on the dialog element itself is a click on the backdrop.
        if (event.target === event.currentTarget) onClose()
      }}
      onClose={onClose}
      ref={dialog}
    >
      <div className="p-4 sm:p-8">
        <header className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl tracking-[-0.02em] sm:text-4xl" id="sticker-dialog-title">
              {t('home.stickers.title')}
            </h2>
            <p className="mt-1.5 text-sm text-ink/65">{t('home.stickers.intro')}</p>
          </div>
          <button
            className="inline-flex h-10 shrink-0 items-center rounded-full border border-ink/15 px-4 text-sm font-medium transition hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            onClick={onClose}
            type="button"
          >
            {t('home.stickers.close')}
          </button>
        </header>
        <StickerSheet />
      </div>
    </dialog>
  )
}
