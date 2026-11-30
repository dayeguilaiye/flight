/** A short wooden room: independent reflections, with progressively less high-frequency energy. */
export function createDeskRoomImpulse(context: BaseAudioContext): AudioBuffer {
  const duration = 2
  const preDelay = 0.012
  const { sampleRate } = context
  const impulse = context.createBuffer(2, Math.ceil(duration * sampleRate), sampleRate)
  const firstReflection = Math.round(preDelay * sampleRate)

  for (let channel = 0; channel < 2; channel += 1) {
    const samples = impulse.getChannelData(channel)
    let filtered = 0
    let energy = 0

    for (let index = firstReflection; index < samples.length; index += 1) {
      const time = (index - firstReflection) / sampleRate
      const progress = time / (duration - preDelay)
      const cutoff = 5600 * (650 / 5600) ** progress
      const smoothing = 1 - Math.exp(-2 * Math.PI * cutoff / sampleRate)
      filtered += smoothing * (Math.random() * 2 - 1 - filtered)
      const envelope = Math.exp(-3.8 * time)
        * Math.min(time / 0.008, 1)
        * Math.min((duration - preDelay - time) / 0.02, 1)
      samples[index] = filtered * envelope
      energy += samples[index] ** 2
    }

    // Unit energy keeps the wet control consistent across context sample rates.
    const scale = 1 / Math.sqrt(energy)
    for (let index = firstReflection; index < samples.length; index += 1) {
      samples[index] *= scale
    }
  }

  return impulse
}
