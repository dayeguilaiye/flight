import { useI18n } from '../../../shared/i18n/I18nProvider'
import type { Reminder, Trip } from '../types'
import { IconCheck } from './icons'
import { PhoneLink } from './PhoneLink'
import { PlaceRow } from './PlaceRow'

type ChecklistPanelProps = {
  trip: Trip
  ticked: ReadonlySet<string>
  onToggle: (id: string) => void
}

export function ChecklistPanel({ trip, ticked, onToggle }: ChecklistPanelProps) {
  const { t } = useI18n()
  return (
    <div className="trips-lists">
      <section>
        <h2>{t('trips.booked')}</h2>
        <ul className="trips-bookings">
          {trip.bookings.map((booking) => (
            <li className="trips-card" key={booking.id}>
              <div className="trips-booking">
                <span className="trips-pill trips-pill--label">{booking.label}</span>
                <p className="trips-booking-title">{booking.title}</p>
                {booking.lines.map((line) => <p className="trips-booking-line" key={line}>{line}</p>)}
              </div>
              {booking.place && <div className="trips-card-place"><PlaceRow adcode={trip.adcode} place={booking.place} /></div>}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>{t('trips.onSite')}</h2>
        <ul className="trips-rows">
          {trip.onSite.map((item) => <li className="trips-plain-row" key={item.id}>{item.text}</li>)}
        </ul>
      </section>
      <TickSection items={trip.confirm} onToggle={onToggle} ticked={ticked} title={t('trips.confirm')} />
      <TickSection items={trip.packing} onToggle={onToggle} ticked={ticked} title={t('trips.packing')} />
    </div>
  )
}

function TickSection({ title, items, ticked, onToggle }: { title: string; items: Reminder[]; ticked: ReadonlySet<string>; onToggle: (id: string) => void }) {
  return (
    <section>
      <h2>{title}</h2>
      <ul className="trips-rows">
        {items.map((item) => (
          <li key={item.id}>
            <button aria-checked={ticked.has(item.id)} className="trips-tick" onClick={() => onToggle(item.id)} role="checkbox" type="button">
              <span aria-hidden="true" className="trips-tick-mark"><IconCheck size={14} /></span>
              <span>{item.text}</span>
            </button>
            {item.phone && <div className="trips-tick-phone"><PhoneLink phone={item.phone} /></div>}
          </li>
        ))}
      </ul>
    </section>
  )
}
