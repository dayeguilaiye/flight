import { describe, expect, it } from 'vitest'
import glyphs from '../desk/objects/notebook/fonts/glyphs.json'
import { notebookCharacters } from './notebookPages'

describe('notebook handwriting fonts', () => {
  it('cover every character the pages write (run `pnpm fonts:notebook` after editing the text)', () => {
    const subset = new Set([...glyphs.longCang, ...glyphs.caveat])
    expect([...notebookCharacters()].filter((character) => !subset.has(character))).toEqual([])
  })
})
