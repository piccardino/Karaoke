// Reader for the bundled Keynata CC0 files only (format 1, fixed tempo and track layout).
// Piano and melody share a channel, so keeping their tracks separate is essential.
export function readArrangement(bytes) {
  const view = new DataView(bytes)
  let pos = 0,
    limit = bytes.byteLength
  function check(ok) {
    if (!ok) throw Error('Base MIDI non valida')
  }
  function byte() {
    check(pos < limit)
    return view.getUint8(pos++)
  }
  function short() {
    return byte() * 256 + byte()
  }
  function long() {
    return short() * 65536 + short()
  }
  function variable() {
    let n = 0
    for (let i = 0; i < 4; i++) {
      const b = byte()
      n = n * 128 + (b & 127)
      if (b < 128) return n
    }
    throw Error('Evento MIDI non valido')
  }
  check(limit <= 100000 && long() === 0x4d546864 && long() === 6 && short() === 1 && short() === 6)
  const ppq = short(),
    parts = []
  let seconds = 0,
    duration = 0
  for (let i = 0; i < 6; i++) {
    limit = bytes.byteLength
    check(long() === 0x4d54726b)
    const length = long()
    limit = pos + length
    check(limit <= bytes.byteLength)
    const notes = [],
      down = new Map()
    let ticks = 0,
      running = 0
    while (pos < limit) {
      ticks += variable()
      let status = byte()
      if (status < 128) {
        pos--
        status = running
      }
      if (status === 255) {
        const type = byte(),
          size = variable()
        if (type === 81) {
          check(i === 0 && ticks === 0 && size === 3 && ppq > 0)
          seconds = (byte() * 65536 + short()) / 1000000 / ppq
        } else pos += size
        check(pos <= limit)
        running = 0
        continue
      }
      running = status
      const kind = status >> 4,
        key = byte()
      if (kind === 12) continue
      const velocity = byte()
      if (kind === 14) continue
      check((kind === 8 || kind === 9) && seconds > 0 && key < 128 && velocity < 128)
      const time = ticks * seconds
      if (kind === 9 && velocity) {
        const event = { time, key, velocity }
        notes.push(event)
        if (!down.has(key)) down.set(key, [])
        down.get(key).push(event)
      } else {
        const event = down.get(key)?.shift()
        check(event && event.time < time && time < 240)
        event.end = time
        duration = Math.max(duration, time)
      }
    }
    check(notes.every((n) => n.end))
    parts.push(notes)
  }
  const [, , bass, chords, melody, drums] = parts
  check(pos === bytes.byteLength && melody.length && drums.length && chords.length && bass.length)
  return { bass, chords, melody, drums, duration: duration + 1 }
}

export const rate = 24000
export const frequency = (key) => 440 * 2 ** ((key - 69) / 12)

// Generate short instrument samples once per pitch, then mix both stems on the same clock.
function instrument(part, key, length) {
  const drum = part === 'drums',
    bass = part === 'bass'
  const out = new Float32Array(length)
  const f = frequency(key),
    tau = 2 * Math.PI
  let seed = 12345,
    prev = 0
  for (let i = 0; i < length; i++) {
    const t = i / rate
    let value
    if (drum) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = seed / 2147483648 - 1
      const hiss = noise - prev
      prev = noise
      if (key === 36)
        value = 0.72 * Math.sin(tau * (51 * t + 2 * (1 - Math.exp(-60 * t)))) * Math.exp(-14 * t)
      else if (key === 38 || key === 48)
        value =
          (0.34 * Math.sin(tau * (key === 38 ? 180 : 125) * t) + noise * (key === 38 ? 0.4 : 0.08)) *
          Math.exp(-19 * t)
      else value = hiss * (key === 49 ? 0.16 : 0.11) * Math.exp(-(key === 42 ? 50 : key === 49 ? 5 : 12) * t)
    } else {
      const angle = tau * f * t
      const body = Math.sin(angle) + 0.35 * Math.sin(2.001 * angle) + 0.13 * Math.sin(3.002 * angle)
      const attack = Math.exp(-9 * t) * (0.18 * Math.sin(4.01 * angle) + 0.11 * Math.sin(5.02 * angle))
      value = (body + attack) * Math.exp(-(bass ? 1.6 : 2.1) * t) * Math.min(1, t * 280)
    }
    out[i] = value
  }
  return out
}

export function render(arrangement) {
  const length = Math.ceil(arrangement.duration * rate)
  const mix = new Float32Array(length),
    guide = new Float32Array(length)
  for (const [part, gain] of Object.entries({ bass: 0.32, chords: 0.13, drums: 0.85, melody: 0.34 })) {
    const output = part === 'melody' ? guide : mix
    const samples = new Map()
    const release = part === 'drums' ? 0.04 : 0.14
    const frames = (n) => Math.round((part === 'drums' ? 0.9 : n.end - n.time + release) * rate)
    const lengths = new Map()
    for (const n of arrangement[part]) lengths.set(n.key, Math.max(lengths.get(n.key) || 0, frames(n)))
    for (const n of arrangement[part]) {
      const start = Math.round(n.time * rate)
      const size = frames(n)
      if (!samples.has(n.key)) samples.set(n.key, instrument(part, n.key, lengths.get(n.key)))
      const wave = samples.get(n.key)
      const count = Math.min(size, wave.length, length - start)
      const scale = (gain * n.velocity) / 110
      for (let j = 0; j < count; j++) {
        output[start + j] += wave[j] * scale * Math.min(1, (count - j) / (release * rate))
      }
    }
  }
  let peak = 0
  for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(mix[i]) + Math.abs(guide[i]))
  const gain = 0.94 / Math.max(0.5, peak)
  for (let i = 0; i < length; i++) {
    mix[i] *= gain
    guide[i] *= gain
  }
  return { mix, guide, rate, melody: arrangement.melody }
}

// Mono PCM export. The guide is deliberately excluded from the backing track.
export function wav(samples, sampleRate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const word = (p, v) => view.setUint16(p, v, true)
  const dword = (p, v) => view.setUint32(p, v, true)
  view.setUint32(0, 0x52494646)
  dword(4, view.byteLength - 8)
  view.setUint32(8, 0x57415645)
  view.setUint32(12, 0x666d7420)
  dword(16, 16)
  word(20, 1)
  word(22, 1)
  dword(24, sampleRate)
  dword(28, sampleRate * 2)
  word(32, 2)
  word(34, 16)
  view.setUint32(36, 0x64617461)
  dword(40, samples.length * 2)
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + 2 * i, Math.round(samples[i] * 32767), true)
  return view.buffer
}
