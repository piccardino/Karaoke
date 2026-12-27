import { Score, note } from './pitch.js'

// Keep the live roster separate from the final standings. An audience member
// without a microphone must not affect a singer's score.
const colors = [
  '#69f4da',
  '#ff9add',
  '#ffce76',
  '#87caff',
  '#eea47c',
  '#b8ec86',
  '#cbb3ff',
  '#ff868e',
  '#a6fffc',
  '#d6e660',
  '#89adff',
  '#ffbde3',
  '#ffa957',
]
export class Session {
  lastTime = null
  singers = new Map()
  final = null
  disconnected = new Map()

  join(id, name, token) {
    if (this.singers.has(id)) return
    const key = typeof token === 'string' && /^[a-f0-9]{32}$/.test(token) ? token : null
    const score = this.disconnected.get(key)?.score ?? new Score()
    this.disconnected.delete(key)
    const color =
      colors.find((color) => ![...this.singers.values()].some((s) => s.color === color)) || colors[0]
    this.singers.set(id, {
      color,
      trail: [],
      name: String(name || 'Ospite').slice(0, 20),
      key,
      score,
      hz: 0,
      active: false,
    })
  }

  leave(id) {
    const singer = this.singers.get(id)
    if (!singer) return
    this.singers.delete(id)
    if (!this.final && singer.key && singer.score.frames) {
      this.disconnected.set(singer.key, singer)
      if (this.disconnected.size > 12) this.disconnected.delete(this.disconnected.keys().next().value)
    }
  }

  reset() {
    this.final = null
    this.lastTime = null
    this.disconnected.clear()
    for (const singer of this.singers.values()) {
      singer.score = new Score()
      singer.trail = []
      singer.hz = 0
      singer.last = singer.voicedAt = undefined
    }
  }

  setMic(id, enabled) {
    const singer = this.singers.get(id)
    if (!singer || singer.active === enabled) return false
    singer.voicedAt = undefined
    singer.active = enabled
    singer.hz = 0
    return true
  }

  read(id, hz, now) {
    const singer = this.singers.get(id)
    if (!singer || this.final) return
    singer.hz = Number.isFinite(hz) && hz >= 65 && hz <= 1100 ? hz : 0
    singer.last = now
    if (singer.hz) {
      singer.voicedAt = now
      singer.lastNote = note(singer.hz)
    }
  }

  live(now, playing) {
    return [...this.singers.values()]
      .filter((s) => s.active || s.score.sung)
      .map((s) => {
        // Keep a short visual hold through consonants, independent of grading.
        const singing = !!(playing && s.active && now - s.voicedAt < 300)
        return {
          name: s.name,
          active: s.active,
          singing,
          points: s.score.result()?.points ?? null,
          color: s.color,
          combo: s.score.combo,
          feedback: singing ? s.score.feedback || s.lastNote : '',
        }
      })
      .sort((a, b) => Number(b.singing) - Number(a.singing) || Number(b.active) - Number(a.active))
  }

  sample(reference, now, time = now / 1000, start) {
    if (this.final) return
    if (this.lastTime !== null) {
      const delta = time - this.lastTime
      if (delta >= 0 && delta < 0.04) return
      if (delta < 0 || delta > 0.45) {
        for (const s of [...this.singers.values(), ...this.disconnected.values()]) {
          s.score.jump()
          s.trail = []
        }
      }
    }
    this.lastTime = time
    for (const singer of this.singers.values()) {
      if (!singer.active && !singer.score.frames) continue
      const fresh = singer.active && now - singer.last < 250
      const hz = fresh ? singer.hz : 0
      singer.score.sample(hz, reference, time, start)
      singer.trail.push({ time, hz, reference })
      if (singer.trail.length > 24) singer.trail.shift()
    }
    for (const singer of this.disconnected.values()) singer.score.sample(0, reference, time, start)
  }

  results() {
    return (
      this.final ??
      [...this.singers.values(), ...this.disconnected.values()]
        .filter((s) => s.score.frames || s.active)
        .map((s) => ({ name: s.name, result: s.score.result() }))
        .sort((a, b) => (b.result?.points ?? -1) - (a.result?.points ?? -1))
        .slice(0, 13)
    )
  }

  finish() {
    if (this.final) return this.final
    for (const s of [...this.singers.values(), ...this.disconnected.values()]) s.score.closeChunk()
    this.final = this.results()
    return this.final
  }
}
