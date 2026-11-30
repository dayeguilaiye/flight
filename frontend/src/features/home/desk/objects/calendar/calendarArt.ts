import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Locale } from '../../../../../shared/i18n/locale'
import { palette } from '../../palette'

/** A page is 120 × 88 mm; this many pixels per millimeter. */
const SCALE = 5
export const PAGE = { width: 0.12, height: 0.088 } as const

const SERIF = 'Georgia, "Times New Roman", "Songti SC", "Noto Serif CJK SC", serif'

export type CalendarPage = {
  /** The day this page is for. */
  date: Date
  /** "Today" on the first page; the update's text on the others. */
  caption: string
  /** Pages after the first are updates: they carry a small Flight mark. */
  update: boolean
}

/** A printed day page: the month on a terracotta band, the day large, a line beneath. */
export function drawCalendarPage(page: CalendarPage, locale: Locale): CanvasTexture {
  const width = PAGE.width * 1000 * SCALE
  const height = PAGE.height * 1000 * SCALE
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')

  context.fillStyle = palette.paper
  context.fillRect(0, 0, width, height)
  // Perforations under the binding.
  context.fillStyle = 'rgba(46, 44, 40, 0.18)'
  for (let x = 30; x < width - 20; x += 14) context.fillRect(x, 26, 6, 3)

  const band = 92
  context.fillStyle = palette.terracotta
  context.fillRect(0, 36, width, band)
  context.fillStyle = '#fbf3e8'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  const month = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(page.date)
  context.font = `600 46px ${SERIF}`
  context.fillText(locale === 'en' ? month.toUpperCase() : month, width / 2, 36 + band / 2 + 2)

  context.fillStyle = palette.charcoal
  context.font = `700 176px ${SERIF}`
  context.fillText(String(page.date.getDate()), width / 2, 36 + band + 100)

  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(page.date)
  context.fillStyle = 'rgba(46, 44, 40, 0.6)'
  context.font = `500 32px ${SERIF}`
  context.fillText(weekday, width / 2, height - 96)

  context.fillStyle = page.update ? palette.terracottaDeep : 'rgba(46, 44, 40, 0.78)'
  context.font = `600 38px ${SERIF}`
  context.fillText(page.caption, width / 2, height - 44, width - 60)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
