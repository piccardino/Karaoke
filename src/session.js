import { Score } from './pitch.js'

// Keep the live roster separate from the final standings. An audience member
// without a microphone must not affect a singer's score.
export class Session {
  singers = new Map()
  final = null
  disconnected = new Map()

  join(id, name, token) {
    if (this.singers.has(id)) return
    const key = typeof token === 'string' && /^[a-f0-9]{32}$/.test(token) ? token : null
    const score = this.disconnected.get(key)?.score ?? new Score()
    this.disconnected.delete(key)
    this.singers.set(id, { name: String(name || 'Ospite').slice(0, 20), key, score, hz: 0, active: false })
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
    this.disconnected.clear()
    for (const singer of this.singers.values()) {
      singer.score = new Score()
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
    if (singer.hz) singer.voicedAt = now
  }

  live(now, playing) {
    return [...this.singers.values()]
      .filter((s) => s.active || s.score.sung)
      .map((s) => ({
        name: s.name,
        active: s.active,
        singing: !!(playing && s.active && now - s.voicedAt < 600),
        points: s.score.result()?.points ?? null,
      }))
      .sort((a, b) => Number(b.singing) - Number(a.singing) || Number(b.active) - Number(a.active))
  }

  sample(reference, now) {
    if (this.final) return
    for (const singer of this.singers.values()) {
      if (!singer.active && !singer.score.frames) continue
      const fresh = singer.active && now - singer.last < 250
      singer.score.sample(fresh ? singer.hz : 0, reference)
    }
    for (const singer of this.disconnected.values()) singer.score.sample(0, reference)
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
    this.final = this.results()
    return this.final
  }
}
