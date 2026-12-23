import type { Day, DayMap, MapLeg } from '../types'

export type EntryBrief = { title: string; detail?: string }

/** What a map point's callout says about the stop, free block or free item with this id. */
export function describeEntry(day: Day, id: string): EntryBrief | undefined {
  for (const entry of day.entries) {
    if (entry.kind === 'stop') {
      if (entry.id !== id) continue
      const time = entry.until ? `${entry.time}–${entry.until}` : entry.time
      return { title: entry.title, detail: entry.summary ? `${time} · ${entry.summary}` : time }
    }
    if (entry.id === id) return { title: entry.title, detail: `${entry.start}–${entry.end}` }
    const item = entry.items.find((candidate) => candidate.id === id)
    if (item) return { title: item.title, detail: item.summary }
  }
  return undefined
}

/** The current entry, plus its items when it is a free block: any of them may be what is happening now. */
export function currentIds(day: Day, currentId: string | undefined): ReadonlySet<string> {
  const entry = day.entries.find((candidate) => candidate.id === currentId)
  if (!entry) return new Set()
  return new Set([entry.id, ...(entry.kind === 'free' ? entry.items.map((item) => item.id) : [])])
}

/** The kinds of move the day's map draws, for its legend. */
export function legModes({ whole, close }: DayMap): ReadonlySet<MapLeg['mode']> {
  const views = close ? [whole, close] : [whole]
  return new Set(views.flatMap((view) => view.legs.map((leg) => leg.mode)))
}

/** Estimated, because SVG text can only be measured after it is drawn. */
export function textWidth(text: string, fontSize: number): number {
  let width = 0
  for (const char of text) width += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(char) ? 1 : 0.56
  return width * fontSize
}
