import { itemKey, type Bundle, type BundleItem, type Room } from '../data/catalog'
import pinyinJson from '../data/pinyin.json'
import { bundleProgress, isGoldPayment } from './bundles'

/** One searchable bundle item. `chars` is the folded name, one entry per character of `item.name`. */
export type SearchEntry = {
  room: Room
  bundle: Bundle
  item: BundleItem
  key: string
  order: number
  chars: string[]
  /** Toneless syllables aligned with `chars`, "" for non-Chinese characters; undefined if the data has none. */
  pinyin: readonly string[] | undefined
}

export type SearchHit = {
  entry: SearchEntry
  /** Indexes into `Array.from(entry.item.name)` to highlight. */
  highlight: number[]
  rank: number
}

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

/** Every bundle item except the vault's gold, in catalog order. */
export function buildSearchIndex(rooms: readonly Room[]): SearchEntry[] {
  const entries: SearchEntry[] = []
  for (const room of rooms) {
    for (const bundle of room.bundles) {
      for (const item of bundle.items) {
        if (isGoldPayment(item)) continue
        entries.push({ room, bundle, item, key: itemKey(room, bundle, item), order: entries.length, chars: fold(item.name), pinyin: pinyinData[item.name] })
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

function matchName(entry: SearchEntry, query: string, queryChars: readonly string[], latin: boolean): Omit<SearchHit, 'entry'> | null {
  const name = entry.chars.join('')
  if (name === query) return { rank: rank.exact, highlight: range(0, entry.chars.length) }
  // Folding keeps one character per character, so a code-unit offset maps back through the prefix's length.
  const at = name.indexOf(query)
  if (at === 0) return { rank: rank.prefix, highlight: range(0, queryChars.length) }
  if (at > 0) return { rank: rank.contains, highlight: range(Array.from(name.slice(0, at)).length, queryChars.length) }
  if (latin && entry.pinyin) {
    const found = matchPinyin(entry.pinyin, query)
    if (found) return { rank: rank.pinyin + (found.start === 0 ? 0 : 2) + (found.initialsOnly ? 1 : 0), highlight: found.consumed }
  }
  if (queryChars.length >= 2) {
    const indexes = subsequence(entry.chars, queryChars)
    if (indexes) return { rank: rank.subsequence, highlight: indexes }
  }
  return null
}

function byNeedThenOrder(collected: ReadonlySet<string>) {
  return (a: SearchEntry, b: SearchEntry) => Number(isStillNeeded(b, collected)) - Number(isStillNeeded(a, collected)) || a.order - b.order
}

/** Searches item names first, then bundle, room and source text; suggests near names when nothing matches. */
export function searchBundles(index: readonly SearchEntry[], raw: string, collected: ReadonlySet<string>): SearchResult {
  const query = normalizeQuery(raw)
  const latin = /^[a-z]+$/.test(query)
  if (!query) return { query, latin, matches: [], related: [], suggestions: [] }
  const queryChars = Array.from(query)
  const order = byNeedThenOrder(collected)

  const matches: SearchHit[] = []
  for (const entry of index) {
    const hit = matchName(entry, query, queryChars, latin)
    if (hit) matches.push({ entry, ...hit })
  }
  matches.sort((a, b) => a.rank - b.rank || order(a.entry, b.entry))

  const hasChinese = han.test(query)
  const matched = new Set(matches.map((hit) => hit.entry.key))

  let suggestions: SearchEntry[] = []
  if (matches.length === 0 && hasChinese) {
    const wanted = new Set(queryChars.filter((char) => han.test(char)))
    // One shared character is noise (钻石 would suggest 石头), and noise blurs the "not needed" answer.
    const needed = 2
    const overlap = (entry: SearchEntry) => new Set(entry.chars.filter((char) => wanted.has(char))).size
    suggestions = index
      .filter((entry) => overlap(entry) >= needed)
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
