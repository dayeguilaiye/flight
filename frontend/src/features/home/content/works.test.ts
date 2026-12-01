import { describe, expect, it } from 'vitest'
import { translate } from '../../../shared/i18n/resources'
import { focusableIds } from '../domain/look'
import { workOnObject, works } from './works'

describe('works registry', () => {
  it.each(focusableIds)('places exactly one work on %s and returns it from the lookup', (object) => {
    const attached = works.filter((work) => work.object === object)

    expect(attached).toHaveLength(1)
    expect(workOnObject(object)).toBe(attached[0])
  })

  it('gives every work a unique id and path', () => {
    expect(new Set(works.map((work) => work.id)).size).toBe(works.length)
    expect(new Set(works.map((work) => work.path)).size).toBe(works.length)
  })

  it.each(works)('gives $id an absolute application path', (work) => {
    expect(work.path).toMatch(/^\/(?!\/)/)
  })

  it.each(works)('gives $id a solid surface color for the veil over the cut', (work) => {
    expect(work.surface).toMatch(/^#[0-9a-f]{6}$/)
  })

  describe.each(['zh-CN', 'en'] as const)('%s copy', (locale) => {
    it.each(works)('resolves the title and description of $id', (work) => {
      for (const key of [work.titleKey, work.descriptionKey]) {
        const copy = translate(locale, key)

        expect(copy.trim()).not.toBe('')
        expect(copy).not.toBe(key)
      }
    })
  })
})
