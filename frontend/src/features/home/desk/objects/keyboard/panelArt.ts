import { CanvasTexture, SRGBColorSpace } from 'three'

/** The silk-screened area of the keyboard's top panel, in keyboard-local meters. */
export const PANEL = { left: -0.235, right: 0.235, back: -0.08, front: -0.012 } as const

const PX_PER_MM = 4
const FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif'
const INK = 'rgba(46, 44, 40, 0.88)'

export type PanelLayout = {
  wheel: number
  pads: ReadonlyArray<{ x: number; label: string }>
  knobs: ReadonlyArray<{ x: number; label: string }>
  octave: readonly [number, number]
  labelZ: number
  rowZ: number
}

/** Labels, knob scales and the wordmark, printed on a transparent texture laid over the panel. */
export function createPanelPrint(layout: PanelLayout): CanvasTexture {
  const width = Math.round((PANEL.right - PANEL.left) * 1000 * PX_PER_MM)
  const height = Math.round((PANEL.front - PANEL.back) * 1000 * PX_PER_MM)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  const px = (x: number) => (x - PANEL.left) * 1000 * PX_PER_MM
  const pz = (z: number) => (z - PANEL.back) * 1000 * PX_PER_MM
  const label = (text: string, x: number, z: number, size: number, weight = 600, spacing = 0.18) => {
    context.font = `${weight} ${size * PX_PER_MM}px ${FONT}`
    context.letterSpacing = `${size * spacing * PX_PER_MM}px`
    context.fillText(text, px(x), pz(z))
  }

  context.fillStyle = INK
  context.strokeStyle = INK
  context.textAlign = 'center'
  context.textBaseline = 'middle'

  label('PITCH', layout.wheel, layout.labelZ, 2.5)
  for (const pad of layout.pads) label(pad.label, pad.x, layout.labelZ, 4, 700, 0.02)
  label('CHORD PADS', (layout.pads[0].x + layout.pads[layout.pads.length - 1].x) / 2, PANEL.back + 0.0135, 2.4, 600, 0.3)

  for (const knob of layout.knobs) {
    label(knob.label, knob.x, layout.labelZ, 2.5)
    // Seven ticks from 7 to 5 o'clock, the knob's travel.
    for (let tick = 0; tick < 7; tick += 1) {
      const angle = Math.PI * (0.75 + (tick / 6) * 1.5)
      const inner = 0.0118
      const outer = tick % 3 === 0 ? 0.0136 : 0.0129
      context.lineWidth = 0.32 * PX_PER_MM
      context.beginPath()
      context.moveTo(px(knob.x + Math.cos(angle) * inner), pz(layout.rowZ + Math.sin(angle) * inner))
      context.lineTo(px(knob.x + Math.cos(angle) * outer), pz(layout.rowZ + Math.sin(angle) * outer))
      context.stroke()
    }
  }

  const [down, up] = layout.octave
  label('OCT', (down + up) / 2, layout.labelZ, 2.5)
  label('−', down, layout.labelZ - 0.0068, 3.6, 600, 0)
  label('+', up, layout.labelZ - 0.0068, 3.6, 600, 0)

  context.textAlign = 'right'
  label('flight', 0.2225, layout.rowZ - 0.003, 7, 700, 0.01)
  context.fillStyle = 'rgba(181, 87, 58, 0.95)'
  label('·25', 0.2225, layout.rowZ + 0.0068, 3.6, 700, 0.08)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
