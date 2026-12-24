import { CanvasTexture, SRGBColorSpace } from 'three'
import { DRIVER_FACE } from './geometry'

const SIZE = 512
const PITCH = 11

/** The fabric over the two drivers side by side: a fine knit with L and R woven in. */
export function createDriverTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = SIZE * 2
  canvas.height = SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  context.fillStyle = '#4a4740'
  context.fillRect(0, 0, canvas.width, SIZE)

  context.fillStyle = '#b9b1a0'
  context.font = `600 ${Math.round((0.0165 / DRIVER_FACE) * SIZE)}px "Helvetica Neue", Arial, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText('L', SIZE / 2, SIZE / 2)
  context.fillText('R', SIZE * 1.5, SIZE / 2)

  // The holes of the knit go over the letters, so they read as yarn and not as print.
  context.fillStyle = 'rgba(18, 17, 15, 0.8)'
  for (let row = 0; row * PITCH * 0.87 < SIZE; row += 1) {
    for (let x = (row % 2) * (PITCH / 2); x < canvas.width; x += PITCH) {
      context.beginPath()
      context.arc(x, row * PITCH * 0.87, PITCH * 0.3, 0, Math.PI * 2)
      context.fill()
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
