import type { NotebookText } from '../../../content/notebookPages'
import { palette } from '../../palette'
import { graphite, ink, red, Sheet, type Pen, type Stroke } from './handwriting'
import { NOTEBOOK_STICKER, PAGE_HEIGHT, PAGE_WIDTH } from './notebookGeometry'

export type PageId = 'insideCover' | 'contents' | 'gormPaths' | 'gormExperiments' | 'blank'
export type PageSpec = { id: PageId; number: number }

const W = PAGE_WIDTH * 1000
const H = PAGE_HEIGHT * 1000
const DOT_PITCH = 5

const inkPen = (size: number): Pen => ({ color: ink, size })
const redPen = (size: number): Pen => ({ color: red, size })
const pencilPen = (size: number): Pen => ({ color: graphite, size })
const inkLine: Stroke = { color: ink, width: 0.42 }
const redLine: Stroke = { color: red, width: 0.5 }
const pencilLine: Stroke = { color: graphite, width: 0.34 }

/** The contents entry for the GORM spread, in page millimeters; tapping it turns there. */
export const CONTENTS_LINK = { x: 14, y: 39, width: 122, height: 13 }

/** Left pages have the spine on their right edge. */
const isLeft = (spec: PageSpec) => spec.number % 2 === 0

function paper(sheet: Sheet, spec: PageSpec) {
  const { context, scale } = sheet
  const left = isLeft(spec)
  context.fillStyle = spec.id === 'insideCover' ? '#eadfca' : palette.paper
  context.fillRect(0, 0, W * scale, H * scale)

  if (spec.id !== 'insideCover') {
    context.fillStyle = 'rgba(78, 68, 54, 0.3)'
    const radius = 0.24 * scale
    for (let y = DOT_PITCH * 2; y < H - DOT_PITCH; y += DOT_PITCH) {
      for (let x = DOT_PITCH * 1.6; x < W - DOT_PITCH; x += DOT_PITCH) {
        context.beginPath()
        context.arc(x * scale, y * scale, radius, 0, Math.PI * 2)
        context.fill()
      }
    }
  }

  // The page bends down into the gutter; bake that shade in so it reads from afar.
  const spineX = left ? W : 0
  const gutter = context.createLinearGradient(spineX * scale, 0, (left ? W - 16 : 16) * scale, 0)
  gutter.addColorStop(0, 'rgba(92, 70, 44, 0.22)')
  gutter.addColorStop(0.35, 'rgba(92, 70, 44, 0.07)')
  gutter.addColorStop(1, 'rgba(92, 70, 44, 0)')
  context.fillStyle = gutter
  context.fillRect(0, 0, W * scale, H * scale)

  if (spec.number > 0) {
    const label = String(spec.number)
    const pen = pencilPen(3.6)
    sheet.write(label, left ? 10 : W - 10 - sheet.measure(label, pen), H - 7, pen)
  }
}

function insideCover(sheet: Sheet, text: NotebookText) {
  const { cover } = text
  const x = 30
  const y = 62
  const width = W - 60
  sheet.box(x, y, width, 52, { color: red, width: 0.55 })
  sheet.box(x + 2.2, y + 2.2, width - 4.4, 52 - 4.4, { color: red, width: 0.3 })
  const centered = (value: string, baseline: number, pen: Pen) => sheet.write(value, W / 2 - sheet.measure(value, pen) / 2, baseline, pen)
  centered(cover.belongsTo, y + 14, inkPen(4.2))
  centered(cover.owner, y + 31, inkPen(11))
  centered(cover.subtitle, y + 43, pencilPen(3.8))
  centered(cover.returnNote, y + 78, pencilPen(3.8))
}

function title(sheet: Sheet, value: string, x: number, y: number, size: number) {
  const pen = inkPen(size)
  const end = sheet.write(value, x, y, pen)
  sheet.underline(x - 1, end + 1, y + size * 0.34, redLine)
  return end
}

function contents(sheet: Sheet, text: NotebookText) {
  title(sheet, text.contents.title, 18, 29, 8)
  text.contents.entries.forEach((entry, index) => {
    const y = CONTENTS_LINK.y + 9 + index * 12
    const end = sheet.write(entry.title, 18, y, inkPen(5))
    const page = String(entry.page)
    const pen = inkPen(5)
    const pageX = W - 16 - sheet.measure(page, pen)
    sheet.write(page, pageX, y, pen)
    for (let x = end + 3; x < pageX - 2.5; x += 2.2) sheet.line([[x, y - 0.5], [x + 0.25, y - 0.5]], { color: graphite, width: 0.42 }, 0.02)
  })

  // A pencil sketch of the Flight paper plane and its looping trail.
  const trail: Array<[number, number]> = []
  for (let t = 0; t <= 1.001; t += 0.025) {
    const angle = t * Math.PI * 2.2
    trail.push([34 + t * 62 + Math.sin(angle) * 10, 166 - t * 34 - Math.cos(angle) * 8 + 8])
  }
  for (let index = 0; index < trail.length - 1; index += 2) sheet.line([trail[index], trail[index + 1]], pencilLine, 0.05)
  const [px, py] = [104, 124]
  sheet.line([[px - 12, py + 8], [px + 8, py - 6], [px - 6, py + 12], [px - 12, py + 8]], pencilLine, 0.1)
  sheet.line([[px + 8, py - 6], [px - 4, py + 5], [px - 6, py + 12]], pencilLine, 0.1)
}

function gormPaths(sheet: Sheet, text: NotebookText) {
  const { gorm } = text
  const date = pencilPen(3.6)
  sheet.write(gorm.date, W - 16 - sheet.measure(gorm.date, date), 17, date)
  title(sheet, gorm.title, 14, 31, 8.6)
  sheet.write(gorm.subtitle, 14, 43, inkPen(4.6))
  sheet.write(gorm.question, 14, 56, redPen(4.2), { slant: -0.03 })

  const columns = [
    { x: 14, tag: 'GORM', steps: gorm.gormSteps },
    { x: 80, tag: 'sqlc', steps: gorm.sqlcSteps },
  ]
  for (const column of columns) {
    const tag = redPen(4.4)
    sheet.write(column.tag, column.x + 23 - sheet.measure(column.tag, tag) / 2, 67, tag)
    column.steps.forEach((step, index) => {
      const top = 72 + index * 27
      sheet.box(column.x, top, 46, 13, inkLine)
      const pen = inkPen(4.1)
      sheet.write(step, column.x + 23 - sheet.measure(step, pen) / 2, top + 8.6, pen)
      if (index === 0) sheet.arrow([column.x + 23, top + 14.5], [column.x + 23, top + 25], inkLine)
    })
  }
  sheet.arrow([37, 113], [62, 129], inkLine, -0.12)
  sheet.arrow([103, 113], [78, 129], inkLine, 0.12)
  sheet.cylinder(70, 132, 26, 16, inkLine)
  const db = inkPen(3.8)
  sheet.write(gorm.database, 70 - sheet.measure(gorm.database, db) / 2, 158.5, db)

  sheet.box(14, 165, W - 30, 25, pencilLine)
  sheet.write(gorm.homeworkTitle, 19, 174, redPen(4))
  sheet.write(gorm.homework, 19, 184.5, inkPen(4))
}

function gormExperiments(sheet: Sheet, text: NotebookText, sticker: HTMLImageElement | null) {
  const { experiments } = text
  title(sheet, experiments.title, 18, 31, 8)
  experiments.items.forEach((item, index) => {
    const y = 64 + index * 21
    sheet.box(18, y - 4.4, 4.6, 4.6, inkLine)
    sheet.check(18.4, y - 2.6, 5.4, redLine)
    sheet.write(item.name, 26.5, y, inkPen(5))
    const note = item.note
    const pen = inkPen(3.7)
    const highlight = note.match(/65,?535/)
    if (highlight?.index === undefined) {
      sheet.write(note, 26.5, y + 8, { ...pen, color: '#3d4659' })
    } else {
      const before = note.slice(0, highlight.index)
      let x = sheet.write(before, 26.5, y + 8, { ...pen, color: '#3d4659' })
      x = sheet.write(highlight[0], x, y + 8, { ...pen, color: '#3d4659' }, { highlight: true })
      sheet.write(note.slice(highlight.index + highlight[0].length), x, y + 8, { ...pen, color: '#3d4659' })
    }
  })
  const conclusion = redPen(4.4)
  sheet.arrow([18, 175.5], [26, 175.5], redLine)
  sheet.write(experiments.conclusion, 29, 177, conclusion, { slant: -0.02 })

  if (sticker) {
    const { context, scale } = sheet
    const size = NOTEBOOK_STICKER.size * 1000 * scale
    context.save()
    context.translate(NOTEBOOK_STICKER.u * 1000 * scale, (NOTEBOOK_STICKER.v * 1000 + H / 2) * scale)
    context.rotate(-NOTEBOOK_STICKER.spin)
    context.drawImage(sticker, -size / 2, -size / 2, size, size)
    context.restore()
  }
}

/**
 * Draws one page at `width` pixels. `sticker` paints the Flight sticker into the
 * GORM page, for while the real 3D sticker is hidden by a turning page.
 */
export function drawPage(canvas: HTMLCanvasElement, spec: PageSpec, text: NotebookText, width: number, sticker: HTMLImageElement | null = null) {
  const scale = width / W
  canvas.width = width
  canvas.height = Math.round(H * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  const sheet = new Sheet(context, scale, spec.number * 7919 + 17)
  paper(sheet, spec)
  if (spec.id === 'insideCover') insideCover(sheet, text)
  else if (spec.id === 'contents') contents(sheet, text)
  else if (spec.id === 'gormPaths') gormPaths(sheet, text)
  else if (spec.id === 'gormExperiments') gormExperiments(sheet, text, sticker)
}
