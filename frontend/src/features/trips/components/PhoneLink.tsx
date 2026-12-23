import { displayPhone } from '../domain/format'
import type { Phone } from '../types'
import { IconPhone } from './icons'

export function PhoneLink({ phone }: { phone: Phone }) {
  return (
    <a className="trips-phone" href={`tel:${phone.number}`}>
      <IconPhone size={16} />
      <span>{phone.label} {displayPhone(phone.number)}</span>
    </a>
  )
}
