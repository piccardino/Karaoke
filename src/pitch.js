// YIN with cumulative mean normalization, a noise gate and parabolic refinement.
export function pitch(samples, rate) {
  return yin(samples, rate, 0.008, 0.16, 70)
}

function yin(samples, rate, gate, threshold, minimum) {
  const size = samples.length >> 1
  let energy = 0
  for (let i = 0; i < size; i++) energy += samples[i] ** 2
  if (!size || energy / size < gate ** 2) return 0
  const max = Math.min(size - 1, Math.ceil(rate / minimum) + 1)
  const diff = new Float32Array(max + 1)
  let sum = 0
  for (let lag = 1; lag <= max; lag++) {
    let d = 0
    for (let i = 0; i < size; i++) d += (samples[i] - samples[i + lag]) ** 2
    sum += d
    diff[lag] = sum ? (lag * d) / sum : 1
    const t = lag - 1
    if (t < rate / 1050 || diff[t] > threshold || diff[t] > diff[lag]) continue
    const curvature = diff[t - 1] + diff[lag] - 2 * diff[t]
    const delta = curvature ? (diff[t - 1] - diff[lag]) / (2 * curvature) : 0
    const hz = rate / (t + delta)
    return hz >= minimum && hz <= 1050 ? hz : 0
  }
  return 0
}

// Two overlapping looks at the last 85 ms. Prefer the latest vowel, but
// recover short voiced sounds between ticks. Never carry pitch into a new tick.
export const voiceGate = 0.002
export function voiceDetector(rate) {
  const stride = Math.max(1, Math.floor(rate / 16000))
  const reduced = rate / stride
  const buffer = new Float32Array(Math.round(reduced * 0.085))
  const span = Math.round(reduced * 0.05)
  const recent = buffer.subarray(-span)
  const early = buffer.subarray(0, span)
  const required = buffer.length * stride
  return {
    required,
    level: 0,
    read(samples) {
      let energy = 0
      let index = samples.length - required
      if (index < 0) {
        this.level = 0
        return 0
      }
      for (let i = 0; i < buffer.length; i++) {
        let sum = 0
        for (let j = 0; j < stride; j++) sum += samples[index++]
        buffer[i] = sum / stride
        energy += buffer[i] ** 2
      }
      this.level = Math.sqrt(energy / buffer.length)
      return yin(recent, reduced, voiceGate, 0.24, 65) || yin(early, reduced, voiceGate, 0.24, 65)
    },
  }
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

// Nearest octave, signed so the player can show whether to move up or down.
export function deviation(hz, target) {
  const d = midi(hz) - midi(target)
  return d - 12 * Math.round(d / 12)
}
const clamp = (v) => Math.min(1, Math.max(0, v))
const percent = (v) => Math.round(100 * v)

export class Score {
  frames = 0
  sung = 0
  accuracy = 0
  previous = null
  stable = null
  moves = 0
  guided = false
  chunk = null
  entries = 0
  timing = 0
  held = 0
  combo = 0
  bestCombo = 0
  feedback = ''

  // One chunk per reference note, or per lyric line / three-second window in free mode.
  closeChunk() {
    const c = this.chunk
    if (!c) return
    if (c.timed) {
      this.entries++
      this.timing += c.entry ?? 0
    }
    const good = c.guided
      ? c.hits / c.frames >= 0.7 && c.entry >= 0.5
      : c.frames >= 5 && c.moves > 0 && c.quality / c.frames >= 0.65 && (!c.timed || c.entry >= 0.5)
    this.combo = good ? this.combo + 1 : 0
    this.bestCombo = Math.max(this.bestCombo, this.combo)
    this.chunk = null
  }

  jump() {
    this.closeChunk()
    this.combo = 0
    this.previous = this.stable = null
    this.feedback = ''
  }

  sample(hz, reference, time = this.frames / 10, start) {
    if (reference === 0) {
      this.closeChunk()
      this.previous = this.stable = null
      this.feedback = ''
      return
    }
    const guided = reference > 0
    this.guided = guided
    // An isolated vocal recording has no note boundaries. Detect a new pitch
    // from a change relative to the beginning of the note, ignoring vibrato.
    const c = this.chunk
    const timed = guided || start !== undefined
    if (start === undefined) {
      if (guided) start = c && c.guided && Math.abs(midi(reference) - midi(c.ref)) < 0.8 ? c.start : time
      else start = Math.floor(time / 3) * 3
    }
    if (c && (start !== c.start || guided !== c.guided || timed !== c.timed)) this.closeChunk()
    const current = (this.chunk ??= {
      start,
      guided,
      timed,
      ref: reference,
      frames: 0,
      hits: 0,
      quality: 0,
      moves: 0,
    })
    this.frames++
    current.frames++
    if (!hz) {
      this.previous = null
      this.feedback = ''
      return
    }
    const n = midi(hz)
    this.sung++
    if (guided) {
      const offset = deviation(hz, reference)
      const error = Math.abs(offset)
      this.accuracy += clamp(1 - error / 2)
      this.feedback = error <= 0.5 ? 'Preciso' : offset > 0 ? 'Scendi' : 'Sali'
      if (error <= 1) {
        current.entry ??= clamp(1 - (time - start - 0.15) / 0.35)
        current.hits++
        this.held++
      }
    } else {
      const movement = this.previous === null ? 0 : Math.abs(n - this.previous)
      // LRC marks a line, not a note. Estimate the entrance from a new
      // vocal attack or a change in pitch close to that line's start.
      if (timed && (this.previous === null || movement >= 0.8))
        current.entry ??= clamp(1 - (time - start - 0.25) / 0.5)
      const quality = clamp(1 - Math.max(0, movement - 0.35) / 2)
      current.quality += quality
      this.accuracy += quality
      this.feedback = note(hz)
      // Reward a pitch change only after two close readings, not a random jump.
      if (this.previous !== null && movement <= 0.5) {
        const center = (this.previous + n) / 2
        if (this.stable === null) this.stable = center
        else if (Math.abs(center - this.stable) >= 1) {
          this.stable = center
          current.moves++
          this.moves++
        }
      }
    }
    this.previous = n
  }

  result() {
    if (this.sung < 15) return null
    const accuracy = this.accuracy / this.sung
    const presence = this.sung / this.frames
    const total = this.entries + Number(!!this.chunk?.timed)
    const timing = (this.timing + (this.chunk?.entry ?? 0)) / Math.max(1, total)
    const hold = this.held / this.frames
    const variety = clamp((this.moves * 20) / this.sung)
    const base = accuracy * Math.sqrt(presence)
    const rhythm = total ? 0.85 + 0.15 * timing : 1
    const points = this.guided
      ? 0.6 * base + 0.2 * timing + 0.2 * hold
      : base * (0.4 + 0.6 * variety) * rhythm
    return {
      points: percent(points),
      accuracy: percent(accuracy),
      presence: percent(presence),
      ...(total ? { timing: percent(timing) } : {}),
      ...(this.guided ? { hold: percent(hold) } : { variety: percent(variety) }),
      bestCombo: this.bestCombo,
    }
  }
}
