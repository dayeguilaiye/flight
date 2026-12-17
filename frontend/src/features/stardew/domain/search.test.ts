import { describe, expect, it } from 'vitest'
import { rooms } from '../data/catalog'
import pinyinJson from '../data/pinyin.json'
import { buildSearchIndex, normalizeQuery, searchBundles, type SearchEntry } from './search'

const index = buildSearchIndex(rooms)
const none = new Set<string>()

function names(query: string, collected: ReadonlySet<string> = none) {
  return searchBundles(index, query, collected).matches.map((hit) => hit.entry.item.name)
}

function hit(query: string, name: string) {
  return searchBundles(index, query, none).matches.find((candidate) => candidate.entry.item.name === name)
}

describe('bundle search', () => {
  it('indexes every item but the vault gold, with pinyin for each name', () => {
    expect(index).toHaveLength(131)
    expect(index.some((entry) => entry.room.id === 'vault')).toBe(false)
    expect(names('金锭')).toEqual(['金锭'])
    const data: Record<string, readonly string[] | undefined> = pinyinJson
    for (const entry of index) {
      expect(data[entry.item.name], entry.item.name).toHaveLength(Array.from(entry.item.name).length)
      expect(entry.pinyin).toBe(data[entry.item.name])
    }
  })

  it('normalises what a pinyin keyboard shows while composing', () => {
    expect(normalizeQuery("  Nan gua ")).toBe('nangua')
    expect(normalizeQuery("nan'gua")).toBe('nangua')
    expect(normalizeQuery('ｎａｎ　ｇｕａ')).toBe('nangua')
    expect(names("nan'gua")).toEqual(['南瓜', '南瓜'])
    expect(names('nan gua')).toEqual(['南瓜', '南瓜'])
  })

  it('ranks exact, prefix, contains and subsequence name matches', () => {
    expect(hit('南瓜', '南瓜')).toMatchObject({ rank: 0, highlight: [0, 1] })
    expect(hit('大鸡', '大鸡蛋（白色）')).toMatchObject({ rank: 1, highlight: [0, 1] })
    expect(hit('鸡蛋', '煎鸡蛋')).toMatchObject({ rank: 2, highlight: [1, 2] })
    expect(hit('红卷心', '红叶卷心菜')).toMatchObject({ rank: 7, highlight: [0, 2, 3] })
    // A prefix beats a name that merely contains the query.
    expect(names('鱼')[0]).toBe('鱼籽酱')
    // A single character never matches as a subsequence of something else.
    expect(hit('卷', '红叶卷心菜')?.rank).toBe(2)
  })

  it('matches full pinyin, initials and a trailing partial syllable', () => {
    for (const query of ['nangua', 'ng', 'nang', 'ngua', 'gua', 'nan', 'na']) {
      expect(names(query), query).toContain('南瓜')
    }
    expect(hit('ng', '南瓜')?.highlight).toEqual([0, 1])
    expect(hit('gua', '南瓜')?.highlight).toEqual([1])
    expect(names('nb')).not.toContain('南瓜')
    // The bracket inside a name is stepped over.
    expect(hit('djdbs', '大鸡蛋（白色）')?.highlight).toEqual([0, 1, 2, 4, 5])
  })

  it('prefers pinyin that starts the name, and whole syllables over initials', () => {
    expect(hit('nangua', '南瓜')?.rank).toBe(3)
    expect(hit('ng', '南瓜')?.rank).toBe(4)
    expect(hit('gua', '南瓜')?.rank).toBe(5)
    expect(hit('g', '南瓜')?.rank).toBe(6)
    const yu = searchBundles(index, 'yu', none).matches
    expect(yu[0].entry.item.name).toBe('玉米')
    expect(yu.findIndex((entry) => entry.entry.item.name === '太阳鱼')).toBeGreaterThan(yu.findIndex((entry) => entry.entry.item.name === '鱼籽酱'))
  })

  it('accepts u where the data spells ü as v', () => {
    const [sample] = index
    const green: SearchEntry = { ...sample, key: 'test/green', item: { ...sample.item, name: '绿色' }, chars: ['绿', '色'], pinyin: ['lv', 'se'] }
    expect(searchBundles([green], 'lvse', none).matches).toHaveLength(1)
    expect(searchBundles([green], 'luse', none).matches).toHaveLength(1)
    expect(searchBundles([green], 'ls', none).matches).toHaveLength(1)
  })

  it('lists items still needed before collected ones and those in finished bundles', () => {
    const collected = new Set(['pantry/fall-crops/pumpkin'])
    const hits = searchBundles(index, '南瓜', collected).matches
    expect(hits.map((entry) => entry.entry.key)).toEqual(['pantry/quality-crops/pumpkin', 'pantry/fall-crops/pumpkin'])
  })

  it('reads a pure a–z query as pinyin only', () => {
    const result = searchBundles(index, 'zzz', none)
    expect(result).toMatchObject({ latin: true, matches: [], related: [], suggestions: [] })
    expect(searchBundles(index, '', none).query).toBe('')
  })

  it('lists items whose bundle, room or source mentions the query', () => {
    const beach = searchBundles(index, '海滩', none)
    expect(beach.matches).toEqual([])
    expect(beach.related.map((entry) => entry.item.name)).toEqual(expect.arrayContaining(['沙丁鱼', '金枪鱼']))
    // Names that match are not repeated among the related items.
    const egg = searchBundles(index, '鸡', none)
    expect(egg.related.some((entry) => entry.item.name.includes('鸡'))).toBe(false)
    expect(searchBundles(index, '鱼缸', none).related.map((entry) => entry.item.name)).toContain('螃蟹')
  })

  it('suggests names that share characters when nothing matches', () => {
    expect(searchBundles(index, '黑莓果酱', none).suggestions.map((entry) => entry.item.name)).toEqual(expect.arrayContaining(['黑莓', '果酱']))
    const typo = searchBundles(index, '黄水先', none)
    expect(typo.matches).toEqual([])
    expect(typo.suggestions.map((entry) => entry.item.name)).toEqual(['黄水仙'])
    // One shared character is not a near name: it would blur the "not needed" answer.
    expect(searchBundles(index, '钻石', none).suggestions).toEqual([])
    expect(searchBundles(index, '白菜', none).suggestions).toEqual([])
    expect(searchBundles(index, '黑莓果酱', none).suggestions.length).toBeLessThanOrEqual(5)
    expect(searchBundles(index, '猪肉', none).suggestions).toEqual([])
  })
})
