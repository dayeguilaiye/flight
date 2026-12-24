import { CanvasTexture, SRGBColorSpace } from 'three'
import { FLAP_END, SHEET } from './dartGeometry'

const PX_PER_MM = 8

/**
 * The sheet the plane is folded from, laid flat: a page from a ruled pocket
 * notebook, the nose at the top edge. The folds leave their marks on it, so they
 * line up with the paper's edges once it is folded.
 */
export function createNotebookPaperTexture(): CanvasTexture {
  const width = Math.round(SHEET.halfWidth * 2000 * PX_PER_MM)
  const height = Math.round(SHEET.length * 1000 * PX_PER_MM)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  const mm = PX_PER_MM

  context.fillStyle = '#fbf9f4'
  context.fillRect(0, 0, width, height)

  context.lineWidth = 0.42 * mm
  context.strokeStyle = 'rgba(84, 126, 178, 0.72)'
  for (let y = 13 * mm; y < height - 3 * mm; y += 6 * mm) {
    context.beginPath()
    context.moveTo(0, y)
    context.lineTo(width, y)
    context.stroke()
  }
  context.strokeStyle = 'rgba(203, 84, 74, 0.75)'
  context.beginPath()
  context.moveTo(17 * mm, 0)
  context.lineTo(17 * mm, height)
  context.stroke()

  // Under the flap's free edge the wing is in the shade: a soft contact shadow, clipped to the wing's side of the edge.
  const center = width / 2
  const half = width / 2
  const flapEnd = FLAP_END * 1000 * mm
  const shoulder = half / Math.tan(Math.PI / 8)
  for (const side of [-1, 1]) {
    context.save()
    context.beginPath()
    context.moveTo(center, flapEnd)
    context.lineTo(center + side * half, shoulder)
    context.lineTo(center + side * half, height)
    context.lineTo(center, height)
    context.clip()
    for (const [size, alpha] of [
      [5, 0.05],
      [3, 0.07],
      [1.5, 0.1],
      [0.6, 0.16],
    ]) {
      context.lineWidth = size * mm
      context.strokeStyle = `rgba(74, 58, 44, ${alpha})`
      context.beginPath()
      context.moveTo(center, flapEnd)
      context.lineTo(center + side * half, shoulder)
      context.stroke()
    }
    context.restore()
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 16
  return texture
}
