/**
 * Pen-and-pencil drawing on a canvas measured in millimeters. Everything is
 * jittered from a seeded random source, so a page looks hand-made but is drawn
 * the same way on every visit.
 */

export const NOTEBOOK_FONT = '"Notebook Latin", "Notebook Han", cursive'

/** The two hands differ in size: Caveat sits small in its em, Long Cang smaller still. */
const LATIN_SCALE = 1.2
const HAN_SCALE = 1.16
/** Long Cang's glyphs leave wide margins; pull them together like real handwriting. */
const HAN_TRACKING = -0.06
const HAN_RANGES = String.raw`\u2e80-\u9fff\u3000-\u303f\uff00-\uffef`
const HAN = new RegExp(`[${HAN_RANGES}]`, 'u')
const UNITS = new RegExp(`[${HAN_RANGES}]|\\s+|[^\\s${HAN_RANGES}]+`, 'gu')

export type Pen = { color: string; size: number }
export type Stroke = { color: string; width: number }

export const ink = '#25324c'
export const red = '#b4553a'
export const graphite = 'rgba(64, 60, 54, 0.62)'
export const highlighter = 'rgba(244, 207, 104, 0.5)'

export function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Point = readonly [number, number]

export class Sheet {
  readonly random: () => number

  constructor(
    readonly context: CanvasRenderingContext2D,
    /** Canvas pixels per millimeter. */
    readonly scale: number,
    seed: number,
  ) {
    this.random = seeded(seed)
  }

  private jitter(amount: number): number {
    return (this.random() - 0.5) * 2 * amount
  }

  private font(size: number, latin: boolean): string {
    return `${size * (latin ? LATIN_SCALE : HAN_SCALE) * this.scale}px ${NOTEBOOK_FONT}`
  }

  /** Splits text into Han characters, Latin words and spaces, the units that get their own jitter. */
  private units(text: string): string[] {
    return text.match(UNITS) ?? []
  }

  /** Width in millimeters of `text` written with `pen`. */
  measure(text: string, pen: Pen): number {
    const { context } = this
    let width = 0
    for (const unit of this.units(text)) {
      const latin = !HAN.test(unit)
      context.font = this.font(pen.size, latin)
      width += context.measureText(unit).width / this.scale + (latin ? 0 : pen.size * HAN_TRACKING)
    }
    return width
  }

  /** Writes text with its baseline at y; returns the x where writing stopped. */
  write(text: string, x: number, y: number, pen: Pen, options: { slant?: number; highlight?: boolean } = {}): number {
    const { context, scale } = this
    const start = x
    if (options.highlight) {
      const width = this.measure(text, pen)
      this.marker(x - 0.6, y - pen.size * 0.34, x + width + 0.6, y - pen.size * 0.3, pen.size * 0.82)
    }
    context.save()
    context.fillStyle = pen.color
    context.textBaseline = 'alphabetic'
    for (const unit of this.units(text)) {
      const latin = !HAN.test(unit)
      context.font = this.font(pen.size, latin)
      const advance = context.measureText(unit).width / scale
      if (unit.trim()) {
        const grow = 1 + this.jitter(0.035)
        context.save()
        context.globalAlpha = 0.86 + this.random() * 0.12
        context.translate(x * scale, (y + this.jitter(pen.size * 0.045)) * scale)
        context.rotate((options.slant ?? 0) + this.jitter(latin ? 0.018 : 0.035))
        context.scale(grow, grow)
        context.fillText(unit, 0, 0)
        context.restore()
      }
      x += advance + (latin ? 0 : pen.size * HAN_TRACKING)
    }
    context.restore()
    return start + (x - start)
  }

  /** A slightly wavering line through the points, like a pen dragged by hand. */
  line(points: ReadonlyArray<Point>, stroke: Stroke, wobble = 0.22): void {
    const { context, scale } = this
    const path: Point[] = []
    points.forEach(([x, y], index) => {
      if (index === 0) {
        path.push([x + this.jitter(0.2), y + this.jitter(0.2)])
        return
      }
      const [px, py] = points[index - 1]
      const length = Math.hypot(x - px, y - py)
      const steps = Math.max(1, Math.round(length / 7))
      const nx = -(y - py) / length
      const ny = (x - px) / length
      for (let step = 1; step <= steps; step += 1) {
        const t = step / steps
        const offset = step === steps ? this.jitter(0.2) : this.jitter(wobble)
        path.push([px + (x - px) * t + nx * offset, py + (y - py) * t + ny * offset])
      }
    })
    context.save()
    context.strokeStyle = stroke.color
    context.lineWidth = stroke.width * scale
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.beginPath()
    context.moveTo(path[0][0] * scale, path[0][1] * scale)
    for (let index = 1; index < path.length - 1; index += 1) {
      const [x, y] = path[index]
      const [nx, ny] = path[index + 1]
      context.quadraticCurveTo(x * scale, y * scale, ((x + nx) / 2) * scale, ((y + ny) / 2) * scale)
    }
    const [lx, ly] = path[path.length - 1]
    context.lineTo(lx * scale, ly * scale)
    context.stroke()
    context.restore()
  }

  /** A box drawn as four strokes whose ends overshoot the corners a little. */
  box(x: number, y: number, width: number, height: number, stroke: Stroke): void {
    const over = () => 0.4 + this.random() * 0.9
    this.line([[x - over(), y], [x + width + over(), y + this.jitter(0.3)]], stroke)
    this.line([[x + width, y - over()], [x + width + this.jitter(0.3), y + height + over()]], stroke)
    this.line([[x + width + over(), y + height], [x - over(), y + height + this.jitter(0.3)]], stroke)
    this.line([[x, y + height + over()], [x + this.jitter(0.3), y - over()]], stroke)
  }

  arrow(from: Point, to: Point, stroke: Stroke, bend = 0): void {
    const [fx, fy] = from
    const [tx, ty] = to
    const mx = (fx + tx) / 2 - (ty - fy) * bend
    const my = (fy + ty) / 2 + (tx - fx) * bend
    this.line([from, [mx, my], to], stroke, 0.12)
    const angle = Math.atan2(ty - my, tx - mx)
    const head = 2.4
    for (const side of [-1, 1]) {
      const a = angle + Math.PI + side * (0.45 + this.jitter(0.06))
      this.line([[tx + Math.cos(a) * head, ty + Math.sin(a) * head], to], stroke, 0.05)
    }
  }

  /** A loose wave under a word. */
  underline(x1: number, x2: number, y: number, stroke: Stroke): void {
    const points: Point[] = []
    for (let x = x1; x <= x2; x += 3) points.push([x, y + Math.sin((x - x1) * 0.9) * 0.45])
    points.push([x2 + 1.2, y - 0.6])
    this.line(points, stroke, 0.15)
  }

  check(x: number, y: number, size: number, stroke: Stroke): void {
    this.line([[x, y], [x + size * 0.32, y + size * 0.42], [x + size, y - size * 0.62]], stroke, 0.08)
  }

  /** A translucent highlighter swipe behind text. */
  marker(x1: number, y1: number, x2: number, y2: number, width: number): void {
    const { context, scale } = this
    context.save()
    context.globalCompositeOperation = 'multiply'
    context.strokeStyle = highlighter
    context.lineWidth = width * scale
    context.lineCap = 'butt'
    context.beginPath()
    context.moveTo(x1 * scale, y1 * scale)
    context.lineTo(x2 * scale, y2 * scale)
    context.stroke()
    context.restore()
  }

  /** The database cylinder everyone doodles. */
  cylinder(cx: number, top: number, width: number, height: number, stroke: Stroke): void {
    const { context, scale } = this
    const rx = width / 2
    const ry = width * 0.17
    context.save()
    context.strokeStyle = stroke.color
    context.lineWidth = stroke.width * scale
    context.lineCap = 'round'
    for (const [y, start, end] of [
      [top, 0, Math.PI * 2],
      [top + height * 0.45, 0, Math.PI],
      [top + height, 0, Math.PI],
    ] as const) {
      context.beginPath()
      context.ellipse((cx + this.jitter(0.25)) * scale, y * scale, (rx + this.jitter(0.3)) * scale, ry * scale, this.jitter(0.02), start, end)
      context.stroke()
    }
    context.restore()
    this.line([[cx - rx, top], [cx - rx, top + height]], stroke, 0.1)
    this.line([[cx + rx, top], [cx + rx, top + height]], stroke, 0.1)
  }
}
