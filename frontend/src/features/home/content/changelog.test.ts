import { describe, expect, it } from 'vitest'
import { changelog } from './changelog'
import { works } from './works'

describe('changelog', () => {
  it('lists every work going live, newest first', () => {
    expect(changelog).toHaveLength(works.length)
    expect(changelog.map((entry) => entry.date)).toEqual([...works.map((work) => work.launchedOn)].sort().reverse())
    for (const entry of changelog) expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
