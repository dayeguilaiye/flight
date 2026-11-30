import { CanvasTexture, SRGBColorSpace } from 'three'
import { spriteRuns, type Sprite } from '../../../../../shared/pixel/sprite'
import { fieldTiles, heroRun } from '../../../../../shared/pixel/sprites'
import { coin, dumbbell, gameColors, ground, hills } from '../../../game/sprites'
import { BUTTONS, SPEAKER, START } from './consoleGeometry'

/** The printed part of the face, in console-local meters: from the LCD's bottom edge down to the speaker. */
export const PRINT = { left: -0.042, right: 0.042, back: -0.0145, front: 0.066 } as const

const PX_PER_MM = 8
const FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif'
const INK = 'rgba(46, 44, 40, 0.82)'

function canvas2d(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  return context
}

function texture(context: CanvasRenderingContext2D) {
  const map = new CanvasTexture(context.canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 8
  return map
}

/** The wordmark on the glass, the button labels and the speaker grille, on a transparent texture. */
export function createFacePrint(): CanvasTexture {
  const context = canvas2d(Math.round((PRINT.right - PRINT.left) * 1000 * PX_PER_MM), Math.round((PRINT.front - PRINT.back) * 1000 * PX_PER_MM))
  const px = (x: number) => (x - PRINT.left) * 1000 * PX_PER_MM
  const pz = (z: number) => (z - PRINT.back) * 1000 * PX_PER_MM
  const label = (text: string, x: number, z: number, size: number, weight = 600, spacing = 0.2) => {
    context.font = `${weight} ${size * PX_PER_MM}px ${FONT}`
    context.letterSpacing = `${size * spacing * PX_PER_MM}px`
    context.fillText(text, px(x), pz(z))
  }
  context.textBaseline = 'middle'

  // The wordmark sits on the dark glass, so it is printed light.
  context.textAlign = 'right'
  context.fillStyle = 'rgba(228, 221, 207, 0.88)'
  label('flight', 0.0255, -0.0088, 4.4, 700, 0.01)
  context.textAlign = 'left'
  context.fillStyle = 'rgba(232, 128, 92, 0.95)'
  label('·8', 0.0262, -0.0082, 3.2, 700, 0.06)

  context.textAlign = 'center'
  context.fillStyle = INK
  const labelZ = BUTTONS.a.z + BUTTONS.a.radius + 0.0042
  label('DUCK', BUTTONS.b.x, labelZ, 2.3)
  label('JUMP', BUTTONS.a.x, labelZ, 2.3)
  label('START', START.x, START.z + START.length / 2 + 0.003, 1.9, 600, 0.24)

  // Speaker holes read as recessed: dark, with light catching the lower lip.
  const radius = SPEAKER.hole * 1000 * PX_PER_MM
  for (let row = 0; row < SPEAKER.rows; row += 1) {
    for (let column = 0; column < SPEAKER.columns; column += 1) {
      const x = px((column - (SPEAKER.columns - 1) / 2) * SPEAKER.pitch)
      const z = pz(SPEAKER.z + (row - (SPEAKER.rows - 1) / 2) * SPEAKER.pitch)
      context.fillStyle = 'rgba(38, 34, 30, 0.86)'
      context.beginPath()
      context.arc(x, z, radius, 0, Math.PI * 2)
      context.fill()
      context.strokeStyle = 'rgba(255, 250, 240, 0.55)'
      context.lineWidth = 0.18 * PX_PER_MM
      context.beginPath()
      context.arc(x, z, radius + 0.1 * PX_PER_MM, Math.PI * 0.2, Math.PI * 0.8)
      context.stroke()
    }
  }

  return texture(context)
}

/** "A" and "B" side by side; each cap shows its half. Printed light on the terracotta and charcoal caps. */
export function createCapLetters(): CanvasTexture {
  const size = 96
  const context = canvas2d(size * 2, size)
  context.fillStyle = 'rgba(255, 246, 234, 0.92)'
  context.font = `700 ${size * 0.62}px ${FONT}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText('A', size / 2, size * 0.54)
  context.fillText('B', size * 1.5, size * 0.54)
  return texture(context)
}

/** The cartridge label: 58 × 36 mm of the game's own field. The Flight sticker covers its right half. */
export const LABEL = { width: 0.058, length: 0.036 } as const

export function createCartridgeLabel(): CanvasTexture {
  // One game pixel is half a millimetre here.
  const scale = 4
  const width = Math.round(LABEL.width * 1000 * PX_PER_MM)
  const height = Math.round(LABEL.length * 1000 * PX_PER_MM)
  const context = canvas2d(width, height)
  const sprite = (art: Sprite, x: number, y: number) => {
    for (const run of spriteRuns(art)) {
      context.fillStyle = run.color
      context.fillRect((x + run.x) * scale, (y + run.y) * scale, run.width * scale, scale)
    }
  }

  context.fillStyle = '#f4ecdc'
  context.beginPath()
  context.roundRect(0, 0, width, height, 2 * PX_PER_MM)
  context.fill()

  // A window onto the field, inset by a paper border.
  const border = 2
  const columns = width / scale - 2 * border
  const rows = height / scale - 2 * border
  context.save()
  context.translate(border * scale, border * scale)
  context.beginPath()
  context.roundRect(0, 0, columns * scale, rows * scale, 1.2 * PX_PER_MM)
  context.clip()
  context.fillStyle = gameColors.skyTop
  context.fillRect(0, 0, columns * scale, rows * scale)
  const groundY = rows - 12
  for (let x = -20; x < columns; x += hills.rows[0].length) sprite(hills, x, groundY - 16)
  for (let x = 0; x < columns; x += ground.rows[0].length) sprite(ground, x, groundY)
  for (const x of [4, 52, 80, 98]) sprite(fieldTiles[4], x, groundY - 8)
  sprite(heroRun[1], 18, groundY - 16)
  sprite(dumbbell, 40, groundY - 7)
  sprite(coin[0], 42, groundY - 28)
  context.restore()

  return texture(context)
}
