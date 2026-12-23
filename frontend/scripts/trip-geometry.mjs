/**
 * Writes `src/features/trips/data/xiamenGeometry.ts`: coastline, water, park, streets and lifts for the trip maps,
 * from OpenStreetMap (WGS-84) through the Overpass API. Run with `pnpm trips:geometry`.
 */
import { writeFile } from 'node:fs/promises'

const endpoint = 'https://overpass-api.de/api/interpreter'
const output = new URL('../src/features/trips/data/xiamenGeometry.ts', import.meta.url)

/** Boxes are west, south, east, north. */
const region = [118.03, 24.41, 118.22, 24.58]
const oldTown = [118.0655, 24.4505, 118.081, 24.4625]
const gulangyu = [118.052, 24.4365, 118.0745, 24.454]
const garden = [118.087, 24.4395, 118.113, 24.458]
const closeUps = [oldTown, gulangyu, garden]

const fineTolerance = 6
const coarseTolerance = 30
const minIslandArea = 40_000
const minWaterArea = 500
/** Streets run this far past their box, so they do not stop short inside a close-up's margin. */
const roadMargin = 150

/**
 * Some Gulangyu streets have no `name` in OSM, only `name:en` or nothing. 鼓新路 is identified by its course,
 * from 内厝澳路 past the organ museum.
 */
const streetNames = { "Neicuo'ao Road": '内厝澳路', 'Fujian Road': '福建路' }
const namedWays = { 231880814: '鼓新路' }

const oldTownStreets = ['中山路', '大同路', '开禾路', '鹭江道', '思明北路', '思明南路', '厦禾路']
const gulangyuStreets = ['龙头路', '鼓新路', '晃岩路', '漳州路', '福建路', '鹿礁路', '泉州路', '内厝澳路', '港后路']
const gardenStreets = ['虎园路']
/** Unnamed ways that join the west gate, 万石湖, 雨林世界 and 多肉植物区. */
const gardenWays = [152570618, 183328703, 1240889816, 1240889815, 1135361752, 1135361753, 1240952160, 1240889888, 1135336225]

const gardenOutline = 1240889775
const liftWay = 308159963

const metresPerLat = 110_800
const metresPerLon = 111_320 * Math.cos((24.48 * Math.PI) / 180)

const distance = (a, b) => Math.hypot((a[0] - b[0]) * metresPerLon, (a[1] - b[1]) * metresPerLat)
const same = (a, b) => a[0] === b[0] && a[1] === b[1]
const inBox = ([lon, lat], [west, south, east, north]) => lon >= west && lon <= east && lat >= south && lat <= north
const expand = ([west, south, east, north], metres) => {
  const dx = metres / metresPerLon
  const dy = metres / metresPerLat
  return [west - dx, south - dy, east + dx, north + dy]
}
const bboxFilter = ([west, south, east, north]) => `(${south},${west},${north},${east})`

function distanceToSegment(p, a, b) {
  const ax = (a[0] - p[0]) * metresPerLon
  const ay = (a[1] - p[1]) * metresPerLat
  const dx = (b[0] - a[0]) * metresPerLon
  const dy = (b[1] - a[1]) * metresPerLat
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared))
  return Math.hypot(ax + t * dx, ay + t * dy)
}

const distanceToLine = (p, line) => Math.min(...line.slice(1).map((b, i) => distanceToSegment(p, line[i], b)))

function area(ring) {
  let sum = 0
  for (let i = 1; i < ring.length; i++) sum += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1]
  return Math.abs((sum / 2) * metresPerLon * metresPerLat)
}

function contains(ring, [lon, lat]) {
  let inside = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]
    const [bx, by] = ring[i]
    if (ay > lat !== by > lat && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

async function overpass(query) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'User-Agent': 'trip-map-builder', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: query }),
    })
    const text = await response.text()
    if (response.ok && text.startsWith('{')) {
      const result = JSON.parse(text)
      if (result.remark) throw new Error(`Overpass: ${result.remark}`)
      return result.elements
    }
    if (attempt === 6) throw new Error(`Overpass answered ${response.status}`)
    await new Promise((resolve) => setTimeout(resolve, attempt * 8000))
  }
}

const lineOf = (way) => way.geometry.map(({ lon, lat }) => [lon, lat])

/** Joins lines end to start, keeping their direction; with `reversible`, also end to end. */
function stitch(lines, reversible = false) {
  const open = lines.map((line) => [...line])
  const done = []
  while (open.length) {
    let line = open.pop()
    for (let joined = true; joined && !same(line[0], line.at(-1)); ) {
      joined = false
      for (let i = 0; i < open.length; i++) {
        let other = open[i]
        if (reversible && (same(other.at(-1), line.at(-1)) || same(other[0], line[0]))) other = [...other].reverse()
        if (same(line.at(-1), other[0])) line = [...line, ...other.slice(1)]
        else if (same(other.at(-1), line[0])) line = [...other, ...line.slice(1)]
        else continue
        open.splice(i, 1)
        joined = true
        break
      }
    }
    done.push(line)
  }
  return done
}

/** The parts of a line inside a box, cut exactly at its edges. */
function clip(line, [west, south, east, north]) {
  const parts = []
  let part = []
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]]
    const d = [b[0] - a[0], b[1] - a[1]]
    let enter = 0
    let leave = 1
    for (const [p, q] of [[-d[0], a[0] - west], [d[0], east - a[0]], [-d[1], a[1] - south], [d[1], north - a[1]]]) {
      if (p === 0) {
        if (q < 0) leave = -1
      } else if (p < 0) enter = Math.max(enter, q / p)
      else leave = Math.min(leave, q / p)
    }
    if (enter > leave) continue
    const at = (t) => (t === 0 ? a : t === 1 ? b : [a[0] + t * d[0], a[1] + t * d[1]])
    if (!part.length) part.push(at(enter))
    part.push(at(leave))
    if (leave < 1) {
      parts.push(part)
      part = []
    }
  }
  if (part.length) parts.push(part)
  return parts
}

/** Coast chains run with land on their left, so a chain leaving the box carries on anticlockwise along its edge to the next one entering. */
function closeAlongEdge(chains, [west, south, east, north]) {
  const width = east - west
  const height = north - south
  const total = 2 * (width + height)
  const position = ([lon, lat]) => {
    const near = (a, b) => Math.abs(a - b) < 1e-9
    if (near(lat, south)) return lon - west
    if (near(lon, east)) return width + lat - south
    if (near(lat, north)) return width + height + east - lon
    if (near(lon, west)) return 2 * width + height + north - lat
    throw new Error(`Coastline ends inside the region at ${lon},${lat}`)
  }
  const corners = [[west, south], [east, south], [east, north], [west, north]].map((at) => ({ at, p: position(at) }))
  const ahead = (from, to) => (to - from + total) % total
  const left = [...chains]
  const rings = []
  while (left.length) {
    const ring = [...left.pop()]
    for (;;) {
      const exit = position(ring.at(-1))
      const next = left.reduce((best, chain) =>
        ahead(exit, position(chain[0])) < ahead(exit, position(best[0])) ? chain : best, ring)
      const reach = ahead(exit, position(next[0]))
      ring.push(...corners
        .filter(({ p }) => ahead(exit, p) > 0 && ahead(exit, p) < reach)
        .sort((a, b) => ahead(exit, a.p) - ahead(exit, b.p))
        .map(({ at }) => at))
      if (next === ring) break
      ring.push(...next)
      left.splice(left.indexOf(next), 1)
    }
    rings.push([...ring, ring[0]])
  }
  return rings
}

const fineBoxes = closeUps.map((box) => expand(box, 300))
const toleranceAt = (point) => (fineBoxes.some((box) => inBox(point, box)) ? fineTolerance : coarseTolerance)

/** Douglas–Peucker, with the tolerance taken at each point. */
function simplify(line) {
  if (line.length < 3) return line
  if (same(line[0], line.at(-1))) {
    const far = line.reduce((best, p, i) => (distance(p, line[0]) > distance(line[best], line[0]) ? i : best), 0)
    if (far === 0) return line
    return [...simplify(line.slice(0, far + 1)), ...simplify(line.slice(far)).slice(1)]
  }
  let worst = 0
  let split = 0
  for (let i = 1; i < line.length - 1; i++) {
    const excess = distanceToSegment(line[i], line[0], line.at(-1)) / toleranceAt(line[i])
    if (excess > worst) [worst, split] = [excess, i]
  }
  if (worst <= 1) return [line[0], line.at(-1)]
  return [...simplify(line.slice(0, split + 1)), ...simplify(line.slice(split)).slice(1)]
}

const round = (line) => line
  .map((point) => point.map((value) => Number(value.toFixed(5))))
  .filter((point, i, all) => i === 0 || !same(point, all[i - 1]))
const finish = (line) => round(simplify(line))

const length = (line) => line.slice(1).reduce((sum, b, i) => sum + distance(line[i], b), 0)

/** Drops the second carriageway of a divided street and leftover stubs. */
function oneLinePerStreet(lines) {
  const kept = []
  for (const line of [...lines].sort((a, b) => length(b) - length(a))) {
    if (length(line) < 25) continue
    const alongside = (other) => line.filter((p) => distanceToLine(p, other) < 30).length >= line.length * 0.8
    if (!kept.some(alongside)) kept.push(line)
  }
  return kept
}

const roadBoxes = closeUps.map((box) => expand(box, roadMargin))
const elements = await overpass(`[out:json][timeout:120];(
way[natural=coastline]${bboxFilter(region)};
${roadBoxes.map((box) => `way[highway]${bboxFilter(box)};`).join('\n')}
way[natural=water]${bboxFilter(garden)};
relation[natural=water]${bboxFilter(garden)};
way(${gardenOutline});
way(${liftWay});
);out geom;`)
const ways = elements.filter((element) => element.type === 'way')
const byId = new Map(ways.map((way) => [way.id, way]))

const missing = [...gardenWays, gardenOutline, liftWay, ...Object.keys(namedWays).map(Number)].filter((id) => !byId.has(id))
if (missing.length) console.warn(`Not in OSM any more: ${missing.join(', ')}`)

const coast = stitch(ways.filter((way) => way.tags?.natural === 'coastline').map(lineOf))
const islands = []
const chains = []
for (const line of coast) {
  const outside = line.findIndex((point) => !inBox(point, region))
  if (!same(line[0], line.at(-1))) chains.push(...clip(line, region))
  else if (outside === -1) islands.push(line)
  else chains.push(...clip([...line.slice(outside), ...line.slice(1, outside + 1)], region))
}
const land = [...closeAlongEdge(chains, region), ...islands.filter((ring) => area(ring) >= minIslandArea)]
  .sort((a, b) => area(b) - area(a))
  .map(finish)

const waterRings = elements
  .filter((element) => element.tags?.natural === 'water')
  .flatMap((element) => element.type === 'way'
    ? [lineOf(element)]
    : stitch(element.members.filter((member) => member.role === 'outer' && member.geometry).map(lineOf), true))
const water = waterRings
  .filter((ring) => ring.every((point) => inBox(point, garden)) && area(ring) >= minWaterArea)
  .sort((a, b) => area(b) - area(a))
  .map(finish)

const nameOf = (way) => way.tags?.name ?? namedWays[way.id] ?? streetNames[way.tags?.['name:en']]
const roads = []
for (const [i, names] of [oldTownStreets, gulangyuStreets, gardenStreets].entries()) {
  for (const name of names) {
    const lines = ways.filter((way) => way.tags?.highway && nameOf(way) === name).map(lineOf)
    const inside = stitch(lines, true).flatMap((line) => clip(line, roadBoxes[i]))
    const kept = oneLinePerStreet(inside)
    if (!kept.length) console.warn(`No street in OSM: ${name}`)
    roads.push(...kept.map((line) => ({ name, line: finish(line) })))
  }
}
for (const id of gardenWays) {
  if (byId.has(id)) roads.push(...clip(lineOf(byId.get(id)), roadBoxes[2]).map((line) => ({ line: finish(line) })))
}

const lines = (ids) => ids.filter((id) => byId.has(id)).map((id) => finish(lineOf(byId.get(id))))
const parks = lines([gardenOutline])
const lifts = lines([liftWay])

const list = (items) => `[\n${items.map((item) => `    ${item},\n`).join('')}  ]`
const source = `// Generated by \`scripts/trip-geometry.mjs\` (\`pnpm trips:geometry\`). Do not edit by hand.
// © OpenStreetMap contributors, ODbL
import type { MapGeometry } from '../types'

export const xiamenGeometry: MapGeometry = {
  land: ${list(land.map((ring) => JSON.stringify(ring)))},
  water: ${list(water.map((ring) => JSON.stringify(ring)))},
  parks: ${list(parks.map((ring) => JSON.stringify(ring)))},
  roads: ${list(roads.map(({ name, line }) => `{ ${name ? `name: '${name}', ` : ''}line: ${JSON.stringify(line)} }`))},
  lifts: ${list(lifts.map((line) => JSON.stringify(line)))},
}
`
await writeFile(output, source)

const points = (all) => all.reduce((sum, line) => sum + line.length, 0)
console.log(`${(Buffer.byteLength(source) / 1024).toFixed(1)} KB`)
for (const [name, all] of Object.entries({ land, water, parks, roads: roads.map(({ line }) => line), lifts })) {
  console.log(`${name}: ${all.length} lines, ${points(all)} points`)
}
for (const [what, point, expected] of [
  ['middle of Xiamen island', [118.12, 24.48], true],
  ['Gulangyu', [118.066, 24.445], true],
  ['channel west of Gulangyu', [118.045, 24.45], false],
  ['channel east of Gulangyu', [118.075, 24.44], false],
]) {
  const onLand = land.some((ring) => contains(ring, point))
  console.log(`${onLand === expected ? 'ok' : 'WRONG'}: ${what} (${point}) is ${onLand ? 'land' : 'water'}`)
  if (onLand !== expected) process.exitCode = 1
}
