// YIN with cumulative mean normalization, a noise gate and parabolic refinement.
export function pitch(samples, rate) {
  const size = samples.length >> 1
  let energy = 0
  for (let i = 0; i < size; i++) energy += samples[i] ** 2
  if (energy / size < 0.000064) return 0
  const max = Math.min(size - 1, Math.ceil(rate / 70))
  const diff = new Float32Array(max + 1)
  let sum = 0
  for (let lag = 1; lag <= max; lag++) {
    let d = 0
    for (let i = 0; i < size; i++) d += (samples[i] - samples[i + lag]) ** 2
    sum += d
    diff[lag] = sum ? (lag * d) / sum : 1
    const t = lag - 1
    if (t < rate / 1050 || diff[t] > 0.16 || diff[t] > diff[lag]) continue
    const curvature = diff[t - 1] + diff[lag] - 2 * diff[t]
    const delta = curvature ? (diff[t - 1] - diff[lag]) / (2 * curvature) : 0
    return rate / (t + delta)
  }
  return 0
}

const midi = (hz) => 69 + 12 * Math.log2(hz / 440)
export function note(hz) {
  if (!hz) return 'In ascolto…'
  const n = Math.round(midi(hz))
  return (
    ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'][n % 12] +
    (Math.floor(n / 12) - 1)
  )
}

export class Score {
  frames = 0
  sung = 0
  accuracy = 0
  previous = null
  sample(hz, reference) {
    // Undefined means free singing. Zero is a rest in an isolated vocal track.
    if (reference === 0) {
      this.previous = null
      return
    }
    this.frames++
    if (!hz) {
      this.previous = null
      return
    }
    const n = midi(hz)
    this.sung++
    if (reference) {
      const distance = Math.abs(n - midi(reference)) % 12
      this.accuracy += Math.max(0, 1 - Math.min(distance, 12 - distance) / 2)
    } else {
      const movement = this.previous === null ? 0 : Math.abs(n - this.previous)
      this.accuracy += Math.max(0, 1 - Math.max(0, movement - 0.35) / 2)
    }
    this.previous = n
  }
  result() {
    if (this.sung < 15) return null
    const accuracy = this.accuracy / this.sung
    const presence = Math.min(1, this.sung / this.frames)
    return {
      points: Math.round(100 * accuracy * Math.sqrt(presence)),
      accuracy: Math.round(accuracy * 100),
      presence: Math.round(presence * 100),
    }
  }
}
