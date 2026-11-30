import { createDeskRoomImpulse } from './deskReverb'
import { playFoley, type Foley } from './foley'

export type DeskVoice = 'piano' | 'electricPiano' | 'chip'

export type ChipWave = 'pulse12' | 'pulse25' | 'pulse50' | 'triangle' | 'noise'
export type ChipChannel = 'music' | 'effects'

export type ChipNote = {
  /** Start on the audio clock returned by now(). */
  at: number
  wave: ChipWave
  /** Hz; for noise, the sample-and-hold clock rate. */
  frequency: number
  /** Exponential pitch glide over the note's duration. */
  glideTo?: number
  /** Seconds, including attack and release. */
  duration: number
  /** 0–1, relative within the chip voice. */
  volume: number
}

export type DeskSynth = {
  /** Current time on the shared audio clock. */
  now(): number
  chip(notes: ReadonlyArray<ChipNote>, channel: ChipChannel): void
  /** Fade sounding notes and cancel queued notes in this channel. */
  silenceChip(channel: ChipChannel): void
  noteOn(midi: number, velocity: number): void
  noteOff(midi: number): void
  allNotesOff(): void
  setPitchBend(semitones: number): void
  setSustain(down: boolean): void
  setVoice(voice: DeskVoice): void
  setReverb(amount: number): void
  setMuted(muted: boolean): void
  keyClick(): void
  pageTurn(duration: number, speed: number): void
  /** A short sound for a desk toy. */
  foley(kind: Foley): void
  dispose(): void
}

type Sound = {
  own<T extends AudioNode>(node: T): T
  start(source: AudioScheduledSourceNode, at: number, until?: number): void
  stop(at: number): void
  dispose(): void
}

type Voice = {
  sound: Sound
  amplitude: GainNode
  pitches: Array<{ param: AudioParam, offset: number }>
  release: number
  releasedOrder: number | null
  stopAt: number
}

type ChipVoice = {
  sound: Sound
  gate: GainNode
  at: number
}

const stealRelease = 0.008
const bendGlide = 0.01
const controlRamp = 0.02
const noiseHold = 8
// DC-free pulses have different peaks, including Fourier ringing. Equalize
// them here without changing the keyboard's unnormalized 25% pulse.
const chipWaveGain: Record<ChipWave, number> = {
  pulse12: 0.5,
  pulse25: 0.59,
  pulse50: 0.84,
  triangle: 1,
  noise: 0.8,
}

function ramp(param: AudioParam, value: number, now: number, duration: number) {
  // Firefox has no cancelAndHoldAtTime; holding the current value works everywhere.
  param.cancelScheduledValues(now)
  param.setValueAtTime(param.value, now)
  param.linearRampToValueAtTime(value, now + duration)
}

/** The caller resumes the context from a user gesture, including on iOS. */
export function createDeskAudioContext(): AudioContext {
  return new AudioContext({ latencyHint: 'interactive' })
}

export function createDeskSynth(
  context: BaseAudioContext,
  options: { maxVoices?: number } = {},
): DeskSynth {
  const maxVoices = options.maxVoices ?? 16
  const voices = new Map<number, Voice>()
  const sounding = new Set<Voice>()
  const sounds = new Set<Sound>()
  const waves = new Map<'piano' | 'pulse12' | 'pulse25' | 'pulse50', PeriodicWave>()
  const chipVoices: Record<ChipChannel, Set<ChipVoice>> = {
    music: new Set(),
    effects: new Set(),
  }
  let selectedVoice: DeskVoice = 'piano'
  let bend = 0
  let sustain = false
  let muted = false
  let reverb = 0.2
  let releaseOrder = 0
  let disposed = false
  let noise: AudioBuffer | undefined
  let chipNoise: AudioBuffer | undefined
  let bus: { input: GainNode, dry: GainNode, wet: GainNode, headroom: GainNode, master: GainNode } | undefined
  let electricBus: GainNode | undefined

  function createSound(onEnded: () => void = () => {}): Sound {
    const nodes: AudioNode[] = []
    const sources = new Map<AudioScheduledSourceNode, number>()
    let ended = false
    const sound: Sound = {
      own(node) {
        nodes.push(node)
        return node
      },
      start(source, at, until = Infinity) {
        sources.set(source, until)
        source.addEventListener('ended', () => {
          sources.delete(source)
          if (sources.size === 0) sound.dispose()
        }, { once: true })
        source.start(at)
        if (Number.isFinite(until)) source.stop(until)
      },
      stop(at) {
        for (const [source, until] of sources) {
          // A new stop replaces an earlier one, so never extend a short attack layer.
          if (at < until) {
            source.stop(at)
            sources.set(source, at)
          }
        }
      },
      dispose() {
        if (ended) return
        ended = true
        sound.stop(context.currentTime)
        for (const node of nodes) node.disconnect()
        sounds.delete(sound)
        onEnded()
      },
    }
    sounds.add(sound)
    return sound
  }

  function roomMix() {
    const wet = reverb ** 1.6
    return { dry: 1 - 0.12 * wet, wet: 0.32 * wet }
  }

  function getBus() {
    if (bus) return bus
    const sound = createSound()
    const input = sound.own(context.createGain())
    const dry = sound.own(context.createGain())
    const wet = sound.own(context.createGain())
    const room = sound.own(context.createConvolver())
    const headroom = sound.own(context.createGain())
    const limiter = sound.own(context.createWaveShaper())
    const master = sound.own(context.createGain())
    const mix = roomMix()
    dry.gain.value = mix.dry
    wet.gain.value = mix.wet
    master.gain.value = muted ? 0 : 1
    room.normalize = false
    room.buffer = createDeskRoomImpulse(context)

    // Quiet notes come out about 3 dB louder (phone speakers need it); the
    // shaper clamps beyond ±2.9. A 0.9 ceiling leaves space for the
    // oversampling filter's reconstruction peaks.
    headroom.gain.value = 0.35
    limiter.curve = Float32Array.from({ length: 4097 }, (_, index) => {
      const input = index / 2048 - 1
      return 0.9 * Math.tanh(4 * input / 0.9)
    })
    limiter.oversample = '2x'
    input.connect(dry).connect(headroom)
    input.connect(room).connect(wet).connect(headroom)
    headroom.connect(limiter).connect(master).connect(context.destination)
    bus = { input, dry, wet, headroom, master }
    return bus
  }

  function getElectricBus() {
    if (electricBus) return electricBus
    const output = getBus().input
    const sound = createSound()
    const input = sound.own(context.createGain())
    const dcBlock = sound.own(context.createBiquadFilter())
    const left = sound.own(context.createGain())
    const right = sound.own(context.createGain())
    const stereo = sound.own(context.createChannelMerger(2))
    const tremolo = sound.own(context.createOscillator())
    const leftDepth = sound.own(context.createGain())
    const rightDepth = sound.own(context.createGain())
    left.gain.value = 0.86
    right.gain.value = 0.86
    leftDepth.gain.value = 0.14
    rightDepth.gain.value = -0.14
    tremolo.frequency.value = 4.5
    // A 1:1 FM pair can put energy at DC; keep it out of the room and limiter.
    dcBlock.type = 'highpass'
    dcBlock.frequency.value = 20
    dcBlock.Q.value = 0.5
    input.connect(dcBlock)
    dcBlock.connect(left).connect(stereo, 0, 0)
    dcBlock.connect(right).connect(stereo, 0, 1)
    stereo.connect(output)
    tremolo.connect(leftDepth).connect(left.gain)
    tremolo.connect(rightDepth).connect(right.gain)
    sound.start(tremolo, context.currentTime)
    electricBus = input
    return input
  }

  function getWave(kind: 'piano' | 'chip' | 'pulse12' | 'pulse25' | 'pulse50') {
    const key = kind === 'chip' ? 'pulse25' : kind
    const existing = waves.get(key)
    if (existing) return existing
    const real = new Float32Array(65)
    const imaginary = new Float32Array(65)
    if (key === 'piano') {
      imaginary.set([0, 1, 0.3, 0.13, 0.055, 0.025, 0.012, 0.006])
    } else {
      const duty = { pulse12: 0.125, pulse25: 0.25, pulse50: 0.5 }[key]
      // Fourier coefficients of a centered pulse, with its DC term removed.
      for (let harmonic = 1; harmonic < real.length; harmonic += 1) {
        real[harmonic] = 4 * Math.sin(Math.PI * harmonic * duty) / (Math.PI * harmonic)
      }
    }
    const wave = context.createPeriodicWave(real, imaginary, { disableNormalization: key !== 'piano' })
    waves.set(key, wave)
    return wave
  }

  function getNoise() {
    if (!noise) {
      noise = context.createBuffer(1, context.sampleRate, context.sampleRate)
      const samples = noise.getChannelData(0)
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = Math.random() * 2 - 1
      }
    }
    return noise
  }

  function noiseSource(sound: Sound) {
    const source = sound.own(context.createBufferSource())
    source.buffer = getNoise()
    source.loop = true
    return source
  }

  function getChipNoise() {
    if (chipNoise) return chipNoise
    // A maximal 15-bit LFSR repeats after 32767 clocks. Holding each bit for
    // eight samples keeps resampling edges short compared with the plateau.
    chipNoise = context.createBuffer(1, 32767 * noiseHold, context.sampleRate)
    const samples = chipNoise.getChannelData(0)
    let register = 0x4a35
    for (let index = 0; index < samples.length; index += noiseHold) {
      samples.fill((register & 1) * 2 - 1, index, index + noiseHold)
      register = (register >> 1) | (((register ^ (register >> 1)) & 1) << 14)
    }
    return chipNoise
  }

  function chip(notes: ReadonlyArray<ChipNote>, channel: ChipChannel) {
    if (disposed || notes.length === 0) return
    const output = getBus().headroom
    for (const note of notes) {
      if (note.wave === 'noise') getChipNoise()
      else if (note.wave !== 'triangle') getWave(note.wave)
    }
    for (const note of notes) {
      const at = Math.max(note.at, context.currentTime)
      const end = at + note.duration
      const sound = createSound(() => chipVoices[channel].delete(voice))
      const amplitude = sound.own(context.createGain())
      // A separate gate leaves the scheduled envelope intact during a stop,
      // including a stop halfway through its attack or release.
      const gate = sound.own(context.createGain())
      const voice: ChipVoice = { sound, gate, at }
      chipVoices[channel].add(voice)
      amplitude.connect(gate).connect(output)
      // About 0.30 peak for a full-volume effect and 10 dB less per music voice:
      // rendered offline, the loop peaks near −16 dBFS, effects at −9 to −16 dBFS,
      // and a burst of effects over the loop stays below −5 dBFS.
      const peak = note.volume * chipWaveGain[note.wave] * (channel === 'effects' ? 0.22 : 0.07)
      amplitude.gain.setValueAtTime(0, at)
      amplitude.gain.linearRampToValueAtTime(peak, at + Math.min(0.0015, note.duration / 4))
      amplitude.gain.setValueAtTime(peak, end - Math.min(0.012, note.duration / 3))
      amplitude.gain.linearRampToValueAtTime(0, end)

      if (note.wave === 'noise') {
        const source = sound.own(context.createBufferSource())
        source.buffer = getChipNoise()
        source.loop = true
        const rate = noiseHold / context.sampleRate
        source.playbackRate.setValueAtTime(note.frequency * rate, at)
        if (note.glideTo !== undefined) source.playbackRate.exponentialRampToValueAtTime(note.glideTo * rate, end)
        source.connect(amplitude)
        sound.start(source, at, end)
      } else {
        const source = sound.own(context.createOscillator())
        if (note.wave === 'triangle') source.type = 'triangle'
        else source.setPeriodicWave(getWave(note.wave))
        source.frequency.setValueAtTime(note.frequency, at)
        if (note.glideTo !== undefined) source.frequency.exponentialRampToValueAtTime(note.glideTo, end)
        source.connect(amplitude)
        sound.start(source, at, end)
      }
    }
  }

  function silenceChip(channel: ChipChannel) {
    const now = context.currentTime
    for (const voice of chipVoices[channel]) {
      if (voice.at >= now) voice.sound.dispose()
      else {
        voice.gate.gain.setValueAtTime(1, now)
        voice.gate.gain.linearRampToValueAtTime(0, now + stealRelease)
        voice.sound.stop(now + stealRelease)
      }
    }
    chipVoices[channel].clear()
  }

  function stopVoice(voice: Voice, duration: number) {
    const now = context.currentTime
    const stopAt = now + duration
    if (stopAt >= voice.stopAt) return
    ramp(voice.amplitude.gain, 0, now, duration)
    voice.stopAt = stopAt
    voice.sound.stop(stopAt)
  }

  function retire(midi: number, voice: Voice) {
    stopVoice(voice, stealRelease)
    voices.delete(midi)
  }

  function noteOff(midi: number) {
    const voice = voices.get(midi)
    if (!voice || voice.releasedOrder !== null) return
    voice.releasedOrder = releaseOrder++
    if (!sustain) stopVoice(voice, voice.release)
  }

  function noteOn(midi: number, velocity: number) {
    if (disposed) return
    if (velocity === 0) {
      noteOff(midi)
      return
    }
    const previous = voices.get(midi)
    if (previous) retire(midi, previous)
    if (voices.size >= maxVoices) {
      let oldest: [number, Voice] | undefined
      for (const entry of voices) {
        if (!oldest || (entry[1].releasedOrder !== null
          && (oldest[1].releasedOrder === null || entry[1].releasedOrder < oldest[1].releasedOrder))) {
          oldest = entry
        }
      }
      if (oldest) retire(...oldest)
    }

    const frequency = 440 * 2 ** ((midi - 69) / 12)
    const output = selectedVoice === 'electricPiano' ? getElectricBus() : getBus().input
    // Prepare the lazy tables before timestamping the attack, especially on phones.
    if (selectedVoice !== 'electricPiano') getWave(selectedVoice)
    if (selectedVoice === 'piano') getNoise()
    const now = context.currentTime
    const sound = createSound(() => {
      sounding.delete(voice)
      if (voices.get(midi) === voice) voices.delete(midi)
    })
    const amplitude = sound.own(context.createGain())
    const voice: Voice = {
      sound,
      amplitude,
      pitches: [],
      release: { piano: 0.22, electricPiano: 0.36, chip: 0.045 }[selectedVoice],
      releasedOrder: null,
      stopAt: Infinity,
    }
    const gain = amplitude.gain
    const strength = velocity ** 0.8
    gain.setValueAtTime(0, now)

    function oscillator(ratio = 1, offset = 0) {
      const node = sound.own(context.createOscillator())
      node.frequency.setValueAtTime(Math.min(frequency * ratio, context.sampleRate * 0.4), now)
      node.detune.setValueAtTime(bend * 100 + offset, now)
      voice.pitches.push({ param: node.detune, offset })
      return node
    }

    if (selectedVoice === 'piano') {
      const filter = sound.own(context.createBiquadFilter())
      const pan = sound.own(context.createStereoPanner())
      filter.type = 'lowpass'
      filter.Q.value = 0.5
      filter.frequency.setValueAtTime(1200 + 2300 * velocity, now)
      filter.frequency.exponentialRampToValueAtTime(650 + 850 * velocity, now + 1)
      pan.pan.value = Math.max(-0.3, Math.min(0.3, (midi - 60) / 80))
      filter.connect(amplitude).connect(pan).connect(output)
      // Upper notes lose more energy to beating and damping over a typical key press.
      const peak = 0.1 * strength * 2 ** ((midi - 60) / 48)
      const tail = 3.6 * 2 ** ((60 - midi) / 36)
      gain.linearRampToValueAtTime(peak, now + 0.008)
      gain.exponentialRampToValueAtTime(peak * 0.66, now + 0.22)
      gain.exponentialRampToValueAtTime(peak * 0.0001, now + tail)
      gain.linearRampToValueAtTime(0, now + tail + 0.02)
      voice.stopAt = now + tail + 0.02
      for (const offset of [-2.5, 2.5]) {
        const tone = oscillator(1, offset)
        tone.setPeriodicWave(getWave('piano'))
        tone.connect(filter)
        sound.start(tone, now, voice.stopAt)
      }

      const felt = noiseSource(sound)
      const feltFilter = sound.own(context.createBiquadFilter())
      const feltEnvelope = sound.own(context.createGain())
      feltFilter.type = 'lowpass'
      feltFilter.frequency.value = 550
      feltFilter.Q.value = 0.5
      feltEnvelope.gain.setValueAtTime(0, now)
      feltEnvelope.gain.linearRampToValueAtTime(0.18 * velocity, now + 0.001)
      feltEnvelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.04)
      feltEnvelope.gain.linearRampToValueAtTime(0, now + 0.045)
      felt.connect(feltFilter).connect(feltEnvelope).connect(amplitude)
      sound.start(felt, now, now + 0.045)
    } else if (selectedVoice === 'electricPiano') {
      amplitude.connect(output)
      const carrier = oscillator()
      const modulator = oscillator()
      const depth = sound.own(context.createGain())
      // Detuning both oscillators also scales the carrier's FM excursion, preserving its index.
      depth.gain.setValueAtTime(frequency * (1.2 + 2.4 * velocity), now)
      depth.gain.setTargetAtTime(frequency * 0.35, now, 0.12)
      modulator.connect(depth).connect(carrier.frequency)
      carrier.connect(amplitude)
      const peak = 0.14 * strength * (1 + 0.12 * (1 - velocity))
      const tail = 5 * 2 ** ((60 - midi) / 48)
      gain.linearRampToValueAtTime(peak, now + 0.004)
      gain.exponentialRampToValueAtTime(peak * 0.72, now + 0.18)
      gain.exponentialRampToValueAtTime(peak * 0.0001, now + tail)
      gain.linearRampToValueAtTime(0, now + tail + 0.02)
      voice.stopAt = now + tail + 0.02
      sound.start(carrier, now, voice.stopAt)
      sound.start(modulator, now, voice.stopAt)

      const tine = oscillator(14)
      const tineEnvelope = sound.own(context.createGain())
      tineEnvelope.gain.setValueAtTime(0, now)
      tineEnvelope.gain.linearRampToValueAtTime(0.12 * velocity, now + 0.001)
      tineEnvelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.055)
      tineEnvelope.gain.linearRampToValueAtTime(0, now + 0.06)
      tine.connect(tineEnvelope).connect(amplitude)
      sound.start(tine, now, now + 0.06)
    } else {
      const tone = oscillator()
      const filter = sound.own(context.createBiquadFilter())
      const vibrato = sound.own(context.createOscillator())
      const depth = sound.own(context.createGain())
      tone.setPeriodicWave(getWave('chip'))
      filter.type = 'lowpass'
      filter.frequency.value = 4800
      filter.Q.value = 0.5
      tone.connect(filter).connect(amplitude).connect(output)
      const peak = 0.085 * strength
      gain.linearRampToValueAtTime(peak, now + 0.002)
      gain.exponentialRampToValueAtTime(peak * 0.65, now + 0.07)
      vibrato.frequency.value = 5.5
      depth.gain.setValueAtTime(0, now)
      depth.gain.setValueAtTime(0, now + 0.22)
      depth.gain.linearRampToValueAtTime(7, now + 0.42)
      vibrato.connect(depth).connect(tone.detune)
      sound.start(tone, now)
      sound.start(vibrato, now)
    }
    voices.set(midi, voice)
    sounding.add(voice)
  }

  return {
    now: () => context.currentTime,
    chip,
    silenceChip,
    noteOn,
    noteOff,
    allNotesOff() {
      sustain = false
      for (const voice of voices.values()) {
        if (voice.releasedOrder === null) voice.releasedOrder = releaseOrder++
        stopVoice(voice, voice.release)
      }
    },
    setPitchBend(semitones) {
      bend = semitones
      for (const voice of sounding) {
        for (const { param, offset } of voice.pitches) {
          ramp(param, bend * 100 + offset, context.currentTime, bendGlide)
        }
      }
    },
    setSustain(down) {
      sustain = down
      if (!down) {
        for (const voice of voices.values()) {
          if (voice.releasedOrder !== null) stopVoice(voice, voice.release)
        }
      }
    },
    setVoice(voice) {
      selectedVoice = voice
    },
    setReverb(amount) {
      reverb = amount
      if (!bus) return
      const mix = roomMix()
      ramp(bus.dry.gain, mix.dry, context.currentTime, controlRamp)
      ramp(bus.wet.gain, mix.wet, context.currentTime, controlRamp)
    },
    setMuted(value) {
      muted = value
      if (bus) ramp(bus.master.gain, muted ? 0 : 1, context.currentTime, controlRamp)
    },
    keyClick() {
      if (disposed) return
      const output = getBus().input
      const sound = createSound()
      const source = noiseSource(sound)
      const filter = sound.own(context.createBiquadFilter())
      const envelope = sound.own(context.createGain())
      const now = context.currentTime
      filter.type = 'highpass'
      filter.frequency.value = 1700
      filter.Q.value = 0.5
      envelope.gain.setValueAtTime(0, now)
      envelope.gain.linearRampToValueAtTime(0.006, now + 0.0008)
      envelope.gain.exponentialRampToValueAtTime(0.00001, now + 0.01)
      envelope.gain.linearRampToValueAtTime(0, now + 0.014)
      source.connect(filter).connect(envelope).connect(output)
      sound.start(source, now, now + 0.014)
    },
    pageTurn(duration, speed) {
      if (disposed || duration <= 0) return
      const output = getBus().input
      const sound = createSound()
      const source = noiseSource(sound)
      const filter = sound.own(context.createBiquadFilter())
      const texture = sound.own(context.createGain())
      const envelope = sound.own(context.createGain())
      const now = context.currentTime
      const end = now + duration
      const peak = 0.01 + 0.015 * speed
      filter.type = 'bandpass'
      filter.Q.value = 0.65
      filter.frequency.setValueAtTime(650 + 1500 * speed, now)
      filter.frequency.linearRampToValueAtTime(450 + 800 * speed, end)
      texture.gain.value = 0.8
      for (let at = now + 0.02; at < end - 0.02; at += 0.03 + Math.random() * 0.04) {
        texture.gain.setValueAtTime(0.7, at)
        texture.gain.linearRampToValueAtTime(1.25, at + 0.002)
        texture.gain.exponentialRampToValueAtTime(0.8, at + 0.012)
      }
      envelope.gain.setValueAtTime(0, now)
      envelope.gain.linearRampToValueAtTime(peak * 0.6, now + duration * 0.18)
      envelope.gain.linearRampToValueAtTime(peak, now + duration * 0.55)
      envelope.gain.linearRampToValueAtTime(0, end)
      source.connect(filter).connect(texture).connect(envelope).connect(output)
      sound.start(source, now, end)

      const flap = noiseSource(sound)
      const flapFilter = sound.own(context.createBiquadFilter())
      const flapEnvelope = sound.own(context.createGain())
      const flapDuration = Math.min(0.065, duration * 0.15)
      flapFilter.type = 'lowpass'
      flapFilter.frequency.value = 180 + 120 * speed
      flapFilter.Q.value = 0.5
      flapEnvelope.gain.setValueAtTime(0, now)
      flapEnvelope.gain.setValueAtTime(0, end - flapDuration)
      flapEnvelope.gain.linearRampToValueAtTime(0.018 + 0.008 * speed, end - flapDuration * 0.75)
      flapEnvelope.gain.linearRampToValueAtTime(0, end)
      flap.connect(flapFilter).connect(flapEnvelope).connect(output)
      sound.start(flap, now, end)
    },
    foley(kind) {
      if (disposed) return
      const sound = createSound()
      playFoley(kind, {
        context,
        output: getBus().input,
        own: (node) => sound.own(node),
        start: (source, at, until) => sound.start(source, at, until),
        noise: () => noiseSource(sound),
      })
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const sound of sounds) sound.dispose()
      voices.clear()
      sounding.clear()
      waves.clear()
      noise = undefined
      chipNoise = undefined
      chipVoices.music.clear()
      chipVoices.effects.clear()
      bus = undefined
      electricBus = undefined
    },
  }
}
