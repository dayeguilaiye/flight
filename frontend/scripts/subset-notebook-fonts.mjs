/**
 * Subsets the desk's handwriting fonts to the characters the notebook pages and the sticky note use.
 *
 *   pnpm fonts:notebook
 *
 * Sources are pinned to a google/fonts commit and cached in node_modules/.cache.
 * Han characters and full-width punctuation go to Long Cang; everything else to Caveat.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import subsetFont from 'subset-font'
import { notebookCharacters } from '../src/features/home/content/notebookPages.ts'
import { homeEn, homeZhCN } from '../src/shared/i18n/homeResources.ts'

const frontend = join(dirname(fileURLToPath(import.meta.url)), '..')
const cacheDir = join(frontend, 'node_modules/.cache/notebook-fonts')
const outDir = join(frontend, 'src/features/home/desk/objects/notebook/fonts')
const commit = '5026800714d07231937d92eb4cceabf06e05d74e'

const fonts = [
  { id: 'longCang', name: 'LongCang', path: 'ofl/longcang', file: 'LongCang-Regular.ttf', out: 'long-cang.woff2' },
  { id: 'caveat', name: 'Caveat', path: 'ofl/caveat', file: 'Caveat[wght].ttf', out: 'caveat.woff2', axes: { wght: 500 } },
]

const isHan = (char) => /[\u2e80-\u9fff\u3000-\u303f\uff00-\uffef]/u.test(char)

async function cached(path, name) {
  const target = join(cacheDir, `${path.replaceAll('/', '-')}-${name}`)
  try {
    return await readFile(target)
  } catch {
    const url = `https://raw.githubusercontent.com/google/fonts/${commit}/${path}/${encodeURIComponent(name)}`
    const response = await fetch(url)
    if (!response.ok) throw new Error(`${url}: ${response.status}`)
    const data = Buffer.from(await response.arrayBuffer())
    await mkdir(cacheDir, { recursive: true })
    await writeFile(target, data)
    return data
  }
}

const stickyNote = homeZhCN['home.desk.note'] + homeEn['home.desk.note']
const characters = [...new Set([...notebookCharacters(), ...stickyNote.replaceAll('\n', '')])].sort()
const glyphs = {
  longCang: characters.filter(isHan).join(''),
  caveat: characters.filter((char) => !isHan(char)).join(''),
}

await mkdir(outDir, { recursive: true })
for (const font of fonts) {
  const source = await cached(font.path, font.file)
  const subset = await subsetFont(source, glyphs[font.id], { targetFormat: 'woff2', variationAxes: font.axes })
  await writeFile(join(outDir, font.out), subset)
  await writeFile(join(outDir, `${font.name}-OFL.txt`), await cached(font.path, 'OFL.txt'))
  console.log(`${font.out}: ${glyphs[font.id].length} characters, ${(subset.length / 1024).toFixed(1)} KB`)
}
await writeFile(join(outDir, 'glyphs.json'), `${JSON.stringify(glyphs, null, 2)}\n`)
