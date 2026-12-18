import { useId, useState, type FormEvent } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { wiki } from '../data/wikiIndex'
import { weekdayOf } from '../domain/calendar'
import { birthdaysOn, festivalOn, type WikiTarget } from '../domain/wiki'
import type { StardewActions } from '../hooks/useStardew'
import type { CalendarEvent, GameDate, Season } from '../types'
import { SeasonPicker, Stepper } from './controls'
import { IconPencil, IconTrash } from './icons'
import { weekdayLongKeys } from './SeasonCalendar'
import { Sheet } from './Sheet'

type NoteFormProps = {
  initial?: { title: string; note: string }
  submitLabel: string
  busy: boolean
  onSubmit: (title: string, note: string) => Promise<boolean>
  onCancel?: () => void
}

function NoteForm({ initial, submitLabel, busy, onSubmit, onCancel }: NoteFormProps) {
  const { t } = useI18n()
  const id = useId()
  const [title, setTitle] = useState(initial?.title ?? '')
  const [note, setNote] = useState(initial?.note ?? '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim()) return
    if ((await onSubmit(title, note)) && !initial) {
      setTitle('')
      setNote('')
    }
  }

  return (
    <form className="sdv-form" onSubmit={(event) => void submit(event)}>
      <div className="sdv-field">
        <label className="sdv-label" htmlFor={`${id}-title`}>
          {t('stardew.calendar.noteTitle')}
        </label>
        <input className="sdv-input" id={`${id}-title`} maxLength={120} onChange={(event) => setTitle(event.target.value)} value={title} />
      </div>
      <div className="sdv-field">
        <label className="sdv-label" htmlFor={`${id}-note`}>
          {t('stardew.calendar.noteBody')}
        </label>
        <textarea className="sdv-input" id={`${id}-note`} maxLength={500} onChange={(event) => setNote(event.target.value)} rows={2} value={note} />
      </div>
      <div className="sdv-row">
        <button className="sdv-btn sdv-btn--primary" disabled={busy || !title.trim()} type="submit">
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

type DaySheetProps = {
  season: Season
  day: number
  today: GameDate
  events: readonly CalendarEvent[]
  canEdit: boolean
  busy: boolean
  actions: StardewActions
  onClose: () => void
  /** Opens the day's festival or a villager whose birthday it is. */
  onOpenEntry: (target: WikiTarget) => void
}

/** The day's festival and birthdays, then the player's own notes, with editing for the owner. */
export function DaySheet({ season, day, today, events, canEdit, busy, actions, onClose, onOpenEntry }: DaySheetProps) {
  const { t } = useI18n()
  const [editing, setEditing] = useState<number | null>(null)
  const notes = events.filter((event) => event.season === season && event.day === day)
  const isToday = today.season === season && today.day === day
  const title = `${t('stardew.calendar.day', { season: t(`stardew.seasonLong.${season}`), day })} · ${t(weekdayLongKeys[weekdayOf(day)])}`
  const festival = festivalOn(wiki.festivals, { season, day })
  const birthdays = birthdaysOn(wiki.villagers, { season, day })

  return (
    <Sheet onClose={onClose} title={title}>
      {isToday ? <p className="sdv-badge sdv-badge--accent">{t('stardew.calendar.today')}</p> : null}
      {!isToday && canEdit ? (
        <button className="sdv-btn sdv-btn--outline" disabled={busy} onClick={() => void actions.setDate({ year: today.year, season, day })} type="button">
          {t('stardew.calendar.setToday')}
        </button>
      ) : null}

      {festival || birthdays.length > 0 ? (
        <ul className="sdv-day-entries">
          {festival ? (
            <li>
              <button className="sdv-day-entry" data-kind="festival" onClick={() => onOpenEntry({ kind: 'festival', id: festival.id })} type="button">
                <strong>{[festival.name, festival.hours, festival.place].join(' · ')}</strong>
                <span>{festival.summary}</span>
              </button>
            </li>
          ) : null}
          {birthdays.map((villager) => (
            <li key={villager.id}>
              <button className="sdv-day-entry" data-kind="birthday" onClick={() => onOpenEntry({ kind: 'villager', id: villager.id })} type="button">
                <strong>{t('stardew.wiki.birthdayOf', { name: villager.name })}</strong>
                <span>{t('stardew.wiki.today.loves', { items: villager.loves.join(t('stardew.listSeparator')) })}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {notes.length === 0 ? <p className="sdv-empty">{canEdit ? t('stardew.calendar.emptyEditable') : t('stardew.calendar.empty')}</p> : null}
      <ul className="sdv-notes">
        {notes.map((event) => (
          <li className="sdv-note" key={event.id}>
            {editing === event.id ? (
              <NoteForm
                busy={busy}
                initial={event}
                onCancel={() => setEditing(null)}
                onSubmit={async (nextTitle, note) => {
                  const saved = await actions.updateEvent(event.id, { season, day, title: nextTitle, note })
                  if (saved) setEditing(null)
                  return saved
                }}
                submitLabel={t('stardew.save')}
              />
            ) : (
              <>
                <div className="sdv-note__text">
                  <p className="sdv-note__title">{event.title}</p>
                  {event.note ? <p className="sdv-note__body">{event.note}</p> : null}
                </div>
                {canEdit ? (
                  <div className="sdv-note__actions">
                    <button aria-label={t('stardew.editNamed', { name: event.title })} className="sdv-icon-btn" onClick={() => setEditing(event.id)} type="button">
                      <IconPencil size={18} />
                    </button>
                    <button aria-label={t('stardew.deleteNamed', { name: event.title })} className="sdv-icon-btn sdv-icon-btn--danger" disabled={busy} onClick={() => void actions.deleteEvent(event.id)} type="button">
                      <IconTrash size={18} />
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ul>

      {canEdit && editing === null ? (
        <section className="sdv-sheet__section">
          <h3 className="sdv-subtitle">{t('stardew.calendar.add')}</h3>
          <NoteForm busy={busy} onSubmit={(nextTitle, note) => actions.addEvent({ season, day, title: nextTitle, note })} submitLabel={t('stardew.add')} />
        </section>
      ) : null}
    </Sheet>
  )
}

type DateSheetProps = {
  today: GameDate
  busy: boolean
  onSave: (date: GameDate) => Promise<boolean>
  onClose: () => void
}

/** Sets the save's current year, season and day. */
export function DateSheet({ today, busy, onSave, onClose }: DateSheetProps) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<GameDate>(today)

  return (
    <Sheet onClose={onClose} title={t('stardew.date.title')}>
      <p className="sdv-hint">{t('stardew.date.body')}</p>
      <Stepper label={t('stardew.date.year')} max={999} min={1} onChange={(year) => setDraft({ ...draft, year })} value={draft.year} />
      <SeasonPicker label={t('stardew.date.season')} onChange={(season) => setDraft({ ...draft, season })} value={draft.season} />
      <Stepper label={t('stardew.date.day')} max={28} min={1} onChange={(day) => setDraft({ ...draft, day })} value={draft.day} />
      <button
        className="sdv-btn sdv-btn--primary"
        disabled={busy}
        onClick={() => {
          void onSave(draft).then((saved) => {
            if (saved) onClose()
          })
        }}
        type="button"
      >
        {t('stardew.save')}
      </button>
    </Sheet>
  )
}
