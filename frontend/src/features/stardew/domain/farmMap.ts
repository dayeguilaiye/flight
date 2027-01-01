/**
 * Tile indices are zero-based, east then south. Standard Farm landmarks checked
 * against https://stardewvalleywiki.com/File:Standard_Farm.png and the regular
 * accessibility layer at https://github.com/hpeinar/stardewplanner .
 * This is a planting plan, not a buildability checker for arbitrary saved maps.
 */
export const farmWidth = 80
export const farmHeight = 65
export const porch = { x: 64, y: 17 }
export const stages = ['summer', 'fall', 'winter', 'expansion'] as const
export type Stage = typeof stages[number]
export type Tile = { x: number; y: number }
export type Area = Tile & { w: number; h: number }
export type Crop = 'starfruit' | 'cranberry' | 'pumpkin' | 'fallow' | 'reserve'
export type Field = Area & { crop: Crop; id: number; center: Tile }
export type Building = 'house' | 'cabin' | 'greenhouse' | 'shed' | 'stable' | 'silo' | 'barn' | 'coop' | 'fishPond' | 'bin'
export type Structure = Area & { kind: Building }
export const machines = ['bench', 'furnace', 'jar', 'dryer', 'seedMaker'] as const
export type Machine = typeof machines[number]
export type Storage = 'wood' | 'stone' | 'fiber' | 'ore' | 'bars' | 'resinStock' | 'loot' | 'tools' | 'mine' | 'unsorted'
  | 'fruit' | 'wine' | 'produce' | 'seeds'
export const stations = ['forge', 'harvest', 'home', 'brewing'] as const
type Station = typeof stations[number] | 'supply'
export type Equipment = Tile & { station: Station } & ({ kind: Machine } | { kind: 'chest'; contents: Storage })
type Fixture = 'sprinkler' | 'scarecrow' | 'oak' | 'apple' | 'pomegranate' | 'gate' | 'fence' | 'mail'
export type Item = Equipment | (Tile & { kind: Fixture })
type Ground = 'edge' | 'water' | 'path' | 'open' | 'pasture' | 'hay' | 'soil' | 'cave' | 'porch'
export type Plan = ReturnType<typeof makePlan>
export type Cell = { kind: Ground | Building | Item['kind'] | Crop | 'storeShed'; area?: Area; field?: Field; contents?: Storage }

export function inside({ x, y }: Tile, area: Area) {
  return x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h
}

function rect(x: number, y: number, w: number, h: number): Area {
  return { x, y, w, h }
}

// Row spans trace the two irregular shores, including their rocky edges.
function shoreline(y: number, spans: [number, number][]) {
  return spans.map(([left, right], i) => rect(left, y + i, right - left + 1, 1))
}
export const ponds = [
  ...shoreline(28, [[70, 74], [70, 75], [70, 75], [70, 75], [70, 75], [71, 74]]),
  ...shoreline(49, [[36, 42], [35, 43], [34, 45], [33, 46], [33, 46], [33, 46], [34, 46], [34, 45], [36, 44], [37, 41]]),
]
export const land = [
  rect(40, 0, 2, 9), rect(33, 4, 2, 4), rect(46, 7, 8, 1),
  rect(4, 8, 51, 2), rect(3, 9, 1, 1), rect(69, 8, 4, 2),
  rect(3, 10, 75, 9), rect(78, 15, 2, 4), rect(3, 19, 74, 4),
  rect(7, 23, 70, 11), rect(4, 34, 73, 2), rect(3, 36, 74, 20),
  rect(3, 56, 70, 3), rect(3, 59, 66, 3), rect(40, 62, 2, 3),
]
const pasture = rect(8, 26, 14, 17)
const hay = rect(6, 49, 23, 10)
const soil = rect(9, 27, 8, 8)
const roads = [
  rect(40, 0, 2, 18), rect(7, 18, 70, 2), rect(64, 17, 16, 2), rect(73, 15, 7, 2),
  rect(27, 16, 3, 2), rect(34, 16, 2, 2), rect(45, 15, 3, 3), rect(55, 16, 2, 2),
  rect(23, 20, 2, 25), rect(39, 20, 3, 25), rect(63, 20, 2, 25),
  rect(25, 28, 38, 1), rect(25, 36, 38, 1),
  rect(7, 45, 58, 2), rect(48, 47, 3, 14), rect(39, 59, 9, 2), rect(40, 61, 2, 4),
]
export const grounds = { edge: rect(0, 0, farmWidth, farmHeight), land, pasture, hay, soil, ponds, roads, cave: rect(33, 4, 2, 2), porch: rect(63, 16, 3, 1) }

export function groundAt(tile: Tile): Ground {
  if (!land.some((area) => inside(tile, area))) return 'edge'
  if (ponds.some((area) => inside(tile, area))) return 'water'
  if (inside(tile, grounds.cave)) return 'cave'
  if (inside(tile, grounds.porch)) return 'porch'
  if (roads.some((area) => inside(tile, area))) return 'path'
  if (inside(tile, hay)) return 'hay'
  if (inside(tile, soil)) return 'soil'
  if (inside(tile, pasture)) return 'pasture'
  return 'open'
}

// Ordinary scarecrow: the 17×17 square minus 10 tiles in each corner.
export function protects(from: Tile, to: Tile) {
  const dx = Math.abs(from.x - to.x)
  const dy = Math.abs(from.y - to.y)
  return dx <= 8 && dy <= 8 && dx + dy <= 12
}

const targets = {
  summer: { oaks: 4, kegs: 48 },
  fall: { oaks: 12, kegs: 80 },
  winter: { oaks: 18, kegs: 128 },
  expansion: { oaks: 24, kegs: 256 },
}

export const bench = { x: 52, y: 15 }

// Outdoor stations face the paths. Keep (52,16) open so the player can stand
// directly south of the workbench, with all seven supply chests in range.
function workstations() {
  const gear: Equipment[] = []
  function chest(station: Station, contents: Storage, x: number, y: number) {
    gear.push({ station, kind: 'chest', contents, x, y })
  }
  function row(station: Station, kind: Machine, x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) gear.push({ station, kind, x: x + i, y })
  }

  gear.push({ station: 'supply', kind: 'bench', ...bench })
  chest('supply', 'wood', 51, 14)
  chest('supply', 'stone', 52, 14)
  chest('supply', 'fiber', 53, 14)
  chest('supply', 'ore', 51, 15)
  chest('supply', 'bars', 53, 15)
  chest('supply', 'resinStock', 51, 16)
  chest('supply', 'loot', 53, 16)
  row('forge', 'furnace', 50, 11, 6)
  chest('home', 'tools', 59, 17)
  chest('home', 'mine', 60, 17)
  chest('home', 'unsorted', 61, 17)

  chest('brewing', 'fruit', 44, 16)
  chest('brewing', 'wine', 48, 16)
  row('harvest', 'jar', 49, 20, 6)
  row('harvest', 'dryer', 55, 20, 2)
  chest('harvest', 'produce', 57, 20)
  row('harvest', 'seedMaker', 59, 20, 2)
  chest('harvest', 'seeds', 61, 20)
  return gear
}

// One cell per item, starting immediately right of the two open entrance
// tiles on the south wall. Leave the row above clear for loading machines.
// This stretch of floor is common to both big and deluxe interiors.
export const animalRooms = ['barn', 'coop'] as const
export type AnimalRoom = typeof animalRooms[number]
export type IndoorSlot = 'grabber' | 'mayo' | 'cheese' | 'loom' | 'oil' | 'reserveOil' | 'chest'

function indoorRows(stage: Stage): Record<AnimalRoom, IndoorSlot[]> {
  const oil = stage === 'summer' ? 'reserveOil' : 'oil'
  return {
    barn: ['grabber', 'cheese', 'cheese', 'cheese', 'cheese', oil, oil, 'chest'],
    coop: ['grabber', 'mayo', 'mayo', 'mayo', 'mayo', 'loom', 'chest'],
  }
}

export function makePlan(stage: Stage) {
  const structures: Structure[] = []
  const equipment = workstations()
  const items: Item[] = [...equipment]
  const fields: Field[] = []
  const { oaks, kegs } = targets[stage]
  const add = (kind: Building, x: number, y: number, w: number, h: number) => structures.push({ ...rect(x, y, w, h), kind })
  const put = (kind: Fixture, x: number, y: number) => items.push({ kind, x, y })

  add('house', 59, 11, 9, 5)
  add('bin', 71, 14, 2, 1)
  put('mail', 68, 16)
  add('greenhouse', 25, 10, 7, 6)
  add('cabin', 33, 13, 5, 3)
  add('shed', 43, 12, 7, 3)
  add('stable', 55, 14, 4, 2)
  add('silo', 5, 11, 3, 3)
  add('barn', 8, 21, 7, 4)
  add('coop', 16, 22, 6, 3)
  put('apple', 13, 13)
  put('pomegranate', 17, 13)
  if (stage !== 'summer') add('silo', 5, 15, 3, 3)
  if (stage === 'winter' || stage === 'expansion') {
    add('shed', 66, 22, 7, 3)
    add('fishPond', 67, 35, 5, 5)
  }
  if (stage === 'expansion') add('fishPond', 67, 42, 5, 5)
  for (let i = 0; i < oaks; i++) put('oak', 53 + (i % 6) * 3, 49 + Math.floor(i / 6) * 3)

  for (let x = 7; x <= 22; x++) {
    put(x === 15 ? 'gate' : 'fence', x, 20)
    put('fence', x, 43)
  }
  for (let y = 21; y < 43; y++) {
    put('fence', 7, y)
    put(y === 26 || y === 37 ? 'gate' : 'fence', 22, y)
  }

  // Keep the central avenue and one crosswalk between each pair of rows.
  const rows = stage === 'expansion' || stage === 'winter' ? 3 : 2
  for (let row = 0; row < rows; row++) {
    const y = 21 + row * 8
    for (const x of [25, 32, 42, 49, 56]) {
      const center = { x: x + 3, y: y + 3 }
      let crop: Crop = 'starfruit'
      if (stage === 'fall') crop = x < 39 ? 'cranberry' : 'pumpkin'
      if (stage === 'winter') crop = row === 2 ? 'reserve' : 'fallow'
      fields.push({ ...rect(x, y, 7, 7), crop, center, id: fields.length + 1 })
      if (crop !== 'reserve') put('sprinkler', center.x, center.y)
    }
  }
  for (const y of stage === 'expansion' ? [20, 28, 36, 44] : [20, 28, 36]) {
    for (const x of [31, 47, 58]) put('scarecrow', x, y)
  }
  const plots = fields.filter((field) => field.crop !== 'reserve').length
  return { stage, structures, items, equipment, rooms: indoorRows(stage), fields, plots, capacity: plots * 48, oaks, kegs }
}

export function buildingUse(building: Structure, stage: Stage) {
  return building.kind === 'shed' && stage === 'winter' && building.x === 66 ? 'storeShed' : building.kind
}

export function inspect(plan: Plan, tile: Tile): Cell {
  const field = plan.fields.find((area) => inside(tile, area))
  const item = plan.items.find(({ x, y }) => x === tile.x && y === tile.y)
  if (item) return { kind: item.kind, field, contents: item.kind === 'chest' ? item.contents : undefined }
  if (field) return { kind: field.crop, area: field, field }
  const building = plan.structures.find((area) => inside(tile, area))
  if (building) return { kind: buildingUse(building, plan.stage), area: building }
  return { kind: groundAt(tile) }
}

// A straight aisle to the south door and a walkable row beside every keg.
// The normal shed has 11×9 usable tiles, the big one 17×12.
export function kegLayout(big: boolean, count: number) {
  const w = big ? 17 : 11
  const h = big ? 12 : 9
  const slots: Tile[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (y % 3 !== 1 && x !== Math.floor(w / 2)) slots.push({ x, y })
    }
  }
  return { w, h, slots: slots.slice(0, count), capacity: slots.length }
}
