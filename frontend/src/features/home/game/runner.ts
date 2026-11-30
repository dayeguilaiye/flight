export const SCREEN_WIDTH = 128
export const SCREEN_HEIGHT = 96
export const HUD_HEIGHT = 10
export const GROUND_Y = 84
export const HERO_X = 20
export const TICK = 1 / 60
export const PX_PER_METER = 16
export const MAX_LIVES = 3

export type ObstacleKind = 'dumbbell' | 'kettlebell' | 'bar'
export type TreatKind = 'iceCream' | 'sausage'
export const TREAT_PRICE: Readonly<Record<TreatKind, number>> = { iceCream: 5, sausage: 7 }
export type HeroPose = 'run' | 'jump' | 'fall' | 'duck' | 'hurt'

export type Hero = {
  /** Height of the feet above the ground line, px. */
  y: number
  /** Vertical speed, px/s, up positive. */
  vy: number
  pose: HeroPose
  /** Run-cycle phase in [0, 1), tied to distance. */
  stride: number
  safe: number
  invincible: number
}

/** Sprite top-left positions in screen pixels; smashed velocity uses screen axes. */
export type Obstacle = {
  kind: ObstacleKind
  x: number
  y: number
  /** Spin is the accumulated rotation in radians. */
  smashed: { vx: number; vy: number; spin: number } | null
}
export type Coin = { x: number; y: number }
export type Treat = { kind: TreatKind; x: number; y: number }
export type Effect = {
  kind: 'sparkle' | 'coin' | 'heart' | 'dust'
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
}
export type RunnerInput = { jump: boolean; duck: boolean; jumpPressed: boolean }
export type RunnerEvent =
  | { kind: 'jump' }
  | { kind: 'land' }
  | { kind: 'coin'; wallet: number }
  | { kind: 'treatAppear'; treat: TreatKind }
  | { kind: 'treat'; treat: TreatKind }
  | { kind: 'hit'; lives: number }
  | { kind: 'smash' }
  | { kind: 'bloom'; stage: number }
  | { kind: 'down' }
  | { kind: 'over' }

const GRAVITY = 1100
const JUMP_SPEED = 300
const JUMP_CUT = 125
const JUMP_BUFFER = 0.12
const FALL_SECONDS = 0.9
const HERO_INSET = 4
const HERO_FOOT_INSET = 3
const SIZE: Readonly<Record<ObstacleKind, { w: number; h: number }>> = {
  dumbbell: { w: 12, h: 7 },
  kettlebell: { w: 10, h: 12 },
  bar: { w: 22, h: 4 },
}
const ARC = [24, 36, 42, 36, 24]
const NO_EVENTS: ReadonlyArray<RunnerEvent> = []
const IDLE = Object.freeze({ jump: false, duck: false, jumpPressed: false })
const JUMP = Object.freeze({ jump: true, duck: false, jumpPressed: true })
const HOLD = Object.freeze({ jump: true, duck: false, jumpPressed: false })
const DUCK = Object.freeze({ jump: false, duck: true, jumpPressed: false })

function pace(time: number) {
  return 66 + 58 * (1 - Math.exp(-time / 50))
}

/**
 * Ballistic steps preserve the 41 px held jump. Even a between-frame tap gets
 * one launch step, then a cut to 125 px/s: a 12 px hop. The narrow body and
 * three-pixel sole let that hop clear a moving dumbbell at the starting pace.
 * Patterns reserve a full jump, landing and reaction space at their arrival
 * speed. Only the explicit pairs share that space.
 */
export class Runner {
  readonly demo: boolean
  state: 'running' | 'falling' | 'over' = 'running'
  time = 0
  distance = 0
  speed = 66
  hero: Hero = { y: 0, vy: 0, pose: 'run', stride: 0, safe: 0, invincible: 0 }
  lives = 2
  wallet = 0
  nextTreat: TreatKind = 'iceCream'
  obstacles: Obstacle[] = []
  coins: Coin[] = []
  treat: Treat | null = null
  effects: Effect[] = []

  private seed: number
  private jumpBuffer = 0
  private nextPatternX = SCREEN_WIDTH + 32
  private fallTime = 0
  private fallSpeed = 0

  // The short look-ahead holds at most two patterns. Recycle their storage so
  // neither scrolling nor spawning creates garbage in the 60 Hz loop.
  private readonly obstaclePool = Array.from({ length: 16 }, (): Obstacle => (
    { kind: 'dumbbell', x: 0, y: 0, smashed: null }
  ))
  private readonly coinPool = Array.from({ length: 64 }, (): Coin => ({ x: 0, y: 0 }))
  private readonly effectPool = Array.from({ length: 64 }, (): Effect => (
    { kind: 'dust', x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 0 }
  ))
  private readonly flightPool = Array.from({ length: 16 }, () => ({ vx: 0, vy: 0, spin: 0 }))
  private readonly treatSlot: Treat = { kind: 'iceCream', x: 0, y: 0 }
  private obstacleSlot = 0
  private coinSlot = 0
  private effectSlot = 0
  private flightSlot = 0

  constructor(seed: number, options: { demo?: boolean } = {}) {
    this.seed = seed | 0
    this.demo = options.demo ?? false
  }

  get meters() {
    return Math.floor(this.distance / PX_PER_METER)
  }

  get bloom() {
    return Math.min(4, Math.floor(this.meters / 80))
  }

  private random() {
    this.seed = (this.seed + 0x6d2b79f5) | 0
    let value = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }

  tick(input: RunnerInput): ReadonlyArray<RunnerEvent> {
    if (this.state === 'over') return NO_EVENTS
    const events: RunnerEvent[] = []
    const bloom = this.bloom
    this.time += TICK
    this.hero.safe = Math.max(0, this.hero.safe - TICK)
    this.hero.invincible = Math.max(0, this.hero.invincible - TICK)

    if (this.state === 'falling') {
      this.fallTime += TICK
      this.speed = this.fallSpeed * Math.max(0, 1 - this.fallTime / FALL_SECONDS)
      this.hero.y = Math.max(0, this.hero.y + this.hero.vy * TICK - GRAVITY * TICK * TICK / 2)
      this.hero.vy = this.hero.y > 0 ? this.hero.vy - GRAVITY * TICK : 0
    } else {
      this.speed = this.demo ? 66 : pace(this.time)
      this.moveHero(input, events)
    }

    const travel = this.speed * TICK
    this.distance += travel
    this.hero.stride = (this.hero.stride + travel / 24) % 1
    this.nextPatternX -= travel
    this.scroll(travel)
    if (this.bloom > bloom) events.push({ kind: 'bloom', stage: this.bloom })

    if (this.state === 'running') {
      this.collect(events)
      this.collide(events)
      if (this.state === 'running') {
        this.offerTreat(events)
        if (this.nextPatternX <= SCREEN_WIDTH + 48) this.spawnPattern()
      }
    } else if (this.fallTime + 1e-9 >= FALL_SECONDS) {
      this.speed = 0
      this.state = 'over'
      events.push({ kind: 'over' })
    }
    return events
  }

  private jump(events: RunnerEvent[]) {
    this.hero.vy = JUMP_SPEED
    this.jumpBuffer = 0
    events.push({ kind: 'jump' })
  }

  private moveHero(input: RunnerInput, events: RunnerEvent[]) {
    if (input.jumpPressed) this.jumpBuffer = JUMP_BUFFER
    if (this.hero.y === 0 && this.jumpBuffer > 0) this.jump(events)

    if (this.hero.y > 0 || this.hero.vy > 0) {
      // A latched tap must retain its launch impulse, including buffered taps.
      if (!input.jump && this.hero.vy !== JUMP_SPEED) this.hero.vy = Math.min(this.hero.vy, JUMP_CUT)
      const gravity = GRAVITY * (input.duck ? 2.5 : 1)
      this.hero.y += this.hero.vy * TICK - gravity * TICK * TICK / 2
      this.hero.vy -= gravity * TICK
      if (this.hero.y <= 0) {
        this.hero.y = 0
        this.hero.vy = 0
        events.push({ kind: 'land' })
        this.burst('dust', HERO_X + 6, GROUND_Y - 1, 2)
        if (this.jumpBuffer > 0) this.jump(events)
      }
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - TICK)
    this.hero.pose = this.hero.y > 0 || this.hero.vy > 0
      ? this.hero.vy > 0 ? 'jump' : 'fall'
      : input.duck ? 'duck' : 'run'
  }

  private scroll(travel: number) {
    let kept = 0
    for (const obstacle of this.obstacles) {
      obstacle.x -= travel
      if (obstacle.smashed) {
        obstacle.x += obstacle.smashed.vx * TICK
        obstacle.y += obstacle.smashed.vy * TICK
        obstacle.smashed.vy += 500 * TICK
        obstacle.smashed.spin += 12 * TICK
      }
      if (obstacle.x + SIZE[obstacle.kind].w > 0 && obstacle.y < SCREEN_HEIGHT + 24) {
        this.obstacles[kept++] = obstacle
      }
    }
    this.obstacles.length = kept
    kept = 0
    for (const coin of this.coins) {
      coin.x -= travel
      if (coin.x + 8 > 0) this.coins[kept++] = coin
    }
    this.coins.length = kept
    if (this.treat) {
      this.treat.x -= travel
      if (this.treat.x + 12 <= 0) this.finishTreat()
    }
    kept = 0
    for (const effect of this.effects) {
      effect.age += TICK
      effect.x += effect.vx * TICK - travel
      effect.y += effect.vy * TICK
      effect.vy += 90 * TICK
      if (effect.age < effect.life) this.effects[kept++] = effect
    }
    this.effects.length = kept
  }

  private touchesPickup(x: number, y: number, w: number, h: number) {
    const duck = this.hero.pose === 'duck'
    return x - 2 < HERO_X + (duck ? 16 : 14) && x + w + 2 > HERO_X
      && y - 2 < GROUND_Y - this.hero.y && y + h + 2 > GROUND_Y - this.hero.y - (duck ? 10 : 16)
  }

  private collect(events: RunnerEvent[]) {
    let kept = 0
    for (const coin of this.coins) {
      if (this.touchesPickup(coin.x, coin.y, 8, 8)) {
        if (!this.demo) this.wallet++
        events.push({ kind: 'coin', wallet: this.wallet })
        this.burst('coin', coin.x + 4, coin.y + 4, 1)
      } else {
        this.coins[kept++] = coin
      }
    }
    this.coins.length = kept
    const treat = this.treat
    if (!this.demo && treat && this.touchesPickup(treat.x, treat.y, 12, treat.kind === 'iceCream' ? 15 : 16)) {
      this.wallet -= TREAT_PRICE[treat.kind]
      if (treat.kind === 'iceCream') this.hero.invincible = 5
      else this.lives = Math.min(MAX_LIVES, this.lives + 1)
      events.push({ kind: 'treat', treat: treat.kind })
      this.burst(treat.kind === 'iceCream' ? 'sparkle' : 'heart', treat.x + 6, treat.y, 4)
      this.finishTreat()
    }
  }

  private collide(events: RunnerEvent[]) {
    const duck = this.hero.pose === 'duck'
    const left = HERO_X + HERO_INSET
    const right = HERO_X + (duck ? 16 : 14) - HERO_INSET
    const top = GROUND_Y - this.hero.y - (duck ? 10 : 16) + 2
    const bottom = GROUND_Y - this.hero.y - HERO_FOOT_INSET
    for (const obstacle of this.obstacles) {
      if (obstacle.smashed) continue
      const size = SIZE[obstacle.kind]
      if (right <= obstacle.x + 1 || left >= obstacle.x + size.w - 1
        || bottom <= (obstacle.kind === 'bar' ? HUD_HEIGHT : obstacle.y + 1)
        || top >= obstacle.y + size.h - 1) continue

      if (this.hero.invincible > 0) {
        const flight = this.flightPool[this.flightSlot++ % this.flightPool.length]
        flight.vx = -65
        flight.vy = -210
        flight.spin = 0
        obstacle.smashed = flight
        events.push({ kind: 'smash' })
        this.burst('sparkle', obstacle.x + size.w / 2, obstacle.y, 4)
      } else if (!this.demo && this.hero.safe === 0) {
        this.lives--
        this.hero.safe = 1.6
        events.push({ kind: 'hit', lives: this.lives })
        this.burst('dust', HERO_X + 7, GROUND_Y - this.hero.y - 8, 4)
        if (this.lives === 0) {
          this.state = 'falling'
          this.fallSpeed = this.speed
          this.hero.pose = 'hurt'
          this.hero.vy = 150
          events.push({ kind: 'down' })
          break
        }
      }
    }
  }

  private finishTreat() {
    this.nextTreat = this.treat?.kind === 'iceCream' ? 'sausage' : 'iceCream'
    if (this.nextTreat === 'sausage' && this.lives === MAX_LIVES) this.nextTreat = 'iceCream'
    this.treat = null
  }

  private offerTreat(events: RunnerEvent[]) {
    if (this.demo) return
    if (this.nextTreat === 'sausage' && this.lives === MAX_LIVES) this.nextTreat = 'iceCream'
    if (this.treat || this.wallet < TREAT_PRICE[this.nextTreat]) return

    const arrivalSpeed = pace(this.time + 3)
    let x = SCREEN_WIDTH + 16
    for (const obstacle of this.obstacles) {
      if (!obstacle.smashed) x = Math.max(x, obstacle.x + SIZE[obstacle.kind].w + arrivalSpeed * 0.9)
    }
    for (const coin of this.coins) x = Math.max(x, coin.x + 16)
    this.treatSlot.kind = this.nextTreat
    this.treatSlot.x = x
    this.treatSlot.y = GROUND_Y - 38
    this.treat = this.treatSlot
    this.nextPatternX = Math.max(this.nextPatternX, x + 12 + arrivalSpeed * 0.95)
    events.push({ kind: 'treatAppear', treat: this.nextTreat })
    this.burst('sparkle', x + 6, this.treat.y, 3)
  }

  private addObstacle(kind: ObstacleKind, x: number) {
    const obstacle = this.obstaclePool[this.obstacleSlot++ % this.obstaclePool.length]
    obstacle.kind = kind
    obstacle.x = x
    // Bar rows 68–71: a standing head hits it, a ducking head clears it by two rows.
    obstacle.y = kind === 'bar' ? GROUND_Y - 16 : GROUND_Y - SIZE[kind].h
    obstacle.smashed = null
    this.obstacles.push(obstacle)
  }

  private addCoin(x: number, y: number) {
    for (const obstacle of this.obstacles) {
      const size = SIZE[obstacle.kind]
      if (x < obstacle.x + size.w && x + 8 > obstacle.x
        && y < obstacle.y + size.h && y + 8 > (obstacle.kind === 'bar' ? HUD_HEIGHT : obstacle.y)) return
    }
    if (this.treat && x < this.treat.x + 14 && x + 10 > this.treat.x) return
    const coin = this.coinPool[this.coinSlot++ % this.coinPool.length]
    coin.x = x
    coin.y = y
    this.coins.push(coin)
  }

  private spawnPattern() {
    const x = this.nextPatternX
    const choice = this.random()
    const arrivalSpeed = this.demo ? 66 : pace(this.time + 3)
    let kind: ObstacleKind = 'dumbbell'
    let end = x + SIZE.dumbbell.w
    if (!this.demo && this.time >= 25 && choice < 0.2) {
      this.addObstacle('dumbbell', x)
      this.addObstacle('dumbbell', x + 16)
      end = x + 28
    } else if (!this.demo && this.time >= 25 && choice < 0.4) {
      kind = 'bar'
      this.addObstacle('bar', x)
      const next = x + 22 + arrivalSpeed * 0.55 + 10
      this.addObstacle('dumbbell', next)
      end = next + 12
    } else {
      // Each kind keeps its own band, so single dumbbells stay in the mix.
      if (this.time >= 12 && choice < 0.35) kind = 'bar'
      else if (this.time >= 6 && choice > 0.65) kind = 'kettlebell'
      this.addObstacle(kind, x)
      end = x + SIZE[kind].w
    }

    const coins = this.random()
    if (kind === 'bar') {
      for (let i = 0; i < 3; i++) this.addCoin(x - 2 + i * 12, GROUND_Y - 9)
    } else if (coins < 0.5) {
      for (let i = 0; i < ARC.length; i++) this.addCoin(x - 18 + i * 12, GROUND_Y - ARC[i])
    } else {
      for (let i = 0; i < 3; i++) this.addCoin(x - 60 + i * 12, GROUND_Y - (coins < 0.8 ? 9 : 36))
    }
    const gapSeconds = 1.15 + 0.9 * Math.exp(-this.time / 35) + this.random() * 0.35
    this.nextPatternX = end + arrivalSpeed * gapSeconds
  }

  private burst(kind: Effect['kind'], x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) {
      const effect = this.effectPool[this.effectSlot++ % this.effectPool.length]
      effect.kind = kind
      effect.x = x
      effect.y = y
      effect.vx = (i - (count - 1) / 2) * 14
      effect.vy = kind === 'dust' ? -16 - i * 3 : -32 - i * 4
      effect.age = 0
      effect.life = kind === 'dust' ? 0.25 : 0.6
      this.effects.push(effect)
    }
  }
}

/** Uses the same buttons as a visitor; it has no access to the generator's plan. */
export function autopilot(runner: Runner): RunnerInput {
  if (runner.state !== 'running') return IDLE
  if (runner.hero.y > 0 || runner.hero.vy > 0) return HOLD
  let next: Obstacle | null = null
  for (const obstacle of runner.obstacles) {
    if (!obstacle.smashed && obstacle.x + SIZE[obstacle.kind].w - 1 > HERO_X + HERO_INSET
      && (!next || obstacle.x < next.x)) next = obstacle
  }
  if (!next) return IDLE
  // Duck late, as a player would; the attract demo should not crawl toward a far bar.
  if (next.kind === 'bar') return next.x <= HERO_X + 16 + runner.speed * 0.3 ? DUCK : IDLE
  let paired = false
  if (next.kind === 'dumbbell') {
    for (const obstacle of runner.obstacles) {
      if (!obstacle.smashed && obstacle.kind === 'dumbbell' && obstacle.x > next.x && obstacle.x - next.x < 24) paired = true
    }
  }
  return next.x <= HERO_X + 10 + runner.speed * (paired ? 0.08 : 0.14) ? JUMP : IDLE
}
