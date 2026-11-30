/**
 * Pixel-art sprites drawn as character maps. Each character is one pixel and
 * maps to a palette colour; `.` is transparent. Rows of one sprite must have
 * equal width (enforced by sprites.test.ts).
 */
export type Sprite = {
  rows: ReadonlyArray<string>
  palette: Readonly<Record<string, string>>
}

type Run = { x: number; y: number; width: number; color: string }

/** Merges horizontal runs of equal colour so each sprite draws as few rects. */
export function spriteRuns(sprite: Sprite): Run[] {
  const runs: Run[] = []
  sprite.rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const key = row[x]
      const color = sprite.palette[key]
      let end = x + 1
      while (end < row.length && row[end] === key) end += 1
      if (color) runs.push({ x, y, width: end - x, color })
      x = end
    }
  })
  return runs
}
