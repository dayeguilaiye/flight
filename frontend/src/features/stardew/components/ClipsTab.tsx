import { useEffect, useId, useState, type FormEvent } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import type { StardewActions } from '../hooks/useStardew'
import type { Clip, ClipDraft } from '../types'
import { IconCheck, IconCopy, IconPencil, IconTrash } from './icons'

/** Copies text, falling back to a hidden field where the Clipboard API is unavailable (plain HTTP on a LAN). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const field = document.createElement('textarea')
    field.value = text
    field.setAttribute('readonly', '')
    field.style.position = 'fixed'
    field.style.opacity = '0'
    document.body.append(field)
    field.select()
    let copied = false
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
    field.remove()
    return copied
  }
}

type ClipsTabProps = {
  clips: readonly Clip[]
  canEdit: boolean
  busy: boolean
  actions: StardewActions
}

/** Snippets worth copying often: a host address, a cheat code. */
export function ClipsTab({ clips, canEdit, busy, actions }: ClipsTabProps) {
  const { t } = useI18n()
  const [editing, setEditing] = useState<number | null>(null)
  const [copied, setCopied] = useState<{ id: number; ok: boolean } | null>(null)

  useEffect(() => {
    if (!copied) return undefined
    const timer = window.setTimeout(() => setCopied(null), 1800)
    return () => window.clearTimeout(timer)
  }, [copied])

  return (
    <section aria-label={t('stardew.tab.clips')} className="sdv-panel">
      <p className="sdv-hint">{t('stardew.clips.public')}</p>
      {clips.length === 0 ? <p className="sdv-empty">{canEdit ? t('stardew.clips.emptyEditable') : t('stardew.clips.empty')}</p> : null}
      <ul className="sdv-clips">
        {clips.map((clip) => (
          <li className="sdv-clip" key={clip.id}>
            {editing === clip.id ? (
              <ClipForm
                busy={busy}
                initial={clip}
                onCancel={() => setEditing(null)}
                onSubmit={async (draft) => {
                  const saved = await actions.updateClip(clip.id, draft)
                  if (saved) setEditing(null)
                  return saved
                }}
                submitLabel={t('stardew.save')}
              />
            ) : (
              <>
                <div className="sdv-clip__text">
                  <h3>{clip.label}</h3>
                  <pre>{clip.content}</pre>
                </div>
                <div className="sdv-clip__actions">
                  <button className="sdv-btn sdv-btn--primary" onClick={() => void copyText(clip.content).then((ok) => setCopied({ id: clip.id, ok }))} type="button">
                    {copied?.id === clip.id && copied.ok ? <IconCheck size={18} /> : <IconCopy size={18} />}
                    <span aria-live="polite">{copied?.id === clip.id ? t(copied.ok ? 'stardew.clips.copied' : 'stardew.clips.copyFailed') : t('stardew.clips.copy')}</span>
                  </button>
                  {canEdit ? (
                    <>
                      <button aria-label={t('stardew.editNamed', { name: clip.label })} className="sdv-icon-btn" onClick={() => setEditing(clip.id)} type="button">
                        <IconPencil size={18} />
                      </button>
                      <button aria-label={t('stardew.deleteNamed', { name: clip.label })} className="sdv-icon-btn sdv-icon-btn--danger" disabled={busy} onClick={() => void actions.deleteClip(clip.id)} type="button">
                        <IconTrash size={18} />
                      </button>
                    </>
                  ) : null}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {canEdit ? (
        <section className="sdv-card">
          <h3 className="sdv-subtitle">{t('stardew.clips.add')}</h3>
          <ClipForm busy={busy} onSubmit={(draft) => actions.addClip(draft)} submitLabel={t('stardew.add')} />
        </section>
      ) : null}
    </section>
  )
}

type ClipFormProps = {
  initial?: ClipDraft
  submitLabel: string
  busy: boolean
  onSubmit: (draft: ClipDraft) => Promise<boolean>
  onCancel?: () => void
}

function ClipForm({ initial, submitLabel, busy, onSubmit, onCancel }: ClipFormProps) {
  const { t } = useI18n()
  const id = useId()
  const [label, setLabel] = useState(initial?.label ?? '')
  const [content, setContent] = useState(initial?.content ?? '')
  const ready = label.trim() !== '' && content.trim() !== ''

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready) return
    if ((await onSubmit({ label, content })) && !initial) {
      setLabel('')
      setContent('')
    }
  }

  return (
    <form className="sdv-form" onSubmit={(event) => void submit(event)}>
      <div className="sdv-field">
        <label className="sdv-label" htmlFor={`${id}-label`}>
          {t('stardew.clips.label')}
        </label>
        <input className="sdv-input" id={`${id}-label`} maxLength={60} onChange={(event) => setLabel(event.target.value)} value={label} />
      </div>
      <div className="sdv-field">
        <label className="sdv-label" htmlFor={`${id}-content`}>
          {t('stardew.clips.content')}
        </label>
        <textarea autoCapitalize="off" autoCorrect="off" className="sdv-input sdv-input--mono" id={`${id}-content`} maxLength={2000} onChange={(event) => setContent(event.target.value)} rows={2} spellCheck={false} value={content} />
      </div>
      <div className="sdv-row">
        <button className="sdv-btn sdv-btn--primary" disabled={busy || !ready} type="submit">
          {submitLabel}
        </button>
        {onCancel ? (
          <button className="sdv-btn sdv-btn--quiet" onClick={onCancel} type="button">
            {t('stardew.cancel')}
          </button>
        ) : null}
      </div>
    </form>
  )
}
