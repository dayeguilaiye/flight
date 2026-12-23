import { useEffect, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import type { Place } from '../types'
import { IconCheck, IconCopy, IconNavigate, IconPin } from './icons'

type PlaceRowProps = {
  place: Place
  adcode: string
  /** Light on terracotta, for the ticket. */
  inverted?: boolean
}

function mapUrl(place: Place, adcode: string): string {
  return `https://uri.amap.com/search?keyword=${encodeURIComponent(place.name)}&city=${adcode}&src=flight&callnative=1`
}

export function PlaceRow({ place, adcode, inverted = false }: PlaceRowProps) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  async function copy() {
    // Browsers leave the clipboard out on plain HTTP, whatever the types say.
    if (!('clipboard' in navigator)) return
    try {
      await navigator.clipboard.writeText(place.name)
      setCopied(true)
    } catch {
      // Permission refused: the name is still on screen to select by hand.
    }
  }

  return (
    <div className={inverted ? 'trips-place trips-place--inverted' : 'trips-place'}>
      <IconPin className="trips-place-pin" size={16} />
      <p className="trips-place-text">
        <span className="trips-place-name">{place.name}</span>
        {place.address && <span className="trips-place-address">{place.address}</span>}
      </p>
      <button aria-label={t('trips.copy', { name: place.name })} className="trips-place-action" onClick={() => void copy()} type="button">
        <span>{copied ? <IconCheck size={18} /> : <IconCopy size={18} />}</span>
      </button>
      <a aria-label={t('trips.map', { name: place.name })} className="trips-place-action" href={mapUrl(place, adcode)} rel="noopener noreferrer" target="_blank">
        <span><IconNavigate size={18} /></span>
      </a>
      <span aria-live="polite" className="sr-only">{copied ? t('trips.copied') : ''}</span>
    </div>
  )
}
