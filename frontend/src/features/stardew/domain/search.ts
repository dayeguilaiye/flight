import { itemKey, type Bundle, type BundleItem, type Room } from '../data/catalog'
import pinyinJson from '../data/pinyin.json'
import { bundleProgress, isGoldPayment } from './bundles'

/** Anything searched by name: `chars` is the folded name, one entry per character. */
export type Matchable = {
  chars: readonly string[]
  /** Toneless syllables aligned with `chars`, "" for non-Chinese characters; undefined if the data has none. */
  pinyin: readonly string[] | undefined
}

/** One searchable bundle item. `chars` is the folded `item.name`. */
export type SearchEntry = Matchable & {
  room: Room
  bundle: Bundle
  item: BundleItem
  key: string
  order: number
}

/** Where and how well a name matched; lower ranks are better. */
export type NameMatch = {
  /** Indexes into the name's characters to highlight. */
  highlight: number[]
  rank: number
}

/** A normalised query, read once and matched against many names. */
export type Query = {
  /** Empty means nothing to search for. */
  text: string
  chars: string[]
  /** Pure a–z, so it is read as pinyin. */
  latin: boolean
  hasChinese: boolean
}

export type SearchHit = NameMatch & { entry: SearchEntry }

export type SearchResult = {
  /** The normalised query; empty means nothing to search for. */
  query: string
  /** The query is pure a–z, so it was read as pinyin. */
  latin: boolean
  matches: SearchHit[]
  related: SearchEntry[]
  suggestions: SearchEntry[]
}

const pinyinData: Record<string, readonly string[] | undefined> = pinyinJson

const han = /\p{Script=Han}/u

/** Lowercases and turns full-width latin into half-width, one character in, one character out. */
function foldChar(char: string): string {
  const code = char.codePointAt(0) ?? 0
  const half = code >= 0xff01 && code <= 0xff5e ? String.fromCodePoint(code - 0xfee0) : char
  return half.toLowerCase()
}

function fold(text: string): string[] {
  return Array.from(text, foldChar)
}

/** Pinyin IMEs show the latin being composed as "nan gua" or "nan'gua", so spaces and apostrophes go. */
export function normalizeQuery(raw: string): string {
  return fold(raw.trim())
    .join('')
    .replace(/[\s'’]/g, '')
}

/** Readies a name for matching. */
export function toMatchable(name: string): Matchable {
  return { chars: fold(name), pinyin: pinyinData[name] }
}

/** Whether the pinyin data covers a name. */
export function hasPinyin(name: string): boolean {
  return pinyinData[name] !== undefined
}

export function readQuery(raw: string): Query {
  const text = normalizeQuery(raw)
  return { text, chars: Array.from(text), latin: /^[a-z]+$/.test(text), hasChinese: han.test(text) }
}

/** Every bundle item except the vault's gold, in catalog order. */
export function buildSearchIndex(rooms: readonly Room[]): SearchEntry[] {
  const entries: SearchEntry[] = []
  for (const room of rooms) {
    for (const bundle of room.bundles) {
      for (const item of bundle.items) {
        if (isGoldPayment(item)) continue
        entries.push({ room, bundle, item, key: itemKey(room, bundle, item), order: entries.length, ...toMatchable(item.name) })
      }
    }
  }
  return entries
}

/** Not collected, and its bundle is not complete yet. */
export function isStillNeeded(entry: SearchEntry, collected: ReadonlySet<string>): boolean {
  return !collected.has(entry.key) && !bundleProgress(entry.room, entry.bundle, collected).complete
}

const rank = { exact: 0, prefix: 1, contains: 2, pinyin: 3, subsequence: 7 } as const

type PinyinMatch = { start: number; initialsOnly: boolean; consumed: number[] }

/** People type ü as v or as u. */
function syllableVariants(syllable: string): string[] {
  return syllable.includes('v') ? [syllable, syllable.replace(/v/g, 'u')] : [syllable]
}

/**
 * Matches the query against a run of consecutive characters. Each character takes its full
 * syllable or its first letter; the last one may take any prefix of its syllable.
 */
function matchPinyinFrom(pinyin: readonly string[], query: string, start: number): PinyinMatch | null {
  let best: PinyinMatch | null = null
  const consider = (candidate: PinyinMatch) => {
    if (!best || (best.initialsOnly && !candidate.initialsOnly)) best = candidate
  }
  const walk = (pos: number, index: number, consumed: number[], initialsOnly: boolean) => {
    if (index >= pinyin.length) return
    const syllable = pinyin[index]
    // Brackets and other non-Chinese characters inside a name are stepped over.
    if (!syllable) {
      if (consumed.length > 0) walk(pos, index + 1, consumed, initialsOnly)
      return
    }
    const rest = query.slice(pos)
    const here = [...consumed, index]
    for (const variant of syllableVariants(syllable)) {
      if (variant.startsWith(rest)) consider({ start, initialsOnly: initialsOnly && rest.length === 1, consumed: here })
      if (rest.length > variant.length && rest.startsWith(variant)) walk(pos + variant.length, index + 1, here, false)
      if (rest.length > 1 && rest[0] === variant[0]) walk(pos + 1, index + 1, here, initialsOnly)
    }
  }
  walk(0, start, [], true)
  return best
}

function matchPinyin(pinyin: readonly string[], query: string): PinyinMatch | null {
  for (let start = 0; start < pinyin.length; start += 1) {
    const found = matchPinyinFrom(pinyin, query, start)
    if (found) return found
  }
  return null
}

function subsequence(chars: readonly string[], query: readonly string[]): number[] | null {
  const indexes: number[] = []
  let next = 0
  for (const char of query) {
    while (next < chars.length && chars[next] !== char) next += 1
    if (next >= chars.length) return null
    indexes.push(next)
    next += 1
  }
  return indexes
}

function range(from: number, length: number): number[] {
  return Array.from({ length }, (_, offset) => from + offset)
}

/**
 * Matches a name: exact, prefix, contains, then pinyin (full syllables, initials, a trailing
 * partial syllable), then the query's characters in order for queries of two or more.
 */
export function matchName(entry: Matchable, query: Query): NameMatch | null {
  const name = entry.chars.join('')
  if (name === query.text) return { rank: rank.exact, highlight: range(0, entry.chars.length) }
  // Folding keeps one character per character, so a code-unit offset maps back through the prefix's length.
  const at = name.indexOf(query.text)
  if (at === 0) return { rank: rank.prefix, highlight: range(0, query.chars.length) }
  if (at > 0) return { rank: rank.contains, highlight: range(Array.from(name.slice(0, at)).length, query.chars.length) }
  if (query.latin && entry.pinyin) {
    const found = matchPinyin(entry.pinyin, query.text)
    if (found) return { rank: rank.pinyin + (found.start === 0 ? 0 : 2) + (found.initialsOnly ? 1 : 0), highlight: found.consumed }
  }
  if (query.chars.length >= 2) {
    const indexes = subsequence(entry.chars, query.chars)
    if (indexes) return { rank: rank.subsequence, highlight: indexes }
  }
  return null
}

/**
 * How many different Chinese characters of the query a name shares, for "similar names"
 * when nothing matches. One shared character is noise (钻石 would suggest 石头), so a
 * suggestion needs at least `suggestionOverlap`.
 */
export function sharedCharacters(entry: Matchable, query: Query): number {
  const wanted = new Set(query.chars.filter((char) => han.test(char)))
  return new Set(entry.chars.filter((char) => wanted.has(char))).size
}

export const suggestionOverlap = 2

function byNeedThenOrder(collected: ReadonlySet<string>) {
  return (a: SearchEntry, b: SearchEntry) => Number(isStillNeeded(b, collected)) - Number(isStillNeeded(a, collected)) || a.order - b.order
}

/** Searches item names first, then bundle, room and source text; suggests near names when nothing matches. */
export function searchBundles(index: readonly SearchEntry[], raw: string, collected: ReadonlySet<string>): SearchResult {
  const parsed = readQuery(raw)
  const { text: query, latin, hasChinese } = parsed
  if (!query) return { query, latin, matches: [], related: [], suggestions: [] }
  const order = byNeedThenOrder(collected)

  const matches: SearchHit[] = []
  for (const entry of index) {
    const hit = matchName(entry, parsed)
    if (hit) matches.push({ entry, ...hit })
  }
  matches.sort((a, b) => a.rank - b.rank || order(a.entry, b.entry))

  const matched = new Set(matches.map((hit) => hit.entry.key))

  let suggestions: SearchEntry[] = []
  if (matches.length === 0 && hasChinese) {
    // A near name blurs the "not needed" answer unless it really is near.
    const overlap = (entry: SearchEntry) => sharedCharacters(entry, parsed)
    suggestions = index
      .filter((entry) => overlap(entry) >= suggestionOverlap)
      .sort((a, b) => overlap(b) - overlap(a) || order(a, b))
      .slice(0, 5)
  }

  let related: SearchEntry[] = []
  if (!latin && hasChinese) {
    const shown = new Set([...matched, ...suggestions.map((entry) => entry.key)])
    const mentions = (text: string) => normalizeQuery(text).includes(query)
    related = index.filter((entry) => !shown.has(entry.key) && (mentions(entry.bundle.name) || mentions(entry.room.name) || mentions(entry.item.source))).sort(order)
  }

  return { query, latin, matches, related, suggestions }
}
