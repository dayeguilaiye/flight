import { describe, expect, it } from 'vitest'
import type { Sprite } from '../../../shared/pixel/sprite'
import { heroDuck, heroFall, heroHurt, heroJump, heroRun, heroStand } from '../../../shared/pixel/sprites'
import * as sprites from './sprites'

const { gameColors, smallFont, bigFont, ...art } = sprites

const sizes: Record<keyof typeof art, ReadonlyArray<readonly [number, number]>> = {
  dumbbell: [[12, 7]],
  kettlebell: [[10, 12]],
  pullUpBar: [[22, 4]],
  chainLink: [[3, 4]],
  coin: [[8, 8], [8, 8], [8, 8], [8, 8]],
  heartFull: [[7, 6]],
  heartEmpty: [[7, 6]],
  crown: [[7, 5]],
  iceCreamMini: [[6, 8]],
  sausageMini: [[6, 8]],
  buttonA: [[9, 9]],
  pauseGlyph: [[7, 7]],
  clouds: [[16, 6], [24, 8]],
  hills: [[64, 16]],
  ground: [[16, 12]],
  bootPlane: [[15, 11]],
  bootWordmark: [[28, 9]],
  titleZh: [[50, 20]],
  titleEn: [[80, 28]],
}

function allSprites(): Array<[string, Sprite]> {
  const entries: Array<[string, Sprite]> = []
  for (const [name, value] of Object.entries(art)) {
    if ('rows' in value) entries.push([name, value])
    else value.forEach((sprite, index) => entries.push([`${name}[${index}]`, sprite]))
  }
  return entries
}

describe('game sprites', () => {
  it.each(allSprites())('%s has rectangular rows and palette coverage', (_name, sprite) => {
    expect(sprite.rows.length).toBeGreaterThan(0)
    expect(sprite.rows[0].length).toBeGreaterThan(0)
    expect(sprite.rows.join('')).toMatch(/[^.]/)
    for (const row of sprite.rows) {
      expect(row).toHaveLength(sprite.rows[0].length)
      for (const pixel of row) {
        if (pixel !== '.') expect(sprite.palette[pixel]).toMatch(/^#[\da-f]{6}$/i)
      }
    }
  })

  it('keeps every sprite and animation at its declared size and frame count', () => {
    for (const name of Object.keys(art) as Array<keyof typeof art>) {
      const value = art[name]
      const frames = 'rows' in value ? [value] : value
      expect(frames, name).toHaveLength(sizes[name].length)
      frames.forEach((sprite, index) => {
        const [width, height] = sizes[name][index]
        expect(sprite.rows, name).toHaveLength(height)
        for (const row of sprite.rows) expect(row, name).toHaveLength(width)
      })
    }
  })

  it('fits both title treatments inside the title area', () => {
    for (const title of [art.titleZh, art.titleEn]) {
      expect(title.rows[0].length).toBeLessThanOrEqual(96)
      expect(title.rows.length).toBeLessThanOrEqual(28)
      for (const key of ['c', 'o', 't']) expect(title.rows.join('')).toContain(key)
    }
  })

  it('joins hill and ground tiles without a seam and links the hanging chains', () => {
    for (const tile of [art.hills, art.ground]) {
      for (const row of tile.rows) expect(row[0]).toBe(row.at(-1))
    }
    const linkMask = art.chainLink.rows.map((row) => row.replace(/[^.]/g, '#'))
    expect(linkMask[0]).toBe(linkMask.at(-1))
  })

  it('gives the coin four distinct faces', () => {
    expect(new Set(art.coin.map((frame) => frame.rows.join('\n'))).size).toBe(4)
  })

  it('provides opaque rectangle colours for the LCD renderer', () => {
    for (const color of Object.values(gameColors)) expect(color).toMatch(/^#[\da-f]{6}$/i)
  })
})

describe('runner hero frames', () => {
  const frames: Array<[string, Sprite, number, number]> = [
    ...heroRun.map((sprite, index): [string, Sprite, number, number] => [`heroRun[${index}]`, sprite, 14, 16]),
    ['heroJump', heroJump, 14, 16],
    ['heroFall', heroFall, 14, 16],
    ['heroDuck', heroDuck, 16, 10],
    ['heroHurt', heroHurt, 14, 16],
  ]

  it.each(frames)('%s keeps its size, foot anchor and gym identity', (_name, sprite, width, height) => {
    expect(sprite.rows).toHaveLength(height)
    for (const row of sprite.rows) {
      expect(row).toHaveLength(width)
      expect(row).toMatch(/^[.hbsortTp]+$/)
    }
    expect(sprite.rows.at(-1)).toMatch(/^[.o]*o[.o]*$/)
    expect(sprite.palette).toBe(heroStand.palette)
  })

  it('has four distinct poses with a one-pixel bob on passing frames', () => {
    expect(heroRun).toHaveLength(4)
    expect(new Set(heroRun.map((frame) => frame.rows.join('\n'))).size).toBe(4)
    expect(heroRun.map((frame) => frame.rows.findIndex((row) => row.includes('h')))).toEqual([1, 0, 1, 0])
  })
})

describe.each([
  ['smallFont', smallFont, 3, 5, '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZm/+!:·'],
  ['bigFont', bigFont, 5, 7, '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZm!'],
] as const)('%s', (_name, font, width, height, characters) => {
  it('contains every required glyph at the declared size', () => {
    expect(font.width).toBe(width)
    expect(font.height).toBe(height)
    expect(Object.keys(font.glyphs).sort()).toEqual([...characters].sort())
    for (const [character, rows] of Object.entries(font.glyphs)) {
      expect(rows, character).toHaveLength(height)
      expect(rows.join(''), character).toContain('#')
      for (const row of rows) {
        expect(row, character).toHaveLength(width)
        expect(row, character).toMatch(/^[.#]+$/)
      }
    }
  })

  it('gives every character its own shape', () => {
    const shapes = Object.values(font.glyphs).map((rows) => rows.join('\n'))
    expect(new Set(shapes).size).toBe(shapes.length)
  })

  it.each([['1', '7'], ['5', 'S'], ['0', 'O'], ['8', 'B']])('separates %s from %s by at least two pixels', (a, b) => {
    const left = font.glyphs[a].join('')
    const right = font.glyphs[b].join('')
    const differences = [...left].filter((pixel, index) => pixel !== right[index]).length
    expect(differences).toBeGreaterThanOrEqual(2)
  })
})
