/**
 * The keyboard's 128 × 54 monochrome OLED. Text is drawn with the system font,
 * then every pixel is snapped on or off, which gives it the hard-edged look of
 * a real pixel display without shipping a bitmap font.
 */

export const OLED = { width: 128, height: 54 } as const

const FONT = '-apple-system, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Microsoft YaHei", sans-serif'
const LIT: readonly [number, number, number] = [205, 255, 236]
const DIM: readonly [number, number, number] = [92, 132, 118]

export type OledScreen =
  | { kind: 'idle'; message: string; cursor: boolean }
  | { kind: 'chord'; symbol: string; notes: string; dim: boolean }
  | { kind: 'interval'; name: string; notes: string; dim: boolean }
  | { kind: 'note'; name: string; frequency: string; dim: boolean }
  | { kind: 'cluster'; notes: string; dim: boolean }
  | { kind: 'popup'; title: string; value: string; meter?: { value: number; steps?: number } }

function fit(context: CanvasRenderingContext2D, text: string, weight: number, size: number, maxWidth: number) {
  let current = size
  context.font = `${weight} ${current}px ${FONT}`
  while (current > 9 && context.measureText(text).width > maxWidth) {
    current -= 1
    context.font = `${weight} ${current}px ${FONT}`
  }
}

function centered(context: CanvasRenderingContext2D, text: string, y: number, weight: number, size: number) {
  fit(context, text, weight, size, OLED.width - 8)
  context.fillText(text, OLED.width / 2, y)
}

export function drawOled(context: CanvasRenderingContext2D, screen: OledScreen) {
  const { width, height } = OLED
  context.fillStyle = '#000'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#fff'
  context.strokeStyle = '#fff'
  context.textAlign = 'center'
  context.textBaseline = 'alphabetic'

  switch (screen.kind) {
    case 'idle': {
      centered(context, screen.message, 33, 600, 14)
      if (screen.cursor) {
        const textWidth = context.measureText(screen.message).width
        context.fillRect(width / 2 + textWidth / 2 + 3, 22, 2, 12)
      }
      break
    }
    case 'chord':
      centered(context, screen.notes, 12, 500, 10)
      centered(context, screen.symbol, 44, 700, 26)
      break
    case 'interval':
      centered(context, screen.notes, 12, 500, 10)
      centered(context, screen.name, 38, 700, 17)
      break
    case 'note':
      centered(context, screen.name, 34, 700, 26)
      centered(context, screen.frequency, 50, 500, 10)
      break
    case 'cluster':
      centered(context, screen.notes, 32, 600, 13)
      break
    case 'popup': {
      context.textAlign = 'left'
      fit(context, screen.title, 600, 10, width - 8)
      context.fillText(screen.title, 4, 12)
      context.fillRect(4, 15, width - 8, 1)
      context.textAlign = 'center'
      centered(context, screen.value, screen.meter ? 35 : 40, 700, 17)
      const meter = screen.meter
      if (meter?.steps) {
        const gap = 3
        const size = 8
        const total = meter.steps * size + (meter.steps - 1) * gap
        for (let step = 0; step < meter.steps; step += 1) {
          const x = width / 2 - total / 2 + step * (size + gap)
          if (step === Math.round(meter.value * (meter.steps - 1))) context.fillRect(x, 42, size, 7)
          else context.strokeRect(x + 0.5, 42.5, size - 1, 6)
        }
      } else if (meter) {
        context.strokeRect(14.5, 42.5, width - 29, 7)
        context.fillRect(16, 44, Math.round((width - 32) * meter.value), 4)
      }
      break
    }
  }

  const dim = 'dim' in screen && screen.dim
  const [r, g, b] = dim ? DIM : LIT
  const image = context.getImageData(0, 0, width, height)
  const pixels = image.data
  for (let index = 0; index < pixels.length; index += 4) {
    const on = pixels[index] > 118
    pixels[index] = on ? r : 0
    pixels[index + 1] = on ? g : 0
    pixels[index + 2] = on ? b : 0
    pixels[index + 3] = 255
  }
  context.putImageData(image, 0, 0)
}
