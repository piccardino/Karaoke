import { lineAt } from './lyrics.js'
import { frequency } from './instruments.js'
import { note, deviation } from './pitch.js'

// For an isolated vocal stem, analyze only the visible section, in 100 ms steps.
function vocalWindow(reference) {
  let frames = []
  return (time) => {
    const from = Math.floor(time * 10) - 19
    frames = frames.filter((frame) => frame.index >= from && frame.index < from + 60)
    if (frames[0]?.index !== from) frames = []
    for (let i = frames.length; i < 60; i++) {
      const index = from + i,
        t = index / 10
      const hz = t < 0 ? 0 : reference(t)
      frames.push({ index, time: t, hz })
    }
    const notes = []
    for (const frame of frames) {
      if (!frame.hz) continue
      const key = Math.round(69 + 12 * Math.log2(frame.hz / 440))
      const prev = notes.at(-1)
      if (prev?.key === key && frame.time - prev.end < 0.01) prev.end = frame.time + 0.1
      else notes.push({ time: frame.time, end: frame.time + 0.1, key })
    }
    return notes
  }
}

export function practiceView(notes, reference) {
  const canvas = document.getElementById('pianoRoll')
  const target = document.getElementById('targetNote')
  const upcoming = document.getElementById('nextNote')
  const ctx = canvas.getContext('2d')
  const sample = reference && !notes ? vocalWindow(reference) : null
  const guided = !!(notes || sample)
  const keys = notes?.map((n) => n.key) || []
  const low = keys.length ? Math.min(...keys) - 2 : 33,
    high = keys.length ? Math.max(...keys) + 2 : 87
  const clamp = (k) => Math.min(high, Math.max(low, k))
  const y = (key) => 220 - ((clamp(key) - low) * 200) / Math.max(1, high - low)
  const cursor = guided ? 300 : 870
  let last
  return (time, singers, offset = 0) => {
    if (last === time + offset) return
    last = time + offset
    const stamp = time + offset
    const melody = notes || sample?.(time) || []
    const idx = lineAt(melody, stamp)
    const now = melody[idx],
      next = melody[idx + 1]
    const sounding = now && now.end > stamp
    const waiting = !sounding && next && next.time - (now?.end ?? 0) > 1.5
    target.textContent = sounding
      ? note(frequency(now.key))
      : waiting
        ? 'Entra tra ' + Math.ceil(next.time - stamp) + ' s'
        : 'Pausa'
    upcoming.textContent = next ? 'Prossima nota · ' + note(frequency(next.key)) : 'Fine melodia'
    ctx.clearRect(0, 0, 900, 240)
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = '#ffffff14'
      ctx.fillRect(0, 24 + i * 48, 900, 2)
    }
    const x = (t) => cursor + (t - stamp) * 155
    for (let i = Math.max(0, lineAt(melody, stamp - 2)); i < melody.length; i++) {
      const n = melody[i]
      if (x(n.time) > 900) break
      ctx.fillStyle = i === idx && sounding ? '#f7eaff' : n.time > stamp ? '#bd97ff' : '#67537d'
      ctx.beginPath()
      ctx.roundRect(
        x(n.time),
        y(n.key) - 8,
        Math.max(5, x(Math.min(n.end, melody[i + 1]?.time ?? n.end)) - x(n.time) - 3),
        16,
        8,
      )
      ctx.fill()
    }
    ctx.fillStyle = '#ffffffab'
    ctx.fillRect(cursor - 1.5, 0, 3, 240)
    // Keep each singer's last two seconds on the same axis as the target notes.
    const active = [...singers.values()].filter((s) => s.active)
    for (const [index, singer] of active.entries()) {
      // Separate coincident traces by a few pixels so unison remains visible.
      const separation = (index - (active.length - 1) / 2) * Math.min(7, 16 / active.length)
      let previous
      ctx.strokeStyle = ctx.fillStyle = singer.color
      ctx.lineWidth = 7
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (const frame of singer.trail) {
        const age = time - frame.time
        if (!frame.hz || age < 0 || age > 2) {
          previous = null
          continue
        }
        const key = frame.reference
          ? 69 + 12 * Math.log2(frame.reference / 440) + deviation(frame.hz, frame.reference)
          : 69 + 12 * Math.log2(frame.hz / 440)
        const point = { x: cursor - age * (guided ? 155 : 420), y: y(key) + separation }
        if (previous) ctx.lineTo(point.x, point.y)
        else {
          // A single detected frame must leave a mark even before the next point.
          ctx.moveTo(point.x - 1, point.y)
          ctx.lineTo(point.x, point.y)
        }
        previous = point
      }
      ctx.stroke()
      if (previous) {
        ctx.beginPath()
        ctx.arc(previous.x, previous.y, 10, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
}
