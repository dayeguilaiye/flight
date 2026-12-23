import { useId, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import type { Stop } from '../types'
import { IconChevron, IconClock, IconWarning } from './icons'
import { Notes } from './Notes'
import { PhoneLink } from './PhoneLink'
import { PlaceRow } from './PlaceRow'

type StopCardProps = { stop: Stop; adcode: string; current: boolean }

export function StopCard(props: StopCardProps) {
  return props.stop.tier === 'fixed' ? <Ticket {...props} /> : <PlannedCard {...props} />
}

function Ticket({ stop, adcode, current }: StopCardProps) {
  const { t } = useI18n()
  const hasDetails = Boolean(stop.summary || stop.warning || stop.notes || stop.phone || stop.place)

  return (
    <div className="trips-ticket">
      <div className="trips-ticket-top">
        <p className={stop.until ? 'trips-ticket-time trips-ticket-time--range' : 'trips-ticket-time'}>
          {stop.until ? `${stop.time}–${stop.until}` : stop.time}
        </p>
        <p className="trips-ticket-pills">
          {current && <span className="trips-pill trips-pill--on-ticket-now">{t('trips.now')}</span>}
          <span className="trips-pill trips-pill--on-ticket">{t('trips.tier.fixed')}</span>
        </p>
      </div>
      <p className="trips-ticket-title">{stop.title}</p>
      {stop.lead && <p className="trips-ticket-lead"><IconClock size={16} />{stop.lead}</p>}
      {hasDetails && (
        <>
          <div aria-hidden="true" className="trips-perforation" />
          {stop.summary && <p className="trips-ticket-summary">{stop.summary}</p>}
          {stop.warning && <p className="trips-ticket-warning"><IconWarning size={16} />{stop.warning}</p>}
          {stop.notes && <Notes notes={stop.notes} />}
          {stop.phone && <PhoneLink phone={stop.phone} />}
          {stop.place && <PlaceRow adcode={adcode} inverted place={stop.place} />}
        </>
      )}
    </div>
  )
}

function PlannedCard({ stop, adcode, current }: StopCardProps) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const notesId = useId()

  const head = (
    <>
      <span className="trips-planned-time">{stop.time}</span>
      <span className="trips-planned-body">
        <span className="trips-planned-title">{stop.title}</span>
        {stop.lead && <span className="trips-planned-lead"><IconClock size={15} />{stop.lead}</span>}
        {stop.summary && <span className="trips-planned-summary">{stop.summary}</span>}
        {stop.warning && <span className="trips-planned-lead"><IconWarning size={15} />{stop.warning}</span>}
        {stop.alternatives && (
          <span className="trips-alternatives">
            {t('trips.alternatives')}
            {stop.alternatives.map((time) => <span className="trips-alternative" key={time}>{time}</span>)}
          </span>
        )}
      </span>
      {current && <span className="trips-pill trips-pill--now">{t('trips.now')}</span>}
    </>
  )

  return (
    <div className="trips-card">
      {stop.notes ? (
        <button aria-controls={notesId} aria-expanded={open} className="trips-planned-head" onClick={() => setOpen(!open)} type="button">
          {head}
          <IconChevron className="trips-chevron" size={18} />
        </button>
      ) : (
        <div className="trips-planned-head">{head}</div>
      )}
      {stop.notes && <div className="trips-planned-notes" hidden={!open} id={notesId}><Notes notes={stop.notes} /></div>}
      {stop.phone && <div className="trips-planned-phone"><PhoneLink phone={stop.phone} /></div>}
      {stop.place && <div className="trips-card-place"><PlaceRow adcode={adcode} place={stop.place} /></div>}
    </div>
  )
}
