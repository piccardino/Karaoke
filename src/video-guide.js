import { parseChart } from './chart.js'

// Only the host's own TXT, scoped to an exact video. Never look up by song title.
const key = (id) => 'karaoke.guide.v1.' + id

export function readGuide(id) {
  if (!id) return
  try {
    const saved = JSON.parse(localStorage.getItem(key(id)))
    if (!saved || typeof saved.raw !== 'string' || !Number.isFinite(saved.shift)) return
    const chart = parseChart(saved.raw)
    if (chart) return { ...chart, raw: saved.raw, shift: saved.shift }
  } catch {
    // Private mode, blocked storage or an invalid chart should not block playback.
  }
}

export function saveGuide(id, raw, shift) {
  if (!id) return false
  try {
    if (raw) localStorage.setItem(key(id), JSON.stringify({ raw, shift }))
    else localStorage.removeItem(key(id))
    return true
  } catch {
    return false
  }
}
