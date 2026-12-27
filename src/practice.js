import { lineAt } from './lyrics.js'
import { frequency } from './instruments.js'
import { note } from './pitch.js'

// Follow the same time base as the score. Positive lyric offsets affect imported text only.
export function practiceView(melody) {
  const canvas = document.getElementById('pianoRoll')
  const target = document.getElementById('targetNote')
  const upcoming = document.getElementById('nextNote')
  const ctx = canvas.getContext('2d')
  const keys = melody.map((n) => n.key)
  const low = Math.min(...keys),
    high = Math.max(...keys)
  const y = (key) => 215 - ((key - low) * 190) / Math.max(1, high - low)
  const cursor = 180
  let last
  return (time) => {
    if (last === time) return
    last = time
    const idx = lineAt(melody, time)
    const now = melody[idx],
      next = melody[idx + 1]
    const sounding = now && now.end > time
    const waiting = !sounding && next && next.time - (now?.end ?? 0) > 1.5
    target.textContent = sounding
      ? note(frequency(now.key))
      : waiting
        ? 'Entra tra ' + Math.ceil(next.time - time) + ' s'
        : 'Pausa'
    upcoming.textContent = next ? 'Prossima nota · ' + note(frequency(next.key)) : 'Fine melodia'
    ctx.clearRect(0, 0, 900, 240)
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = '#ffffff14'
      ctx.fillRect(0, 24 + i * 48, 900, 2)
    }
    const x = (t) => cursor + (t - time) * 180
    for (let i = Math.max(0, lineAt(melody, time - 1)); i < melody.length; i++) {
      const n = melody[i]
      if (x(n.time) > 900) break
      ctx.fillStyle = i === idx && time < n.end ? '#74ffdb' : n.time > time ? '#c5a3ff' : '#67537d'
      ctx.beginPath()
      ctx.roundRect(
        x(n.time),
        y(n.key) - 7,
        Math.max(5, x(Math.min(n.end, melody[i + 1]?.time ?? n.end)) - x(n.time) - 3),
        14,
        7,
      )
      ctx.fill()
    }
    ctx.fillStyle = '#fff'
    ctx.fillRect(cursor - 1.5, 0, 3, 240)
  }
}
