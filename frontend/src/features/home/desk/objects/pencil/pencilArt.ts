import { CanvasTexture, SRGBColorSpace } from 'three'

const FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif'

/** The foil-stamped imprint's place on its flat, in meters. */
export const IMPRINT = { length: 0.036, height: 0.0032 } as const
const PX_PER_MM = 28

function draw(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  paint(context)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 16
  return texture
}

/** Gold foil letters on nothing; the lettering is the alpha. */
export function createImprintTexture() {
  const width = Math.round(IMPRINT.length * 1000 * PX_PER_MM)
  const height = Math.round(IMPRINT.height * 1000 * PX_PER_MM)
  return draw(width, height, (context) => {
    // The see-through pixels are gold too, so the letters' edges don't filter to black.
    context.fillStyle = 'rgba(226, 178, 92, 0.004)'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#e2b25c'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = `700 ${2.5 * PX_PER_MM}px ${FONT}`
    context.letterSpacing = `${0.7 * PX_PER_MM}px`
    context.fillText('FLIGHT · HB', width / 2, height / 2 + 2)
  })
}

/** Freshly cut cedar unrolled around the cone: grain toward the point, and the blade's faint chatter across it. */
export function createCedarTexture() {
  const size = 256
  return draw(size, size, (context) => {
    let seed = 7
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    context.fillStyle = '#e6c197'
    context.fillRect(0, 0, size, size)
    for (let line = 0; line < 130; line += 1) {
      const x = random() * size
      const drift = (random() - 0.5) * 14
      context.strokeStyle = random() < 0.6 ? `rgba(168, 108, 66, ${0.08 + random() * 0.24})` : `rgba(250, 226, 190, ${0.1 + random() * 0.25})`
      context.lineWidth = 0.6 + random() * 2.2
      context.beginPath()
      context.moveTo(x, 0)
      context.lineTo(x + drift, size)
      context.stroke()
    }
    for (let y = 0; y < size; y += 9 + random() * 12) {
      context.fillStyle = `rgba(140, 90, 56, ${0.03 + random() * 0.06})`
      context.fillRect(0, y, size, 1.5)
    }
    // Graphite rubs off onto the wood next to it (the point is at the top).
    const smudge = context.createLinearGradient(0, 0, 0, size * 0.12)
    smudge.addColorStop(0, 'rgba(60, 54, 50, 0.45)')
    smudge.addColorStop(1, 'rgba(60, 54, 50, 0)')
    context.fillStyle = smudge
    context.fillRect(0, 0, size, size * 0.12)
  })
}
