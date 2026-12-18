import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { IconBack, IconClose } from './icons'

type SheetProps = {
  title: string
  onClose: () => void
  children: ReactNode
  /** Shows a back button before the title. */
  onBack?: () => void
  backLabel?: string
}

/** A modal panel that rises from the bottom on phones and centres on wider screens. */
export function Sheet({ title, onClose, children, onBack, backLabel }: SheetProps) {
  const { t } = useI18n()
  const titleId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const opener = document.activeElement
    // A sheet opened to type one thing (the password) starts in that field; others start on the panel
    // so a phone keyboard does not cover what the sheet is showing.
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.current
    first?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  return (
    <div className="sdv-sheet">
      <div aria-hidden="true" className="sdv-sheet__backdrop" onClick={onClose} />
      <div aria-labelledby={titleId} aria-modal="true" className="sdv-sheet__panel" ref={panel} role="dialog" tabIndex={-1}>
        <header className="sdv-sheet__head">
          {onBack ? (
            <button aria-label={backLabel} className="sdv-icon-btn sdv-sheet__back" onClick={onBack} type="button">
              <IconBack />
            </button>
          ) : null}
          <h2 id={titleId}>{title}</h2>
          <button aria-label={t('stardew.close')} className="sdv-icon-btn" onClick={onClose} type="button">
            <IconClose />
          </button>
        </header>
        <div className="sdv-sheet__body">{children}</div>
      </div>
    </div>
  )
}
