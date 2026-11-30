/**
 * Light foley for the desk toys: short noise and sine gestures, quiet next to
 * the keyboard and the console. Everything goes through the desk's room bus.
 */
export type Foley =
  | 'switch'
  | 'blinds'
  | 'sip'
  | 'refill'
  | 'rustle'
  | 'whoosh'
  | 'land'
  | 'peel'
  | 'stick'
  | 'puff'
  | 'chime'

/** What a recipe needs from the synth: nodes it owns die with the sound. */
export type FoleyKit = {
  context: BaseAudioContext
  output: AudioNode
  own<T extends AudioNode>(node: T): T
  start(source: AudioScheduledSourceNode, at: number, until: number): void
  /** A looping white-noise source. */
  noise(): AudioBufferSourceNode
}

type Burst = {
  at: number
  duration: number
  filter: BiquadFilterType
  frequency: number
  /** Optional sweep of the filter to this frequency over the burst. */
  sweepTo?: number
  q?: number
  peak: number
  attack?: number
  /** 'decay' falls exponentially from the peak; 'swell' rises and falls. */
  shape?: 'decay' | 'swell'
}

const SILENT = 0.0001

function burst(kit: FoleyKit, { at, duration, filter, frequency, sweepTo, q = 0.7, peak, attack = 0.0008, shape = 'decay' }: Burst) {
  const { context } = kit
  const source = kit.noise()
  const band = kit.own(context.createBiquadFilter())
  const envelope = kit.own(context.createGain())
  const end = at + duration
  band.type = filter
  band.Q.value = q
  band.frequency.setValueAtTime(frequency, at)
  if (sweepTo) band.frequency.exponentialRampToValueAtTime(sweepTo, end)
  envelope.gain.setValueAtTime(0, at)
  if (shape === 'decay') {
    envelope.gain.linearRampToValueAtTime(peak, at + attack)
    envelope.gain.exponentialRampToValueAtTime(SILENT, end)
  } else {
    envelope.gain.linearRampToValueAtTime(peak, at + duration * 0.4)
    envelope.gain.linearRampToValueAtTime(0, end)
  }
  source.connect(band).connect(envelope).connect(kit.output)
  kit.start(source, at, end + 0.005)
}

function tone(kit: FoleyKit, at: number, frequency: number, duration: number, peak: number) {
  const { context } = kit
  const oscillator = kit.own(context.createOscillator())
  const envelope = kit.own(context.createGain())
  oscillator.frequency.value = frequency
  envelope.gain.setValueAtTime(0, at)
  envelope.gain.linearRampToValueAtTime(peak, at + 0.006)
  envelope.gain.exponentialRampToValueAtTime(SILENT, at + duration)
  oscillator.connect(envelope).connect(kit.output)
  kit.start(oscillator, at, at + duration + 0.005)
}

/** Tiny clicks at random moments across a span, like slats knocking or glue letting go. */
function clatter(kit: FoleyKit, at: number, span: number, count: number, frequency: number, peak: number, accelerate = false) {
  for (let index = 0; index < count; index += 1) {
    const position = accelerate ? Math.sqrt(Math.random()) : Math.random()
    burst(kit, {
      at: at + position * span,
      duration: 0.008 + Math.random() * 0.01,
      filter: 'bandpass',
      frequency: frequency * (0.7 + Math.random() * 0.6),
      q: 3,
      peak: peak * (0.4 + Math.random() * 0.6),
    })
  }
}

/** Peaks land between about −24 dBFS (switch, chime) and −34 dBFS (dust): quieter than a piano note at −16. */
export function playFoley(kind: Foley, kit: FoleyKit) {
  const now = kit.context.currentTime
  switch (kind) {
    case 'switch':
      // A push switch: down, then the spring brings it back.
      burst(kit, { at: now, duration: 0.014, filter: 'bandpass', frequency: 3200, q: 1.2, peak: 0.115 })
      burst(kit, { at: now, duration: 0.03, filter: 'lowpass', frequency: 900, peak: 0.06 })
      burst(kit, { at: now + 0.075, duration: 0.012, filter: 'bandpass', frequency: 2400, q: 1.2, peak: 0.067 })
      break
    case 'blinds':
      burst(kit, { at: now, duration: 0.75, filter: 'bandpass', frequency: 1800, q: 0.7, peak: 0.017, shape: 'swell' })
      clatter(kit, now + 0.05, 0.65, 16, 4200, 0.1)
      burst(kit, { at: now + 0.78, duration: 0.05, filter: 'lowpass', frequency: 1300, peak: 0.11 })
      break
    case 'sip':
      burst(kit, { at: now, duration: 0.3, filter: 'bandpass', frequency: 520, sweepTo: 1400, q: 2, peak: 0.1, shape: 'swell' })
      // Set back down on the coaster: a dull ceramic tap.
      burst(kit, { at: now + 0.5, duration: 0.035, filter: 'lowpass', frequency: 650, peak: 0.2 })
      tone(kit, now + 0.5, 1930, 0.14, 0.012)
      tone(kit, now + 0.5, 2960, 0.09, 0.0065)
      break
    case 'refill':
      // A pour: the pitch of the filling mug rises.
      burst(kit, { at: now, duration: 1.1, filter: 'bandpass', frequency: 380, sweepTo: 1150, q: 6, peak: 0.14, shape: 'swell' })
      burst(kit, { at: now, duration: 1.05, filter: 'highpass', frequency: 3000, peak: 0.019, shape: 'swell' })
      break
    case 'rustle':
      clatter(kit, now, 0.38, 12, 5200, 0.06)
      burst(kit, { at: now, duration: 0.4, filter: 'highpass', frequency: 2600, peak: 0.02, shape: 'swell' })
      break
    case 'whoosh':
      burst(kit, { at: now, duration: 0.55, filter: 'bandpass', frequency: 1500, sweepTo: 340, q: 1.4, peak: 0.1, shape: 'swell' })
      break
    case 'land':
      burst(kit, { at: now, duration: 0.03, filter: 'lowpass', frequency: 1800, peak: 0.075 })
      burst(kit, { at: now + 0.02, duration: 0.14, filter: 'highpass', frequency: 2600, peak: 0.016 })
      break
    case 'peel':
      clatter(kit, now, 0.24, 26, 3800, 0.1, true)
      break
    case 'stick':
      burst(kit, { at: now, duration: 0.045, filter: 'lowpass', frequency: 520, peak: 0.12 })
      burst(kit, { at: now, duration: 0.01, filter: 'highpass', frequency: 3500, peak: 0.017 })
      break
    case 'puff':
      burst(kit, { at: now, duration: 0.5, filter: 'bandpass', frequency: 1300, q: 0.5, peak: 0.022, shape: 'swell' })
      break
    case 'chime':
      tone(kit, now, 880, 0.7, 0.032)
      tone(kit, now, 1760, 0.35, 0.009)
      tone(kit, now + 0.09, 1318.5, 0.8, 0.029)
      tone(kit, now + 0.09, 2637, 0.4, 0.007)
      break
  }
}
