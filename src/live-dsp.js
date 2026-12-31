// One 128-frame packet is 2.67 ms at 48 kHz. Never build an unbounded playback queue.
export const RATE = 48000
export const BLOCK = 128
export const LIMIT_MS = 20
export const TRIALS = 3
export const WINDOW = 24064

// Different frequency sweeps prevent an echo of the previous trial matching a new probe.
export function probe(trial) {
  const size = 960
  return Float32Array.from({ length: size }, (_, i) => {
    const t = i / RATE
    const f = [700, 3600, 1000][trial]
    const sweep = [3200, -2900, 2200][trial]
    return (
      0.095 * Math.sin((Math.PI * i) / size) ** 2 * Math.sin(2 * Math.PI * t * (f + (0.5 * sweep * i) / size))
    )
  })
}

// Matched filter at 16 kHz. Inputs are already aligned to the same host render clock.
// Search the full window, including slow returns, before deciding whether to enable output.
export function measure(samples, trial) {
  if (samples.length !== WINDOW) return null
  const ref = probe(trial)
  let energy = 0,
    peak = 0,
    lag = 0,
    confidence = 0
  for (let i = 0; i < ref.length; i += 3) energy += ref[i] ** 2
  for (let i = 0; i <= samples.length - ref.length; i += 3) {
    let cross = 0,
      power = 0
    for (let k = 0; k < ref.length; k += 3) {
      const x = samples[i + k]
      cross += x * ref[k]
      power += x * x
    }
    if (Math.abs(cross) > peak) {
      peak = Math.abs(cross)
      lag = i
      confidence = peak / Math.sqrt(energy * power)
    }
  }
  if (confidence < 0.42 || peak < energy * 0.002 || lag < RATE * 0.001) return null
  return (lag * 1000) / RATE
}

export function verdict(times) {
  if (times.length !== TRIALS || !times.every((t) => Number.isFinite(t) && t > 0)) return 'missing'
  const high = Math.max(...times)
  if (high > LIMIT_MS) return 'slow'
  if (high - Math.min(...times) > 5) return 'unstable'
  return 'pass'
}
