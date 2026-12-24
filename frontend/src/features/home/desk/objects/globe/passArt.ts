import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Locale } from '../../../../../shared/i18n/locale'
import type { Journey } from '../../../content/journeys'
import { palette } from '../../palette'

/** The boarding pass, 170 × 74 mm; everything here is in millimeters from its top left corner. */
export const PASS = { width: 170, height: 74, corner: 4 } as const
/** Where the stub tears off, with a half-round notch in both edges. */
export const TEAR = { x: 127, notch: 3 } as const
/** The sticker's place, kept clear. */
export const STICKER_AT = { x: 102, y: 43.5 } as const

const SCALE = 10 // pixels per millimeter
const SANS = '"Avenir Next", Avenir, "Helvetica Neue", "PingFang SC", "Noto Sans SC", Arial, sans-serif'
const SERIF = 'Georgia, "Times New Roman", serif'
const FAINT = 'rgba(46, 44, 40, 0.58)'

export type PassWords = {
  brand: string
  title: string
  fromCity: string
  toCity: string
  date: string
  seat: string
  window: string
}

/** `12月25日` or `25 DEC`. */
export function passDate(departsOn: string, locale: Locale): string {
  const date = new Date(`${departsOn}T00:00`)
  return locale === 'en'
    ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(date).toUpperCase()
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(date)
}

/** Flight's paper plane, `size` across, its nose toward `angle` (radians, 0 to the right). */
function drawPlane(context: CanvasRenderingContext2D, x: number, y: number, size: number, angle: number, color: string) {
  context.save()
  context.translate(x, y)
  context.rotate(angle)
  context.scale(size, size)
  context.fillStyle = color
  // Two wings either side of a fold.
  context.beginPath()
  context.moveTo(0.5, 0)
  context.lineTo(-0.5, -0.42)
  context.lineTo(-0.26, -0.03)
  context.closePath()
  context.moveTo(0.5, 0)
  context.lineTo(-0.26, 0.05)
  context.lineTo(-0.42, 0.36)
  context.closePath()
  context.fill()
  context.restore()
}

export function drawBoardingPass(journey: Journey, words: PassWords, locale: Locale): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = PASS.width * SCALE
  canvas.height = PASS.height * SCALE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  context.scale(SCALE, SCALE)

  const text = (value: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', maxWidth?: number) => {
    context.font = font
    context.fillStyle = color
    context.textAlign = align
    context.fillText(value, x, y, maxWidth)
  }

  context.fillStyle = palette.paper
  context.fillRect(0, 0, PASS.width, PASS.height)
  context.fillStyle = palette.terracotta
  context.fillRect(0, 0, PASS.width, 14)

  // The band.
  drawPlane(context, 10, 7.2, 6.4, -0.45, '#ffffff')
  text(words.brand, 15.6, 9.9, `700 8px ${SERIF}`, '#ffffff')
  text(words.title, TEAR.x - 6, 9.4, `600 6px ${SANS}`, '#ffffff', 'right')
  drawPlane(context, 134, 7.2, 5, -0.45, '#ffffff')
  text(words.brand, 138.6, 9.4, `700 6px ${SERIF}`, '#ffffff')

  // From, to.
  const { from, to } = journey
  text(from.code, 8, 36, `700 16px ${SANS}`, palette.charcoal, 'left', 31)
  text(to.code, 80, 36, `700 16px ${SANS}`, palette.charcoal, 'right', 31)
  text(words.fromCity, 8.6, 43, `500 5px ${SANS}`, FAINT)
  text(words.toCity, 79.4, 43, `500 5px ${SANS}`, FAINT, 'right')
  context.fillStyle = FAINT
  for (const x of [39, 40.8, 47.2, 49]) {
    context.beginPath()
    context.arc(x, 30.4, 0.45, 0, Math.PI * 2)
    context.fill()
  }
  drawPlane(context, 44, 30.4, 4.6, 0, palette.terracottaDeep)

  // The fields, under a hairline.
  context.fillStyle = 'rgba(46, 44, 40, 0.22)'
  context.fillRect(8, 49.4, 72, 0.3)
  const date = passDate(journey.departsOn, locale)
  const field = (label: string, value: string, x: number, y: number) => {
    text(label, x, y, `500 3.8px ${SANS}`, FAINT)
    text(value, x, y + 7.4, `700 6.6px ${SANS}`, palette.charcoal)
  }
  field(words.date, date, 8, 57)
  field(words.seat, words.window, 46, 57)

  // The tear line: a row of slits between the notches.
  context.fillStyle = 'rgba(46, 44, 40, 0.42)'
  for (let y = TEAR.notch + 1.4; y < PASS.height - TEAR.notch - 1; y += 2.4) {
    context.fillRect(TEAR.x - 0.2, y, 0.4, 1.3)
  }

  // The stub. Its right end is under the globe, so it keeps to the left.
  text(from.code, 132, 23.6, `700 7px ${SANS}`, palette.charcoal)
  text(to.code, 132, 31.4, `700 7px ${SANS}`, palette.charcoal)
  text(date, 132, 38.4, `600 4.6px ${SANS}`, FAINT)
  context.fillStyle = palette.charcoal
  // The bars follow from the journey, so they are the same every time.
  let seed = [...`${from.code}${to.code}${journey.departsOn}`].reduce((sum, character) => (sum * 31 + character.charCodeAt(0)) % 2147483647, 7)
  let x = 132
  while (x < 158) {
    seed = (seed * 16807) % 2147483647
    const bar = 0.3 + (seed % 4) * 0.25
    context.fillRect(x, 43, bar, 24)
    x += bar + 0.35 + ((seed >> 5) % 3) * 0.3
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 16
  return texture
}
