import { describe, expect, it, vi } from 'vitest'
import { BOOT_SECONDS, Handheld, RESULT_LOCK } from './handheld'
import type { Button, HandheldEvent, HandheldMode } from './handheld'
import { GROUND_Y, HERO_X, PX_PER_METER, TICK } from './runner'

function create(storage: Pick<Storage, 'getItem' | 'setItem'> | null = null) {
  const events: HandheldEvent[] = []
  const handheld = new Handheld({ storage, onEvent: (event) => events.push(event), random: () => 0.42 })
  return { handheld, events }
}

function advance(handheld: Handheld, seconds: number) {
  for (let i = 0; i < Math.round(seconds / TICK); i++) handheld.update(TICK)
}

function tap(handheld: Handheld, button: Button = 'a', source = 'key') {
  handheld.press(source, button)
  handheld.release(source)
}

function playing(storage: Pick<Storage, 'getItem' | 'setItem'> | null = null) {
  const result = create(storage)
  result.handheld.pickUp()
  tap(result.handheld)
  tap(result.handheld)
  return result
}

function finish(handheld: Handheld, meters = 42) {
  const run = handheld.run
  if (!run) throw new Error('Expected a run')
  run.distance = meters * PX_PER_METER
  run.lives = 1
  run.obstacles.push({ kind: 'dumbbell', x: HERO_X + 5, y: GROUND_Y - 7, smashed: null })
  advance(handheld, TICK + 0.9)
  return run.meters
}

describe('Handheld modes', () => {
  it('sleeps with a silent autopilot demo and ignores presses', () => {
    const { handheld, events } = create()
    expect(handheld.mode).toBe('sleep')
    for (const button of ['a', 'b', 'start'] as const) handheld.press(button, button)
    advance(handheld, 5)
    expect(handheld.mode).toBe('sleep')
    expect(handheld.demo.time).toBeCloseTo(5)
    expect(handheld.run).toBeNull()
    expect(events).toEqual([])
    handheld.pickUp()
    expect(handheld.mode).toBe('boot')
    expect(handheld.modeTime).toBe(0)
    expect(events).toEqual([{ kind: 'boot' }])
    const demoTime = handheld.demo.time
    advance(handheld, TICK)
    expect(handheld.demo.time).toBe(demoTime)
  })

  it('boots once for 1.5 seconds, then shows title until A or START', () => {
    const { handheld, events } = create()
    handheld.pickUp()
    handheld.pickUp()
    advance(handheld, BOOT_SECONDS - TICK)
    expect(handheld.mode).toBe('boot')
    handheld.update(TICK)
    expect(handheld.mode).toBe('title')
    expect(handheld.modeTime).toBe(0)
    tap(handheld, 'b')
    advance(handheld, 1)
    expect(handheld.mode).toBe('title')
    handheld.putDown()
    handheld.pickUp()
    expect(handheld.mode).toBe('title')
    expect(events.filter((event) => event.kind === 'boot')).toHaveLength(1)
  })

  it.each<Button>(['a', 'start'])('%s skips boot, starts, pauses and resumes through the mode table', (button) => {
    const { handheld, events } = create()
    handheld.pickUp()
    tap(handheld, button)
    expect(handheld.mode).toBe('title')
    expect(handheld.run).toBeNull()
    tap(handheld, button)
    expect(handheld.mode).toBe('run')
    expect(events.at(-1)).toEqual({ kind: 'start' })
    const run = handheld.run
    tap(handheld, 'start')
    expect(handheld.mode).toBe('paused')
    expect(events.at(-1)).toEqual({ kind: 'pause' })
    const frozen = JSON.stringify(run)
    const demoTime = handheld.demo.time
    advance(handheld, 1)
    expect(JSON.stringify(run)).toBe(frozen)
    expect(handheld.demo.time).toBe(demoTime)
    expect(handheld.modeTime).toBeCloseTo(1)
    tap(handheld, button)
    expect(handheld.mode).toBe('run')
    expect(handheld.run).toBe(run)
    expect(events.at(-1)).toEqual({ kind: 'resume' })
    expect(handheld.modeTime).toBe(0)
  })

  it('keeps a put-down run frozen and picks it up paused', () => {
    const { handheld, events } = playing()
    tap(handheld)
    handheld.update(TICK)
    const run = handheld.run
    const frozen = JSON.stringify(run)
    handheld.putDown()
    expect(handheld.mode).toBe('sleep')
    expect(events.at(-1)).toEqual({ kind: 'pause' })
    advance(handheld, 3)
    expect(JSON.stringify(run)).toBe(frozen)
    expect(handheld.demo.time).toBeCloseTo(3)
    handheld.pickUp()
    expect(handheld.mode).toBe('paused')
    expect(handheld.run).toBe(run)
    tap(handheld)
    handheld.update(TICK)
    expect(handheld.mode).toBe('run')
    expect(run?.time).toBeCloseTo(TICK * 2)
  })

  it('keeps a paused fall when put down, and returns finished runs to title', () => {
    const { handheld } = playing()
    const run = handheld.run
    if (!run) throw new Error('Expected a run')
    run.lives = 1
    run.obstacles.push({ kind: 'dumbbell', x: HERO_X + 5, y: GROUND_Y - 7, smashed: null })
    handheld.update(TICK)
    expect(run.state).toBe('falling')
    handheld.putDown()
    advance(handheld, 2)
    handheld.pickUp()
    expect(handheld.mode).toBe('paused')
    expect(run.state).toBe('falling')
    tap(handheld)
    advance(handheld, 0.9)
    expect(handheld.mode).toBe('over')
    handheld.putDown()
    handheld.pickUp()
    expect(handheld.mode).toBe('title')
  })

  it('pauses on blur, drops pending jumps, and otherwise leaves each mode alone', () => {
    const { handheld, events } = playing()
    tap(handheld)
    handheld.releaseAll()
    handheld.pause()
    expect(handheld.mode).toBe('paused')
    expect(events.at(-1)).toEqual({ kind: 'pause' })
    const count = events.length
    handheld.pause()
    expect(events).toHaveLength(count)
    tap(handheld)
    handheld.update(TICK)
    expect(handheld.run?.hero.y).toBe(0)
    for (const mode of ['sleep', 'boot', 'title', 'paused', 'over'] satisfies HandheldMode[]) {
      handheld.mode = mode
      handheld.modeTime = 0.25
      handheld.pause()
      expect(handheld.mode).toBe(mode)
      expect(handheld.modeTime).toBe(0.25)
    }
  })

  it('marks the visit booted even if put down during the boot animation', () => {
    const { handheld } = create()
    handheld.pickUp()
    handheld.putDown()
    handheld.pickUp()
    expect(handheld.mode).toBe('title')
  })

  it('enters results only after falling settles and locks restarting for 0.8 seconds', () => {
    const { handheld, events } = playing()
    finish(handheld)
    const previous = handheld.run
    expect(handheld.mode).toBe('over')
    expect(handheld.modeTime).toBe(0)
    expect(events.at(-2)).toEqual({ kind: 'over' })
    expect(events.at(-1)?.kind).toBe('result')
    handheld.press('held-too-early', 'a')
    tap(handheld, 'start')
    advance(handheld, RESULT_LOCK - TICK)
    expect(handheld.mode).toBe('over')
    tap(handheld)
    expect(handheld.run).toBe(previous)
    handheld.update(TICK)
    handheld.press('held-too-early', 'a')
    expect(handheld.mode).toBe('over')
    handheld.release('held-too-early')
    handheld.press('held-too-early', 'a')
    expect(handheld.mode).toBe('run')
    expect(handheld.run).not.toBe(previous)
    expect(handheld.record).toBe(false)
    advance(handheld, 0.1)
    expect(handheld.run?.hero.y).toBe(0)
  })

  it('also restarts results with START after the lock', () => {
    const { handheld } = playing()
    finish(handheld)
    advance(handheld, RESULT_LOCK)
    tap(handheld, 'start')
    expect(handheld.mode).toBe('run')
  })
})

describe('Handheld input sources', () => {
  it('consumes each A that skips, starts or resumes until its own release', () => {
    const { handheld, events } = create()
    handheld.pickUp()
    handheld.press('skip', 'a')
    handheld.press('skip', 'a')
    expect(handheld.mode).toBe('title')
    handheld.press('start', 'a')
    advance(handheld, 0.1)
    expect(handheld.run?.hero.y).toBe(0)
    handheld.pause()
    handheld.press('resume', 'a')
    advance(handheld, 0.1)
    expect(handheld.run?.hero.y).toBe(0)
    expect(events.some((event) => event.kind === 'jump')).toBe(false)
    handheld.release('resume')
    handheld.press('resume', 'a')
    handheld.update(TICK)
    expect(handheld.run?.hero.y).toBeGreaterThan(0)
    expect(events.at(-1)).toEqual({ kind: 'jump' })
    handheld.release('resume')
    handheld.update(TICK)
    expect(handheld.run?.hero.vy).toBeLessThan(125)
  })

  it('lets a second A source jump while the starting source is still held', () => {
    const { handheld } = create()
    handheld.pickUp()
    tap(handheld)
    handheld.press('pointer:1', 'a')
    tap(handheld, 'a', 'Space')
    handheld.update(TICK)
    expect(handheld.run?.hero.y).toBeGreaterThan(0)
    handheld.update(TICK)
    expect(handheld.run?.hero.vy).toBeLessThan(125)
  })

  it('holds B on one source while tapping A on another, then returns to duck', () => {
    const { handheld } = playing()
    handheld.press('ArrowDown', 'b')
    handheld.update(TICK)
    expect(handheld.run?.hero.pose).toBe('duck')
    tap(handheld, 'a', 'pointer:1')
    handheld.update(TICK)
    expect(handheld.run?.hero.pose).toBe('jump')
    advance(handheld, 0.4)
    expect(handheld.run?.hero.pose).toBe('duck')
    handheld.release('ArrowDown')
    handheld.update(TICK)
    expect(handheld.run?.hero.pose).toBe('run')
  })

  it('holds each button until every contributing source releases it', () => {
    const { handheld } = playing()
    handheld.press('Space', 'a')
    handheld.press('gamepad:0', 'a')
    handheld.update(TICK)
    handheld.release('Space')
    handheld.update(TICK)
    expect(handheld.run?.hero.vy).toBeGreaterThan(250)
    handheld.release('gamepad:0')
    handheld.update(TICK)
    expect(handheld.run?.hero.vy).toBeLessThan(125)
    advance(handheld, 0.5)
    handheld.press('ArrowDown', 'b')
    handheld.press('pointer:2', 'b')
    handheld.release('ArrowDown')
    handheld.update(TICK)
    expect(handheld.run?.hero.pose).toBe('duck')
    handheld.release('pointer:2')
    handheld.update(TICK)
    expect(handheld.run?.hero.pose).toBe('run')
  })

  it('ignores repeated downs, including START auto-repeat while paused', () => {
    const { handheld, events } = playing()
    handheld.press('Space', 'a')
    handheld.update(TICK)
    for (let i = 0; i < 45; i++) {
      handheld.press('Space', 'a')
      handheld.update(TICK)
    }
    expect(events.filter((event) => event.kind === 'jump')).toHaveLength(1)
    handheld.press('Enter', 'start')
    handheld.press('Enter', 'start')
    expect(handheld.mode).toBe('paused')
    handheld.release('Enter')
    handheld.press('Enter', 'start')
    expect(handheld.mode).toBe('run')
    handheld.update(TICK)
    expect(handheld.run?.hero.y).toBe(0)
  })

  it('releaseAll cancels the held buttons and a pending sub-frame tap', () => {
    const { handheld } = playing()
    tap(handheld)
    handheld.press('down', 'b')
    handheld.releaseAll()
    handheld.release('unknown')
    handheld.update(TICK)
    expect(handheld.run?.hero.pose).toBe('run')
    expect(handheld.run?.hero.y).toBe(0)
  })
})

describe('Handheld clock and events', () => {
  it('accumulates partial frames and consumes jumpPressed on the first fixed step only', () => {
    const { handheld, events } = playing()
    tap(handheld)
    handheld.update(TICK / 2)
    expect(handheld.run?.time).toBe(0)
    expect(events.some((event) => event.kind === 'jump')).toBe(false)
    handheld.update(TICK / 2)
    handheld.update(0.1)
    expect(handheld.run?.time).toBeCloseTo(TICK * 7)
    expect(events.filter((event) => event.kind === 'jump')).toHaveLength(1)
  })

  it('clamps background frames to 0.1 seconds for both modes and runs', () => {
    const { handheld } = create()
    handheld.pickUp()
    handheld.update(30)
    expect(handheld.modeTime).toBeCloseTo(0.1)
    expect(handheld.mode).toBe('boot')
    tap(handheld)
    tap(handheld)
    handheld.update(30)
    expect(handheld.run?.time).toBeCloseTo(0.1)
    expect(handheld.modeTime).toBeCloseTo(0.1)
    handheld.update(0)
    handheld.update(-1)
    expect(handheld.run?.time).toBeCloseTo(0.1)
  })

  it('retains remaining fixed steps when a timer changes mode inside a frame', () => {
    const { handheld } = create()
    handheld.pickUp()
    advance(handheld, BOOT_SECONDS - TICK * 2)
    handheld.update(TICK * 6)
    expect(handheld.mode).toBe('title')
    expect(handheld.modeTime).toBeCloseTo(TICK * 4)
  })

  it('produces the same simulation under different render frame grouping', () => {
    const first = playing().handheld
    const second = playing().handheld
    tap(first)
    tap(second)
    advance(first, 1)
    for (let i = 0; i < 10; i++) second.update(0.1)
    expect(JSON.stringify(first.run)).toBe(JSON.stringify(second.run))
    expect(first.modeTime).toBe(second.modeTime)
  })

  it('fires start synchronously inside the press that creates the run', () => {
    let insidePress = false
    let heardStart = false
    const handheld = new Handheld({
      storage: null,
      onEvent: (event) => {
        if (event.kind === 'start') {
          heardStart = true
          expect(insidePress).toBe(true)
          expect(handheld.mode).toBe('run')
          expect(handheld.run).not.toBeNull()
        }
      },
    })
    handheld.pickUp()
    tap(handheld)
    insidePress = true
    handheld.press('Space', 'a')
    insidePress = false
    expect(heardStart).toBe(true)
  })

  it('uses injected randomness once per run without letting the demo consume it', () => {
    const random = vi.fn().mockReturnValueOnce(0.1).mockReturnValueOnce(0.9)
    const handheld = new Handheld({ storage: null, random, onEvent: () => {} })
    advance(handheld, 2)
    expect(random).not.toHaveBeenCalled()
    handheld.pickUp()
    tap(handheld)
    tap(handheld)
    expect(random).toHaveBeenCalledTimes(1)
    finish(handheld)
    advance(handheld, RESULT_LOCK)
    tap(handheld)
    expect(random).toHaveBeenCalledTimes(2)
  })
})

describe('Handheld records', () => {
  it.each([null, '', 'junk', '12m', '-1', '1.5', 'NaN', 'Infinity', '1e3', ' 42 ', '9007199254740992'])('treats unreadable storage %s as zero', (value) => {
    const getItem = vi.fn(() => value)
    const { handheld } = create({ getItem, setItem: vi.fn() })
    expect(handheld.best).toBe(0)
    expect(getItem).toHaveBeenCalledWith('flight.console.best')
  })

  it('reads integer metres and saves an improved result with its record flag', () => {
    const setItem = vi.fn()
    const { handheld, events } = playing({ getItem: () => '42', setItem })
    expect(handheld.best).toBe(42)
    const meters = finish(handheld, 100)
    expect(handheld.record).toBe(true)
    expect(handheld.best).toBe(meters)
    expect(setItem).toHaveBeenCalledWith('flight.console.best', String(meters))
    expect(events.at(-1)).toEqual({ kind: 'result', meters, best: meters, record: true })
  })

  it('does not save tied, lower or zero results', () => {
    for (const best of [0, 43, 100]) {
      const setItem = vi.fn()
      const { handheld } = playing({ getItem: () => String(best), setItem })
      const run = handheld.run
      if (!run) throw new Error('Expected a run')
      // Start at the end of a stationary fall to exercise exact result values.
      run.state = 'falling'
      run.distance = (best === 100 ? 42 : best) * PX_PER_METER
      advance(handheld, 0.9)
      expect(handheld.record).toBe(false)
      expect(handheld.best).toBe(best)
      expect(setItem).not.toHaveBeenCalled()
    }
  })

  it('carries on when storage throws on read or write, retaining this visit\'s best', () => {
    const { handheld, events } = playing({
      getItem: () => { throw new Error('Blocked read') },
      setItem: () => { throw new Error('Blocked write') },
    })
    expect(handheld.best).toBe(0)
    expect(() => finish(handheld, 90)).not.toThrow()
    expect(handheld.mode).toBe('over')
    expect(handheld.record).toBe(true)
    expect(handheld.best).toBeGreaterThanOrEqual(90)
    expect(events.at(-1)?.kind).toBe('result')
    handheld.putDown()
    handheld.pickUp()
    expect(handheld.best).toBeGreaterThanOrEqual(90)
  })
})

describe('Handheld music', () => {
  it('plays only for a running game, brightens during ice cream, and stops for every other state', () => {
    const { handheld } = create()
    expect(handheld.music).toBe('off')
    handheld.pickUp()
    expect(handheld.music).toBe('off')
    tap(handheld)
    expect(handheld.music).toBe('off')
    tap(handheld)
    expect(handheld.music).toBe('normal')
    const run = handheld.run
    if (!run) throw new Error('Expected a run')
    run.hero.invincible = 5
    expect(handheld.music).toBe('bright')
    handheld.pause()
    expect(handheld.music).toBe('off')
    tap(handheld)
    expect(handheld.music).toBe('bright')
    run.hero.invincible = 0
    expect(handheld.music).toBe('normal')
    handheld.putDown()
    expect(handheld.music).toBe('off')
    handheld.pickUp()
    expect(handheld.music).toBe('off')
    tap(handheld)
    run.lives = 1
    run.obstacles.push({ kind: 'dumbbell', x: HERO_X + 5, y: GROUND_Y - 7, smashed: null })
    handheld.update(TICK)
    expect(handheld.mode).toBe('run')
    expect(run.state).toBe('falling')
    expect(handheld.music).toBe('off')
    advance(handheld, 0.9)
    expect(handheld.mode).toBe('over')
    expect(handheld.music).toBe('off')
  })
})
