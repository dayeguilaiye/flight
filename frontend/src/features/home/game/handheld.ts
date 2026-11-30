import { autopilot, Runner, TICK } from './runner'
import type { RunnerEvent, RunnerInput } from './runner'

export const BOOT_SECONDS = 1.5
export const RESULT_LOCK = 0.8
export type HandheldMode = 'sleep' | 'boot' | 'title' | 'run' | 'paused' | 'over'
export type Button = 'a' | 'b' | 'start'
export type HandheldEvent =
  | RunnerEvent
  | { kind: 'boot' }
  | { kind: 'start' }
  | { kind: 'pause' }
  | { kind: 'resume' }
  | { kind: 'result'; meters: number; best: number; record: boolean }

const BEST_KEY = 'flight.console.best'

/**
 * Mode changes happen inside presses so start can unlock audio in the original
 * user gesture. Consumed A sources stay quarantined until their own release;
 * a second finger can still jump while the first holds the starting button.
 */
export class Handheld {
  mode: HandheldMode = 'sleep'
  modeTime = 0
  run: Runner | null = null
  demo: Runner
  best = 0
  record = false

  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null
  private readonly onEvent: (event: HandheldEvent) => void
  private readonly random: () => number
  private readonly sources = new Map<string, Button>()
  private readonly consumed = new Set<string>()
  private readonly input: RunnerInput = { jump: false, duck: false, jumpPressed: false }
  private booted = false
  private accumulator = 0

  constructor(options: {
    storage: Pick<Storage, 'getItem' | 'setItem'> | null
    onEvent: (event: HandheldEvent) => void
    random?: () => number
  }) {
    this.storage = options.storage
    this.onEvent = options.onEvent
    this.random = options.random ?? Math.random
    this.demo = new Runner(0x666c6967, { demo: true })
    try {
      const value = this.storage?.getItem(BEST_KEY)
      if (value && /^\d+$/.test(value)) {
        const best = Number(value)
        if (Number.isSafeInteger(best)) this.best = best
      }
    } catch {
      // Blocked site data should not prevent a visit's runs or records.
    }
  }

  private enter(mode: HandheldMode) {
    this.mode = mode
    this.modeTime = 0
    this.input.jumpPressed = false
  }

  pickUp() {
    if (this.mode !== 'sleep') return
    if (!this.booted) {
      this.booted = true
      this.enter('boot')
      this.onEvent({ kind: 'boot' })
    } else {
      this.enter(this.run && this.run.state !== 'over' ? 'paused' : 'title')
    }
  }

  putDown() {
    if (this.mode === 'sleep') return
    const wasRunning = this.mode === 'run'
    this.releaseAll()
    this.enter('sleep')
    if (wasRunning) this.onEvent({ kind: 'pause' })
  }

  pause() {
    if (this.mode !== 'run') return
    for (const [source, button] of this.sources) {
      if (button === 'a') this.consumed.add(source)
    }
    this.enter('paused')
    this.onEvent({ kind: 'pause' })
  }

  press(source: string, button: Button) {
    if (this.mode === 'sleep' || this.sources.has(source)) return
    this.sources.set(source, button)
    if (button === 'b') return

    if (this.mode === 'run') {
      if (button === 'start') this.pause()
      else this.input.jumpPressed = true
      return
    }

    if (button === 'a') this.consumed.add(source)
    switch (this.mode) {
      case 'boot':
        this.enter('title')
        break
      case 'title':
        this.start()
        break
      case 'paused':
        this.enter('run')
        this.onEvent({ kind: 'resume' })
        break
      case 'over':
        if (this.modeTime + 1e-9 >= RESULT_LOCK) this.start()
        break
    }
  }

  private start() {
    this.run = new Runner(Math.floor(this.random() * 4294967296))
    this.record = false
    this.enter('run')
    this.onEvent({ kind: 'start' })
  }

  release(source: string) {
    this.sources.delete(source)
    this.consumed.delete(source)
  }

  releaseAll() {
    this.sources.clear()
    this.consumed.clear()
    this.input.jump = false
    this.input.duck = false
    this.input.jumpPressed = false
  }

  update(dt: number) {
    this.accumulator += Math.min(0.1, Math.max(0, dt))
    while (this.accumulator + 1e-9 >= TICK) {
      this.accumulator = Math.max(0, this.accumulator - TICK)
      this.modeTime += TICK
      switch (this.mode) {
        case 'sleep':
          this.demo.tick(autopilot(this.demo))
          break
        case 'boot':
          if (this.modeTime + 1e-9 >= BOOT_SECONDS) this.enter('title')
          break
        case 'run':
          this.stepRun()
          break
        case 'title':
        case 'paused':
        case 'over':
          break
      }
    }
  }

  private stepRun() {
    const run = this.run
    if (!run) return
    this.input.jump = false
    this.input.duck = false
    for (const [source, button] of this.sources) {
      if (button === 'a' && !this.consumed.has(source)) this.input.jump = true
      if (button === 'b') this.input.duck = true
    }
    const events = run.tick(this.input)
    this.input.jumpPressed = false
    for (const event of events) {
      this.onEvent(event)
      if (event.kind === 'over') {
        this.record = run.meters > this.best && run.meters > 0
        if (this.record) {
          this.best = run.meters
          try {
            this.storage?.setItem(BEST_KEY, String(this.best))
          } catch {
            // Keep this visit's best even when storage refuses the write.
          }
        }
        this.releaseAll()
        this.enter('over')
        this.onEvent({ kind: 'result', meters: run.meters, best: this.best, record: this.record })
      }
    }
  }

  get music(): 'off' | 'normal' | 'bright' {
    if (this.mode !== 'run' || this.run?.state !== 'running') return 'off'
    return this.run.hero.invincible > 0 ? 'bright' : 'normal'
  }
}
