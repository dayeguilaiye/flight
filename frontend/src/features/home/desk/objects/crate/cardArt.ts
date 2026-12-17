import { CanvasTexture, SRGBColorSpace } from 'three'

/** The packing slip on the crate's lid, 34 × 44 mm. */
export const CARD = { width: 0.034, height: 0.044 } as const
/** The slip's paper: the farm ledger's page color, so the dive into it lands on the same paper. */
export const CARD_PAPER = '#fffaf0'

const SCALE = 6 // pixels per millimeter

/**
 * A checklist with no words on it, so it reads the same in every language: a
 * green header, then three lines, two of them ticked off.
 */
export function drawPackingSlip(): CanvasTexture {
  const width = CARD.width * 1000 * SCALE
  const height = CARD.height * 1000 * SCALE
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  const mm = (value: number) => Math.round(value * SCALE)
  const rect = (color: string, x: number, y: number, w: number, h: number) => {
    context.fillStyle = color
    context.fillRect(mm(x), mm(y), mm(w), mm(h))
  }

  rect(CARD_PAPER, 0, 0, 34, 44)
  rect('#2f6b3a', 0, 0, 34, 8)
  for (const x of [4, 8, 12]) rect('#e9dcb8', x, 3, 2, 2)
  rect('#f2c230', 26, 2, 4, 4)

  const rows: ReadonlyArray<{ produce: string; top: string; done: boolean }> = [
    { produce: '#e98a2b', top: '#6d7b3c', done: true },
    { produce: '#f0e2b4', top: '#6f9c49', done: true },
    { produce: '#d9412f', top: '#55803a', done: false },
  ]
  rows.forEach((row, index) => {
    const y = 13 + index * 10
    // The checkbox: a brown frame, filled green with a stepped tick when done.
    rect('#6b4a2c', 3, y, 6, 6)
    rect(row.done ? '#3f8a4a' : CARD_PAPER, 4, y + 1, 4, 4)
    if (row.done) {
      rect(CARD_PAPER, 4.5, y + 3, 1, 1)
      rect(CARD_PAPER, 5.5, y + 4, 1, 1)
      rect(CARD_PAPER, 6.5, y + 3, 1, 1)
      rect(CARD_PAPER, 7, y + 2, 0.8, 1)
    }
    // What the line asks for, as a two-color pixel.
    rect(row.produce, 11.5, y + 1.5, 4, 4)
    rect(row.top, 12.5, y + 0.5, 2, 1)
    rect(row.done ? '#cdbf9f' : '#b3a37e', 18, y + 1.5, 12, 1.2)
    rect('#ddd2b6', 18, y + 4, 8, 1.2)
  })

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
