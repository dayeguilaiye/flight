import { describe, expect, it } from 'vitest'
import { bench, groundAt, inspect, kegLayout, makePlan, porch, protects, stages, type Area, type Tile } from './farmMap'
import { camera, move, overview, pick } from './farmView'

function tiles({ x, y, w, h }: Area): Tile[] {
  return Array.from({ length: w * h }, (_, i) => ({ x: x + i % w, y: y + Math.floor(i / w) }))
}

const key = ({ x, y }: Tile) => x + ',' + y

describe('standard farm plan', () => {
  it.each(stages)('keeps the %s layout on land, clear of other objects, watered and protected', (stage) => {
    const plan = makePlan(stage)
    const used = new Set<string>()
    function claim(tile: Tile) {
      expect(['edge', 'water', 'cave', 'porch']).not.toContain(groundAt(tile))
      expect(used.has(key(tile)), key(tile)).toBe(false)
      used.add(key(tile))
    }
    plan.structures.forEach((building) => tiles(building).forEach(claim))
    plan.items.forEach(claim)
    const sprinklers = plan.items.filter((item) => item.kind === 'sprinkler')
    const scarecrows = plan.items.filter((item) => item.kind === 'scarecrow')
    expect(sprinklers).toHaveLength(stage === 'expansion' ? 15 : 10)
    expect(plan.items.filter((item) => item.kind === 'oak')).toHaveLength(plan.oaks)
    let planted = 0
    for (const field of plan.fields) {
      for (const tile of tiles(field)) {
        if (field.crop !== 'reserve' && key(tile) === key(field.center)) {
          expect(inspect(plan, tile).kind).toBe('sprinkler')
          continue
        }
        claim(tile)
        expect(groundAt(tile)).toBe('open')
        if (field.crop === 'reserve') continue
        expect(sprinklers.filter(({ x, y }) => Math.max(Math.abs(x - tile.x), Math.abs(y - tile.y)) <= 3)).toHaveLength(1)
        expect(scarecrows.some((scarecrow) => protects(scarecrow, tile))).toBe(true)
        planted++
      }
    }
    expect(planted).toBe(plan.capacity)
    expect(planted).toBe(stage === 'expansion' ? 720 : 480)
    for (const { x, y, kind } of plan.items) {
      if (kind !== 'apple' && kind !== 'pomegranate') continue
      const clear = tiles({ x: x - 1, y: y - 1, w: 3, h: 3 }).filter((tile) => inspect(plan, tile).kind === 'open')
      expect(clear).toHaveLength(8)
    }
  })

  it.each(stages)('keeps the %s workbench supplied and every outdoor machine reachable', (stage) => {
    const plan = makePlan(stage)
    const supply = tiles({ x: bench.x - 1, y: bench.y - 1, w: 3, h: 3 }).map((t) => inspect(plan, t))
    expect(supply.filter((cell) => cell.kind === 'chest')).toHaveLength(7)
    expect(inspect(plan, bench).kind).toBe('bench')
    expect(plan.equipment.every((item) => item.y !== 17 || item.x > 22)).toBe(true)
    expect(plan.rooms.coop).toEqual(['grabber', 'mayo', 'mayo', 'mayo', 'mayo', 'loom', 'chest'])
    const oil = stage === 'summer' ? 'reserveOil' : 'oil'
    expect(plan.rooms.barn).toEqual(['grabber', 'cheese', 'cheese', 'cheese', 'cheese', oil, oil, 'chest'])
    const blocked = new Set(plan.items.filter((i) => i.kind !== 'gate').map(key))
    for (const building of plan.structures) tiles(building).forEach((t) => blocked.add(key(t)))
    const queue = [porch]
    const reachable = new Set([key(porch)])
    const neighbors = ({ x, y }: Tile) => [{ x, y: y - 1 }, { x, y: y + 1 }, { x: x - 1, y }, { x: x + 1, y }]
    for (const tile of queue) {
      for (const next of neighbors(tile)) {
        if (blocked.has(key(next)) || reachable.has(key(next)) || ['edge', 'water', 'cave'].includes(groundAt(next))) continue
        reachable.add(key(next))
        queue.push(next)
      }
    }
    expect(reachable.has(key({ x: bench.x, y: bench.y + 1 }))).toBe(true)
    for (const item of plan.equipment) {
      expect(neighbors(item).some((tile) => reachable.has(key(tile))), key(item)).toBe(true)
    }
  })

  it('keeps the original rows through winter, with a third row only when equipped', () => {
    const fall = makePlan('fall')
    expect(fall.fields.filter((f) => f.crop === 'pumpkin')).toHaveLength(6)
    expect(fall.fields.filter((f) => f.crop === 'cranberry')).toHaveLength(4)
    const original = fall.fields.map((field) => field.center)
    for (const stage of stages) {
      const plan = makePlan(stage)
      expect(plan.fields.slice(0, 10).map((field) => field.center)).toEqual(original)
      expect(inspect(plan, { x: 40, y: 54 }).kind).toBe('water')
      expect(inspect(plan, { x: 72, y: 30 }).kind).toBe('water')
    }
    expect(inspect(makePlan('winter'), { x: 28, y: 40 }).kind).toBe('reserve')
    expect(inspect(makePlan('expansion'), { x: 28, y: 40 }).kind).toBe('sprinkler')
  })

  it.each([false, true])('leaves an aisle from the south entrance to every keg (big=%s)', (big) => {
    const { w, h, slots } = kegLayout(big, 1000)
    expect(slots).toHaveLength(big ? 128 : 60)
    const barrels = new Set(slots.map(key))
    const reached = new Set<string>()
    const pending = [{ x: Math.floor(w / 2), y: h - 1 }]
    const adjacent = ({ x, y }: Tile) => [{ x, y: y - 1 }, { x, y: y + 1 }, { x: x - 1, y }, { x: x + 1, y }]
    for (const tile of pending) {
      if (tile.x < 0 || tile.x >= w || tile.y < 0 || tile.y >= h || reached.has(key(tile)) || barrels.has(key(tile))) continue
      reached.add(key(tile))
      pending.push(...adjacent(tile))
    }
    expect(slots.every((keg) => adjacent(keg).some((tile) => reached.has(key(tile))))).toBe(true)
  })
})

describe('farm camera', () => {
  it.each([{ width: 360, height: 650 }, { width: 1200, height: 600 }])('zooms at the pointer and resets on a $width px viewport', (size) => {
    const view = camera({ ...overview, zoom: 3 }, size)
    const point = { x: 83, y: -41 }
    const zoomed = camera(move(view, point, point, 2), size)
    expect(pick(zoomed, point)).toEqual(pick(view, point))
    const to = { x: -8, y: 28 }
    const panned = camera(move(view, point, to, 1), size)
    expect(pick(panned, to)).toEqual(pick(view, point))
    expect(camera(move(zoomed, point, point, .01), size)).toMatchObject(overview)
  })
})
