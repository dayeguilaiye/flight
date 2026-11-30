import { describe, expect, it } from 'vitest'
import { autopilot, GROUND_Y, HERO_X, HUD_HEIGHT, MAX_LIVES, PX_PER_METER, Runner, SCREEN_WIDTH, TICK, TREAT_PRICE } from './runner'
import type { Obstacle, ObstacleKind, RunnerEvent, RunnerInput, TreatKind } from './runner'

const idle: RunnerInput = { jump: false, duck: false, jumpPressed: false }
const jump: RunnerInput = { jump: true, duck: false, jumpPressed: true }
const hold: RunnerInput = { jump: true, duck: false, jumpPressed: false }
const duck: RunnerInput = { jump: false, duck: true, jumpPressed: false }
const width = { dumbbell: 12, kettlebell: 10, bar: 22 }

function obstacle(kind: ObstacleKind, x = HERO_X + 5): Obstacle {
  return { kind, x, y: GROUND_Y - (kind === 'bar' ? 16 : kind === 'kettlebell' ? 12 : 7), smashed: null }
}

function advance(runner: Runner, ticks: number, input = idle) {
  const events: RunnerEvent[] = []
  for (let i = 0; i < ticks; i++) events.push(...runner.tick(input))
  return events
}

function jumpPeak(held: boolean) {
  const runner = new Runner(1)
  runner.tick(jump)
  let peak = runner.hero.y
  for (let i = 0; i < 40; i++) {
    runner.tick(held ? hold : idle)
    peak = Math.max(peak, runner.hero.y)
  }
  return peak
}

function snapshot(runner: Runner) {
  return structuredClone({
    state: runner.state, time: runner.time, distance: runner.distance, speed: runner.speed,
    hero: runner.hero, lives: runner.lives, wallet: runner.wallet, nextTreat: runner.nextTreat,
    obstacles: runner.obstacles, coins: runner.coins, treat: runner.treat, effects: runner.effects,
  })
}

describe('Runner physics', () => {
  it('has a roughly 12 px tap and a 41 px held jump below the HUD', () => {
    expect(jumpPeak(false)).toBeGreaterThan(10)
    expect(jumpPeak(false)).toBeLessThan(13)
    expect(jumpPeak(true)).toBeGreaterThan(40)
    expect(jumpPeak(true)).toBeLessThan(42)
    expect(GROUND_Y - jumpPeak(true) - 16).toBeGreaterThan(HUD_HEIGHT)
  })

  it('cuts upward speed on release and preserves a tap shorter than a frame', () => {
    const runner = new Runner(2)
    const tapped = new Runner(2)
    runner.tick(jump)
    expect(tapped.tick({ ...idle, jumpPressed: true })).toContainEqual({ kind: 'jump' })
    expect(tapped.hero).toEqual(runner.hero)
    runner.tick(idle)
    tapped.tick(idle)
    expect(runner.hero.vy).toBeCloseTo(125 - 1100 * TICK)
    expect(tapped.hero).toEqual(runner.hero)
    advance(runner, 12)
    expect(runner.hero.vy).toBeLessThan(0)
    const descending = runner.hero.vy
    runner.tick(idle)
    expect(runner.hero.vy).toBeLessThan(descending)
  })

  it('buffers a fresh press within 0.12 s of landing, even when already released', () => {
    const runner = new Runner(1)
    runner.tick(jump)
    advance(runner, 26, hold)
    runner.tick({ ...idle, jumpPressed: true })
    const landed = advance(runner, 6)
    expect(landed).toContainEqual({ kind: 'land' })
    expect(landed).toContainEqual({ kind: 'jump' })
    expect(runner.hero.y).toBeGreaterThan(0)
  })

  it('expires an early buffered press and does not bounce just because A stays held', () => {
    const runner = new Runner(1)
    runner.tick(jump)
    advance(runner, 10, hold)
    runner.tick(jump)
    const events = advance(runner, 30, hold)
    expect(events.filter((event) => event.kind === 'jump')).toHaveLength(0)
    expect(runner.hero.y).toBe(0)
    expect(runner.hero.pose).toBe('run')
  })

  it('falls faster while B is held in the air', () => {
    const normal = new Runner(1)
    const fast = new Runner(1)
    normal.tick(jump)
    fast.tick(jump)
    advance(normal, 16, hold)
    advance(fast, 16, hold)
    advance(normal, 10, hold)
    advance(fast, 10, { ...hold, duck: true })
    expect(fast.hero.vy).toBeLessThan(normal.hero.vy)
    expect(fast.hero.y).toBeLessThan(normal.hero.y)
    expect(fast.hero.pose).toBe('fall')
  })

  it('ducks on the ground and can jump while B remains held', () => {
    const runner = new Runner(1)
    runner.tick(duck)
    expect(runner.hero.pose).toBe('duck')
    expect(runner.hero.y).toBe(0)
    expect(runner.tick({ ...jump, duck: true })).toContainEqual({ kind: 'jump' })
    expect(runner.hero.pose).toBe('jump')
    expect(runner.hero.y).toBeGreaterThan(0)
    advance(runner, 30, duck)
    expect(runner.hero.pose).toBe('duck')
    runner.tick(idle)
    expect(runner.hero.pose).toBe('run')
  })

  it('ties stride to travelled pixels and emits one landing per jump', () => {
    const runner = new Runner(1)
    runner.tick(jump)
    const events = advance(runner, 50, hold)
    expect(events.filter((event) => event.kind === 'land')).toHaveLength(1)
    expect(runner.hero.stride).toBeCloseTo((runner.distance / 24) % 1)
  })
})

describe('Runner clearances', () => {
  it('hits a standing hero with a bar and lets a ducking hero pass under it', () => {
    const standing = new Runner(1)
    const ducking = new Runner(1)
    standing.obstacles.push(obstacle('bar'))
    ducking.obstacles.push(obstacle('bar'))
    expect(standing.tick(idle)).toContainEqual({ kind: 'hit', lives: 1 })
    expect(advance(ducking, 40, duck).some((event) => event.kind === 'hit')).toBe(false)
  })

  it('hangs spawned bars two rows above a ducking head', () => {
    const runner = new Runner(5)
    while (!runner.obstacles.some((hazard) => hazard.kind === 'bar')) runner.tick(autopilot(runner))
    const bar = runner.obstacles.find((hazard) => hazard.kind === 'bar')
    expect(GROUND_Y - 10 - (bar!.y + 4)).toBe(2)
  })

  it('keeps single dumbbells in the mix between 14 and 25 seconds', () => {
    const seen = new Set<ObstacleKind>()
    for (const seed of [1, 2, 3, 4]) {
      const runner = new Runner(seed)
      while (runner.state !== 'over' && runner.time < 25) {
        runner.tick(autopilot(runner))
        // Only those still off screen: spawned after 12 s, not left over from before (they can wait off screen for a moment).
        if (runner.time >= 14) for (const hazard of runner.obstacles) if (hazard.x > SCREEN_WIDTH) seen.add(hazard.kind)
      }
    }
    expect([...seen].sort()).toEqual(['bar', 'dumbbell', 'kettlebell'])
  })

  it.each<ObstacleKind>(['dumbbell', 'kettlebell'])('a tap over a moving %s respects its height', (kind) => {
    const runner = new Runner(1)
    runner.obstacles.push(obstacle(kind, HERO_X + 10.5))
    const events = [...runner.tick(jump), ...advance(runner, 36)]
    expect(events.some((event) => event.kind === 'hit')).toBe(kind === 'kettlebell')
  })

  it('clears the same moving kettlebell with a held jump', () => {
    const runner = new Runner(1)
    runner.obstacles.push(obstacle('kettlebell', HERO_X + 10.5))
    const events = [...runner.tick(jump), ...advance(runner, 36, hold)]
    expect(events.some((event) => event.kind === 'hit')).toBe(false)
    expect(runner.lives).toBe(2)
  })

  it('hits the chains when trying to jump over a bar', () => {
    const runner = new Runner(1)
    runner.tick(jump)
    advance(runner, 15, hold)
    runner.obstacles.push(obstacle('bar'))
    expect(runner.hero.y).toBeGreaterThan(35)
    expect(runner.tick(hold)).toContainEqual({ kind: 'hit', lives: 1 })
  })

  it('counts a horizontal near miss as a miss', () => {
    const runner = new Runner(1)
    runner.obstacles.push(obstacle('kettlebell', HERO_X - 6))
    expect(runner.tick(idle).some((event) => event.kind === 'hit')).toBe(false)
  })
})

describe('Runner hearts and ending', () => {
  it('takes one heart, then passes through hazards for 1.6 seconds without smashing', () => {
    const runner = new Runner(1)
    const hazard = obstacle('dumbbell')
    runner.obstacles.push(hazard)
    expect(runner.tick(idle)).toContainEqual({ kind: 'hit', lives: 1 })
    expect(runner.hero.safe).toBe(1.6)
    runner.obstacles.push(obstacle('kettlebell'))
    expect(runner.tick(idle).some((event) => event.kind === 'hit' || event.kind === 'smash')).toBe(false)
    expect(hazard.smashed).toBeNull()
    runner.obstacles.length = 0
    advance(runner, 96)
    expect(runner.hero.safe).toBe(0)
  })

  it('emits hit, down, then over after a 0.9 second decelerating tumble and freezes', () => {
    const runner = new Runner(1)
    runner.lives = 1
    runner.obstacles.push(obstacle('dumbbell'))
    expect(runner.tick(idle).map((event) => event.kind)).toEqual(['hit', 'down'])
    expect(runner.state).toBe('falling')
    expect(runner.hero.pose).toBe('hurt')
    const speed = runner.speed
    const distance = runner.distance
    const events = advance(runner, 53, jump)
    expect(events.some((event) => event.kind === 'over')).toBe(false)
    expect(runner.state).toBe('falling')
    expect(runner.speed).toBeLessThan(speed / 20)
    expect(runner.distance).toBeGreaterThan(distance)
    expect(runner.tick(idle)).toContainEqual({ kind: 'over' })
    expect(runner.state).toBe('over')
    expect(runner.speed).toBe(0)
    const frozen = snapshot(runner)
    expect(advance(runner, 120, jump)).toEqual([])
    expect(snapshot(runner)).toEqual(frozen)
  })
})

describe('Runner wallet and treats', () => {
  it('collects coins once, with generous pickup boxes, and offers affordable ice cream ahead', () => {
    const runner = new Runner(1)
    runner.coins.push({ x: HERO_X - 8, y: GROUND_Y - 8 })
    expect(runner.tick(idle)).toContainEqual({ kind: 'coin', wallet: 1 })
    runner.coins.length = 0
    for (let i = 0; i < 4; i++) runner.coins.push({ x: HERO_X, y: GROUND_Y - 8 })
    const events = runner.tick(idle)
    expect(runner.wallet).toBe(5)
    expect(events).toContainEqual({ kind: 'treatAppear', treat: 'iceCream' })
    expect(runner.treat?.x).toBeGreaterThan(SCREEN_WIDTH)
    expect((runner.treat?.y ?? 0) + 15 + 2).toBeLessThan(GROUND_Y - 16)
    expect(runner.tick(idle).some((event) => event.kind === 'coin' || event.kind === 'treatAppear')).toBe(false)
  })

  it('spends five coins, grants five seconds, and smashes before damage even during blinking safety', () => {
    const runner = new Runner(1)
    runner.wallet = 5
    runner.hero.safe = 1
    runner.treat = { kind: 'iceCream', x: HERO_X, y: GROUND_Y - 15 }
    const hazard = obstacle('kettlebell')
    runner.obstacles.push(hazard)
    const events = runner.tick(idle)
    expect(events).toContainEqual({ kind: 'treat', treat: 'iceCream' })
    expect(events).toContainEqual({ kind: 'smash' })
    expect(runner.wallet).toBe(0)
    expect(runner.hero.invincible).toBe(5)
    expect(runner.lives).toBe(2)
    expect(runner.nextTreat).toBe('sausage')
    expect(hazard.smashed?.vy).toBeLessThan(0)
    const y = hazard.y
    expect(runner.tick(idle).some((event) => event.kind === 'smash')).toBe(false)
    expect(hazard.y).toBeLessThan(y)
    expect(hazard.smashed?.spin).toBeGreaterThan(0)
    for (let i = 0; i < 301; i++) {
      runner.obstacles.length = 0
      runner.tick(idle)
    }
    expect(runner.hero.invincible).toBe(0)
  })

  it.each([1, 2, 3])('a sausage adds a heart at %i lives and caps at three', (lives) => {
    const runner = new Runner(1)
    runner.lives = lives
    runner.wallet = 7
    runner.treat = { kind: 'sausage', x: HERO_X, y: GROUND_Y - 16 }
    expect(runner.tick(idle)).toContainEqual({ kind: 'treat', treat: 'sausage' })
    expect(runner.lives).toBe(Math.min(MAX_LIVES, lives + 1))
    expect(runner.wallet).toBe(0)
    expect(runner.nextTreat).toBe('iceCream')
    expect(runner.hero.invincible).toBe(0)
  })

  it('offers sausage next at seven coins, or ice cream for five when hearts are full', () => {
    const runner = new Runner(1)
    runner.nextTreat = 'sausage'
    runner.wallet = 6
    runner.tick(idle)
    expect(runner.treat).toBeNull()
    runner.wallet = 7
    expect(runner.tick(idle)).toContainEqual({ kind: 'treatAppear', treat: 'sausage' })
    const full = new Runner(1)
    full.lives = 3
    full.nextTreat = 'sausage'
    full.wallet = 5
    expect(full.tick(idle)).toContainEqual({ kind: 'treatAppear', treat: 'iceCream' })
    expect(full.nextTreat).toBe('iceCream')
  })

  it.each<TreatKind>(['iceCream', 'sausage'])('missing %s keeps the wallet and advances the alternation', (kind) => {
    const runner = new Runner(1)
    runner.wallet = TREAT_PRICE[kind]
    runner.treat = { kind, x: -12, y: 46 }
    const events = runner.tick(idle)
    expect(runner.wallet).toBe(TREAT_PRICE[kind])
    expect(runner.nextTreat).toBe(kind === 'iceCream' ? 'sausage' : 'iceCream')
    expect(events.some((event) => event.kind === 'treat')).toBe(false)
  })

  it('keeps effects and entity arrays stable while bits move and expire', () => {
    const runner = new Runner(1)
    const arrays = [runner.obstacles, runner.coins, runner.effects]
    runner.coins.push({ x: HERO_X, y: GROUND_Y - 8 })
    runner.tick(idle)
    const effect = runner.effects[0]
    const y = effect.y
    runner.tick(idle)
    expect(effect.age).toBe(TICK)
    expect(effect.y).toBeLessThan(y)
    advance(runner, 40)
    expect(runner.effects).not.toContain(effect)
    expect(runner.obstacles).toBe(arrays[0])
    expect(runner.coins).toBe(arrays[1])
    expect(runner.effects).toBe(arrays[2])
  })
})

describe('Runner pace and generation', () => {
  it.each([0, 6, 25, 50, 120])('uses the speed curve at %i seconds and accumulates metres', (time) => {
    const runner = new Runner(1)
    runner.time = time
    runner.tick(idle)
    expect(runner.speed).toBeCloseTo(66 + 58 * (1 - Math.exp(-(time + TICK) / 50)))
    expect(runner.distance).toBeCloseTo(runner.speed * TICK)
    runner.distance = PX_PER_METER * 11.9
    expect(runner.meters).toBe(11)
  })

  it('emits a bloom at every 80 m up to stage four', () => {
    const runner = new Runner(1)
    for (let stage = 1; stage <= 5; stage++) {
      runner.distance = stage * 80 * PX_PER_METER - 0.5
      const events = runner.tick(idle)
      expect(runner.bloom).toBe(Math.min(4, stage))
      expect(events.filter((event) => event.kind === 'bloom')).toEqual(stage <= 4 ? [{ kind: 'bloom', stage }] : [])
      expect(runner.tick(idle).some((event) => event.kind === 'bloom')).toBe(false)
    }
  })

  it('is deterministic with the same seed and inputs, including effects and events', () => {
    const first = new Runner(1987)
    const second = new Runner(1987)
    for (let i = 0; i < 60 * 120; i++) {
      const input = autopilot(first)
      expect(first.tick(input)).toEqual(second.tick(input))
    }
    expect(snapshot(first)).toEqual(snapshot(second))
    const different = new Runner(1988)
    for (let i = 0; i < 60 * 120; i++) different.tick(autopilot(different))
    expect(snapshot(different).obstacles).not.toEqual(snapshot(first).obstacles)
  })

  it('introduces the new hazards on schedule and uses all four coin placements without overlaps', () => {
    const runner = new Runner(81)
    const seen = new Set<string>()
    const kinds = new Set<ObstacleKind>()
    const rows = new Set<string>()
    for (let i = 0; i < 60 * 120; i++) {
      runner.tick(autopilot(runner))
      for (const hazard of runner.obstacles) {
        const key = (hazard.x + runner.distance).toFixed(3)
        if (!seen.has(key)) {
          seen.add(key)
          kinds.add(hazard.kind)
          if (hazard.kind === 'kettlebell') expect(runner.time).toBeGreaterThanOrEqual(6)
          if (hazard.kind === 'bar') expect(runner.time).toBeGreaterThanOrEqual(12)
        }
      }
      for (const coin of runner.coins) {
        if (coin.y === 75) rows.add('ground')
        if (coin.y === 48) rows.add('floating')
        if (coin.y === 42) rows.add('arc')
        for (const hazard of runner.obstacles) {
          const horizontal = coin.x < hazard.x + width[hazard.kind] && coin.x + 8 > hazard.x
          if (horizontal && hazard.kind === 'bar' && coin.y === 75) rows.add('underBar')
          const top = hazard.kind === 'bar' ? HUD_HEIGHT : hazard.y
          const bottom = hazard.kind === 'bar' ? 73 : GROUND_Y
          if (horizontal && coin.y < bottom && coin.y + 8 > top) throw new Error('Coin overlaps a hazard')
        }
      }
      if (runner.treat) {
        for (const hazard of runner.obstacles) {
          expect(runner.treat.x + 12 <= hazard.x || runner.treat.x >= hazard.x + width[hazard.kind]).toBe(true)
        }
      }
    }
    expect(kinds).toEqual(new Set(['dumbbell', 'kettlebell', 'bar']))
    expect(rows).toEqual(new Set(['ground', 'floating', 'arc', 'underBar']))
  })
})

describe('Runner fairness', () => {
  it('survives 120 seconds across 200 seeds with no hits or invincibility to hide collisions', () => {
    for (let seed = 0; seed < 200; seed++) {
      const runner = new Runner(seed)
      for (let frame = 0; frame < 120 / TICK; frame++) {
        const events = runner.tick(autopilot(runner))
        if (events.some((event) => event.kind === 'hit') || runner.hero.invincible > 0) {
          throw new Error(`Unfair seed ${seed}, frame ${frame}: ${JSON.stringify(snapshot(runner))}`)
        }
      }
      expect(runner.state).toBe('running')
      expect(runner.lives).toBe(2)
      expect(runner.time).toBeCloseTo(120)
    }
  }, 20000)

  it('still survives when every input is delayed by three frames (50 ms)', () => {
    for (let seed = 0; seed < 32; seed++) {
      const runner = new Runner(seed)
      const delayed: RunnerInput[] = [idle, idle, idle]
      for (let frame = 0; frame < 120 / TICK; frame++) {
        delayed.push(autopilot(runner))
        const events = runner.tick(delayed.shift() ?? idle)
        if (events.some((event) => event.kind === 'hit')) {
          throw new Error(`No reaction margin: seed ${seed}, frame ${frame}: ${JSON.stringify(snapshot(runner))}`)
        }
      }
      expect(runner.lives).toBe(2)
    }
  }, 10000)

  it('leaves landing and action-change margins, including bar-to-jump combinations', () => {
    let combinations = 0
    let landingsBeforeBars = 0
    for (let seed = 0; seed < 32; seed++) {
      const runner = new Runner(seed)
      for (let frame = 0; frame < 120 / TICK; frame++) {
        const events = runner.tick(autopilot(runner))
        for (let i = 1; i < runner.obstacles.length; i++) {
          const previous = runner.obstacles[i - 1]
          const next = runner.obstacles[i]
          if ((previous.kind === 'bar') === (next.kind === 'bar')) continue
          const gap = (next.x - previous.x - width[previous.kind]) / runner.speed
          // The explicit duck-then-jump pair is the shortest action change.
          expect(gap).toBeGreaterThan(0.55)
          if (gap < 1) {
            combinations++
            expect(runner.time).toBeGreaterThanOrEqual(25)
            expect(previous.kind).toBe('bar')
          }
        }
        if (events.some((event) => event.kind === 'land')) {
          const nextBar = runner.obstacles.find((hazard) => hazard.kind === 'bar' && hazard.x > HERO_X)
          if (nextBar) {
            landingsBeforeBars++
            expect((nextBar.x - HERO_X - 14) / runner.speed).toBeGreaterThan(0.45)
          }
        }
      }
    }
    expect(combinations).toBeGreaterThan(0)
    expect(landingsBeforeBars).toBeGreaterThan(0)
  }, 10000)
})

describe('Runner demo', () => {
  it('stays at base speed, collects only for show, offers no treats and cannot die', () => {
    const runner = new Runner(42, { demo: true })
    runner.coins.push({ x: HERO_X, y: GROUND_Y - 8 })
    runner.obstacles.push(obstacle('bar'))
    expect(runner.tick(idle)).toContainEqual({ kind: 'coin', wallet: 0 })
    for (let i = 1; i < 120 / TICK; i++) {
      const events = runner.tick(idle)
      if (events.some((event) => ['hit', 'down', 'over', 'treat', 'treatAppear'].includes(event.kind))) {
        throw new Error('Demo changed the game economy or ended')
      }
    }
    expect(runner.speed).toBe(66)
    expect(runner.distance).toBeCloseTo(66 * 120)
    expect(runner.wallet).toBe(0)
    expect(runner.lives).toBe(2)
    expect(runner.state).toBe('running')
    expect(runner.treat).toBeNull()
  })

  it('animates jumps and ducks using the same autopilot', () => {
    const runner = new Runner(42, { demo: true })
    const poses = new Set<string>()
    for (let i = 0; i < 120 / TICK; i++) {
      runner.tick(autopilot(runner))
      poses.add(runner.hero.pose)
    }
    expect(poses).toEqual(new Set(['run', 'jump', 'fall', 'duck']))
  })
})
