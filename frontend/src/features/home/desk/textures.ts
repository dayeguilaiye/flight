import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three'
import { palette } from './palette'

function canvasTexture(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  draw(context)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** A self-healing cutting mat: 1 cm grid, heavier every 5 cm, a ruler margin and a 45° guide. */
export function createCuttingMatTexture(widthMm: number, heightMm: number): CanvasTexture {
  const scale = 1.6 // pixels per millimeter
  return canvasTexture(Math.round(widthMm * scale), Math.round(heightMm * scale), (context) => {
    const width = widthMm * scale
    const height = heightMm * scale
    const margin = 20 * scale
    context.fillStyle = palette.mat
    context.fillRect(0, 0, width, height)

    const line = (x1: number, y1: number, x2: number, y2: number, alpha: number, lineWidth: number) => {
      context.strokeStyle = `rgba(234, 238, 224, ${alpha})`
      context.lineWidth = lineWidth
      context.beginPath()
      context.moveTo(x1, y1)
      context.lineTo(x2, y2)
      context.stroke()
    }

    for (let mm = 0; mm <= widthMm - 40; mm += 10) {
      const x = margin + mm * scale
      line(x, margin, x, height - margin, mm % 50 === 0 ? 0.3 : 0.14, mm % 50 === 0 ? 1.6 : 1)
    }
    for (let mm = 0; mm <= heightMm - 40; mm += 10) {
      const y = margin + mm * scale
      line(margin, y, width - margin, y, mm % 50 === 0 ? 0.3 : 0.14, mm % 50 === 0 ? 1.6 : 1)
    }
    // Ruler ticks along the top and left margins.
    for (let mm = 0; mm <= widthMm - 40; mm += 5) {
      const x = margin + mm * scale
      line(x, margin - (mm % 10 === 0 ? 9 : 5), x, margin, 0.4, 1)
    }
    for (let mm = 0; mm <= heightMm - 40; mm += 5) {
      const y = margin + mm * scale
      line(margin - (mm % 10 === 0 ? 9 : 5), y, margin, y, 0.4, 1)
    }
    line(margin, height - margin, margin + (height - 2 * margin), margin, 0.12, 1.2)
  })
}

/** Stacked paper seen edge-on: faint stripes, one per few sheets, repeated up the stack. */
export function createPageEdgeTexture(): CanvasTexture {
  const texture = canvasTexture(4, 64, (context) => {
    for (let y = 0; y < 64; y += 1) {
      const shade = 232 + Math.round(Math.sin(y * 2.1) * 5 + Math.sin(y * 0.7) * 3)
      context.fillStyle = `rgb(${shade}, ${shade - 7}, ${shade - 20})`
      context.fillRect(0, y, 4, 1)
    }
  })
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  return texture
}

/** Pebbled leather grain for the notebook cover, used as a bump map. */
export function createLeatherTexture(): CanvasTexture {
  const grain = document.createElement('canvas')
  grain.width = 96
  grain.height = 96
  const grainContext = grain.getContext('2d')
  if (!grainContext) throw new Error('2D canvas is unavailable')
  const image = grainContext.createImageData(96, 96)
  let seed = 7
  for (let index = 0; index < 96 * 96; index += 1) {
    seed = (seed * 16807) % 2147483647
    const value = 96 + (seed % 64)
    image.data.set([value, value, value, 255], index * 4)
  }
  grainContext.putImageData(image, 0, 0)
  // Upscaling with smoothing turns single-pixel noise into soft pebbles.
  const texture = canvasTexture(384, 384, (context) => {
    context.imageSmoothingQuality = 'high'
    context.drawImage(grain, 0, 0, 384, 384)
  })
  texture.colorSpace = NoColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.repeat.set(2, 1.4)
  return texture
}

/** Seamless soft noise (four octaves of smoothed value noise) in the red channel, for steam and dust. */
export function createNoiseTexture(size = 128): CanvasTexture {
  const texture = canvasTexture(size, size, (context) => {
    let seed = 11
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const field = new Float32Array(size * size)
    let weight = 1
    let total = 0
    for (let cells = 4; cells <= 32; cells *= 2) {
      const grid = Array.from({ length: cells * cells }, random)
      const at = (x: number, y: number) => grid[((y + cells) % cells) * cells + ((x + cells) % cells)]
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const gx = (x / size) * cells
          const gy = (y / size) * cells
          const x0 = Math.floor(gx)
          const y0 = Math.floor(gy)
          const fx = gx - x0
          const fy = gy - y0
          const sx = fx * fx * (3 - 2 * fx)
          const sy = fy * fy * (3 - 2 * fy)
          const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx
          const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx
          field[y * size + x] += (top + (bottom - top) * sy) * weight
        }
      }
      total += weight
      weight *= 0.5
    }
    const image = context.createImageData(size, size)
    for (let index = 0; index < field.length; index += 1) {
      const value = Math.round((field[index] / total) * 255)
      image.data.set([value, value, value, 255], index * 4)
    }
    context.putImageData(image, 0, 0)
  })
  texture.colorSpace = NoColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  return texture
}
