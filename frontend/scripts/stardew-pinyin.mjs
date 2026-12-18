/**
 * Adds toneless pinyin for every name the stardew searches look at.
 *
 *   pnpm stardew:pinyin
 *
 * Reads the stardew data files and rewrites src/features/stardew/data/pinyin.json:
 * one array per name, one syllable per character, "" for characters that are not
 * Chinese, ü written as v. Entries already in the file are kept as they are (they
 * were checked by hand for polyphones); only missing names are added, so check the
 * new ones for polyphones before committing. The list of names mirrors
 * searchableNames() in src/features/stardew/domain/wiki.ts.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pinyin } from 'pinyin-pro'

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '../src/features/stardew/data')
const read = async (name) => JSON.parse(await readFile(join(dataDir, name), 'utf8'))

const [bundles, crops, services, villagers, items, routes, existing] = await Promise.all(
  ['bundles.json', 'crops.json', 'services.json', 'villagers.json', 'items.json', 'routes.json', 'pinyin.json'].map(read),
)

/** Names pinyin-pro reads wrongly in context; add one here when a check finds it. */
const overrides = {
  旅行货车: ['lv', 'xing', 'huo', 'che'],
}

const isGoldPayment = (item) => /^gold-\d+$/.test(item.id)

const names = [
  ...bundles.rooms.flatMap((room) => room.bundles.flatMap((bundle) => bundle.items.filter((item) => !isGoldPayment(item)).map((item) => item.name))),
  ...crops.crops.map((crop) => crop.name),
  ...items.items.map((item) => item.name),
  ...villagers.universalLoves,
  ...villagers.villagers.flatMap((villager) => [villager.name, ...villager.loves]),
  ...services.services.flatMap((service) => [service.name, ...service.needs]),
  ...services.festivals.map((festival) => festival.name),
  ...routes.routes.map((route) => route.title),
]

const result = { ...existing }
const added = []
for (const name of names) {
  if (result[name]) continue
  result[name] = overrides[name] ?? pinyin(name, { toneType: 'none', type: 'all', v: true }).map((char) => (char.isZh ? char.pinyin : ''))
  added.push(name)
}

const lines = Object.entries(result).map(([name, syllables]) => `  ${JSON.stringify(name)}: [${syllables.map((syllable) => JSON.stringify(syllable)).join(', ')}]`)
await writeFile(join(dataDir, 'pinyin.json'), `{\n${lines.join(',\n')}\n}\n`)
console.log(added.length > 0 ? `Added ${added.length}: ${added.join('、')}` : 'Nothing to add.')
