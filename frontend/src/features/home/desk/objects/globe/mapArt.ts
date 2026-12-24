import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { createNoiseTexture } from '../../textures'
import { LAND, LAND_STEPS } from './land'

type Ring = ReadonlyArray<readonly [number, number]>

/** The colors of a mid-century school globe: dusty, printed on paper. */
const ink = {
  sea: '#7fa3a8',
  /** Shallow water, from the widest band to the one along the coast. */
  shallows: [
    { degrees: 10, color: '#89abae' },
    { degrees: 5.6, color: '#97b6b7' },
    { degrees: 2.2, color: '#abc5c2' },
  ],
  land: '#a6ab90',
  forest: '#8b9a80',
  sand: '#d2c4a4',
  ice: '#f2eee3',
  coast: '#56665f',
  grid: '#3f5558',
} as const

/** Soft-edged patches on the land: longitude, latitude, half-widths and tilt in degrees. */
type Patch = readonly [longitude: number, latitude: number, halfWidth: number, halfHeight: number, tilt: number]

const forests: ReadonlyArray<Patch> = [
  [-62, -5, 19, 13, 0], // Amazon
  [20, 0, 15, 9, 0], // Congo
  [112, 2, 32, 13, 0], // Southeast Asia
  [104, 60, 62, 9, 0], // Siberia
  [-98, 55, 42, 9, 0], // Canada
  [22, 60, 24, 8, 0], // Scandinavia and Russia
]
const deserts: ReadonlyArray<Patch> = [
  [8, 23, 31, 10, 0], // Sahara
  [47, 23, 15, 12, 30], // Arabia
  [58, 32, 14, 8, 0], // Iran
  [63, 42, 14, 7, 0], // Central Asia
  [84, 39, 13, 6, 0], // Taklamakan
  [104, 42, 13, 6, 0], // Gobi
  [130, -25, 18, 9, 0], // Australia
  [19, -24, 9, 10, 0], // Kalahari and Namib
  [-69, -25, 5, 14, 0], // Atacama
  [-69, -43, 6, 11, 0], // Patagonia
  [-111, 34, 11, 9, 0], // American Southwest
]

/** Digits as `scripts/globe-land.mjs` writes them. */
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

function decodeRing(line: string): Ring {
  const values: number[] = []
  let value = 0
  let scale = 1
  for (const character of line) {
    const digit = alphabet.indexOf(character)
    value += (digit % 32) * scale
    scale *= 32
    if (digit >= 32) continue
    values.push(value % 2 === 1 ? -(value + 1) / 2 : value / 2)
    value = 0
    scale = 1
  }
  const ring: Array<readonly [number, number]> = []
  let [x, y] = [0, 0]
  for (let index = 0; index < values.length; index += 2) {
    x += values[index]
    y += values[index + 1]
    ring.push([x / LAND_STEPS, y / LAND_STEPS])
  }
  return ring
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  return { canvas, context }
}

/**
 * The world as an equirectangular print, `width` × `width / 2` pixels, from
 * 180° W at the left edge: shallow water in bands along the coasts, land in sage
 * and sand, white ice, a hairline graticule. No borders and no words. `glow` is
 * the same print as it looks with the light on behind it.
 */
export function drawGlobeMap(width: number): { print: CanvasTexture; glow: CanvasTexture } {
  const height = width / 2
  /** Pixels per degree. */
  const degree = width / 360
  const { canvas, context } = createCanvas(width, height)
  const px = (longitude: number) => (longitude + 180) * degree
  const py = (latitude: number) => (90 - latitude) * degree

  const rings = LAND.trim().split('\n').map(decodeRing)
  const land = new Path2D()
  /** The coastlines alone: the rings are cut along 180° and the South Pole, and those cuts are not coast. */
  const coast = new Path2D()
  /** Greenland and Antarctica. */
  const iceSheets = new Path2D()
  const onCut = ([ax, ay]: Ring[number], [bx, by]: Ring[number]) => (Math.abs(ax) === 180 && ax === bx) || (ay === -90 && by === -90)
  for (const ring of rings) {
    const outline = new Path2D()
    ring.forEach(([longitude, latitude], index) => {
      if (index === 0) outline.moveTo(px(longitude), py(latitude))
      else outline.lineTo(px(longitude), py(latitude))
      const next = ring[(index + 1) % ring.length]
      if (onCut(ring[index], next)) return
      const before = ring[(index + ring.length - 1) % ring.length]
      if (index === 0 || onCut(before, ring[index])) coast.moveTo(px(longitude), py(latitude))
      coast.lineTo(px(next[0]), py(next[1]))
    })
    outline.closePath()
    land.addPath(outline)
    if (context.isPointInPath(outline, px(-42), py(72)) || ring.every(([, latitude]) => latitude < -60)) iceSheets.addPath(outline)
  }

  context.fillStyle = ink.sea
  context.fillRect(0, 0, width, height)

  context.lineJoin = 'round'
  context.lineCap = 'round'
  /** Strokes that cross 180° have to come back in on the other side. */
  const strokeAround = (path: Path2D) => {
    for (const shift of [-width, 0, width]) {
      context.save()
      context.translate(shift, 0)
      context.stroke(path)
      context.restore()
    }
  }
  for (const { degrees, color } of ink.shallows) {
    context.strokeStyle = color
    context.lineWidth = degrees * degree
    strokeAround(coast)
  }

  // The land is painted on its own sheet, so soft patches stop at the coast.
  const sheet = createCanvas(width, height)
  const paint = sheet.context
  paint.fillStyle = ink.land
  // Even-odd, so the Caspian Sea stays open.
  paint.fill(land, 'evenodd')
  paint.globalCompositeOperation = 'source-atop'
  const paintPatches = (patches: ReadonlyArray<Patch>, color: string, strength: number) => {
    for (const [longitude, latitude, halfWidth, halfHeight, tilt] of patches) {
      paint.save()
      paint.translate(px(longitude), py(latitude))
      paint.rotate((-tilt * Math.PI) / 180)
      paint.scale(halfWidth * degree, halfHeight * degree)
      const fade = paint.createRadialGradient(0, 0, 0, 0, 0, 1.25)
      fade.addColorStop(0, color)
      fade.addColorStop(0.6, color)
      fade.addColorStop(1, `${color}00`)
      paint.fillStyle = fade
      paint.globalAlpha = strength
      paint.fillRect(-1.25, -1.25, 2.5, 2.5)
      paint.restore()
    }
  }
  paintPatches(forests, ink.forest, 0.8)
  paintPatches(deserts, ink.sand, 0.95)
  paint.fillStyle = ink.ice
  paint.fill(iceSheets, 'evenodd')
  const arctic = paint.createLinearGradient(0, py(79), 0, py(67))
  arctic.addColorStop(0, ink.ice)
  arctic.addColorStop(1, `${ink.ice}00`)
  paint.fillStyle = arctic
  paint.fillRect(0, 0, width, py(67))
  context.drawImage(sheet.canvas, 0, 0)

  // Uneven ink, over sea and land alike.
  const noise = createNoiseTexture()
  const pattern = context.createPattern(noise.image as HTMLCanvasElement, 'repeat')
  if (pattern) {
    // Whole tiles across, so it meets itself at 180°.
    const tile = width / 5 / (noise.image as HTMLCanvasElement).width
    context.save()
    context.globalCompositeOperation = 'soft-light'
    context.globalAlpha = 0.26
    context.fillStyle = pattern
    for (const scale of [tile, tile / 4]) {
      pattern.setTransform(new DOMMatrix().scale(scale))
      context.fillRect(0, 0, width, height)
    }
    context.restore()
  }
  noise.dispose()

  const line = (from: readonly [number, number], to: readonly [number, number], alpha: number, thickness: number) => {
    context.globalAlpha = alpha
    context.lineWidth = thickness * (width / 2048)
    context.beginPath()
    context.moveTo(px(from[0]), py(from[1]))
    context.lineTo(px(to[0]), py(to[1]))
    context.stroke()
  }
  context.strokeStyle = ink.grid
  for (let longitude = -180; longitude <= 180; longitude += 15) line([longitude, 82], [longitude, -82], 0.2, 1.1)
  for (let latitude = -75; latitude <= 75; latitude += 15) line([-180, latitude], [180, latitude], latitude === 0 ? 0.5 : 0.2, latitude === 0 ? 1.8 : 1.1)
  context.setLineDash([degree * 1.5, degree])
  for (const latitude of [23.44, -23.44]) line([-180, latitude], [180, latitude], 0.42, 1.3)
  context.setLineDash([])

  context.globalAlpha = 0.85
  context.strokeStyle = ink.coast
  context.lineWidth = 1.3 * (width / 2048)
  strokeAround(coast)
  context.globalAlpha = 1

  // Light through the paper passes the ink once more, so its colors deepen; and the bulb sits low, on its
  // holder at the South Pole, so the far north is dimmer.
  const lit = createCanvas(width, height)
  lit.context.drawImage(canvas, 0, 0)
  lit.context.globalCompositeOperation = 'multiply'
  lit.context.globalAlpha = 0.7
  lit.context.drawImage(canvas, 0, 0)
  lit.context.globalAlpha = 1
  const falloff = lit.context.createLinearGradient(0, 0, 0, height)
  falloff.addColorStop(0, '#94826e')
  falloff.addColorStop(0.3, '#cfc4b4')
  falloff.addColorStop(0.62, '#ffffff')
  falloff.addColorStop(1, '#ffffff')
  lit.context.fillStyle = falloff
  lit.context.fillRect(0, 0, width, height)

  const toTexture = (source: HTMLCanvasElement) => {
    const texture = new CanvasTexture(source)
    texture.colorSpace = SRGBColorSpace
    texture.wrapS = RepeatWrapping
    texture.anisotropy = 16
    return texture
  }
  return { print: toTexture(canvas), glow: toTexture(lit.canvas) }
}
