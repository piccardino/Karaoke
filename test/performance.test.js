import test from 'node:test'
import assert from 'node:assert/strict'
import { Score } from '../src/pitch.js'
import { Session } from '../src/session.js'
import { parseChart } from '../src/chart.js'
import { wordAt } from '../src/lyrics.js'

test('free singing never ranks two unrelated melodies by their variety', () => {
  for (const swap of [true, false]) {
    const free = new Score()
    const guided = new Score()
    for (let i = 0; i < 200; i++) {
      const expected = Math.floor(i / 10) % 2 ? 247 : 220
      const hz = swap ? 467 - expected : expected
      free.sample(hz)
      guided.sample(hz, expected, i / 10, Math.floor(i / 10))
    }
    assert.equal(free.result(), null)
    assert.equal(guided.result().points, swap ? 0 : 100)
  }
})
test('rhythm favours phrase entries over a drone across breaks or alternating noise', () => {
  const clean = new Score(),
    drone = new Score(),
    jitter = new Score(),
    late = new Score()
  for (let i = 0; i < 120; i++) {
    const start = Math.floor(i / 30) * 3
    const active = i % 30 < 20
    const args = [active ? undefined : 0, i / 10, start]
    clean.sample(active ? 220 : 0, ...args)
    drone.sample(220, ...args)
    jitter.sample(i % 2 ? 220 : 440, ...args)
    late.sample(active && i % 30 > 8 ? 220 : 0, ...args)
  }
  assert.equal(clean.result().points, 100)
  assert.equal(clean.result().accuracy, undefined)
  assert.equal(clean.result().presence, 100)
  assert.equal(clean.result().bestCombo, 4)
  assert.ok(drone.result().points < 50)
  assert.ok(jitter.result().points <= 30)
  assert.ok(late.result().points < 30)
})
test('a timed line estimates entrances without pretending to know the melody', () => {
  const a = new Score(),
    b = new Score()
  for (let i = 0; i < 60; i++) {
    const t = i / 10,
      start = Math.floor(t / 2) * 2
    a.sample(i % 20 < 12 ? 330 : 0, undefined, t, start)
    b.sample(i % 20 >= 8 ? 330 : 0, undefined, t, start)
  }
  assert.equal(a.result().timing, 100)
  assert.equal(b.result().timing, 0)
  assert.ok(a.result().points > b.result().points)
  assert.equal(a.result().hold, undefined)
})
test('guided scoring separates pitch, attack, sustain and rests', () => {
  const perfect = new Score(),
    late = new Score(),
    short = new Score()
  for (let i = 0; i < 40; i++) {
    const t = i / 10,
      start = Math.floor(t)
    perfect.sample(220, 440, t, start)
    late.sample(i % 10 >= 5 ? 440 : 0, 440, t, start)
    short.sample(i % 10 < 5 ? 440 : 0, 440, t, start)
  }
  for (const s of [perfect, late, short]) s.sample(0, 0, 4)
  assert.equal(perfect.result().points, 100)
  assert.equal(perfect.result().bestCombo, 4)
  assert.equal(short.result().hold, 50)
  assert.equal(short.result().timing, 100)
  assert.equal(late.result().timing, 0)
  assert.ok(short.result().points > late.result().points)
  assert.equal(late.result().accuracy, 100)
  assert.equal(late.result().bestCombo, 0)
})
test('two singers have independent feedback, trails, combo breaks and final results', () => {
  const round = new Session()
  for (const id of ['a', 'b']) {
    round.join(id, id)
    round.setMic(id, true)
  }
  for (let i = 0; i < 40; i++) {
    round.read('a', 440, i * 100)
    round.read('b', i < 20 ? 220 : i < 30 ? 400 : 480, i * 100)
    round.sample(440, i * 100, i / 10, Math.floor(i / 10))
    if (i === 22) {
      assert.equal(round.live(i * 100, true)[1].feedback, 'Sali')
      assert.equal(round.live(i * 100, true)[1].combo, 2)
    }
  }
  const [a, b] = round.live(4000, true)
  assert.equal(a.feedback, 'Preciso')
  assert.equal(b.feedback, 'Scendi')
  assert.notEqual(a.color, b.color)
  assert.equal(b.combo, 0)
  assert.equal(a.combo, 3)
  assert.equal(round.singers.get('a').trail.length, 24)
  const rows = round.finish()
  assert.equal(rows[0].result.bestCombo, 4)
  assert.equal(rows[1].result.bestCombo, 2)
  round.reset()
  assert.equal(round.live(4100, true)[0].combo, 0)
  assert.equal(round.singers.get('a').trail.length, 0)
})
test('repeated playback timestamps do not score and seeking clears the live streak', () => {
  const r = new Session()
  r.join('a', 'A')
  r.setMic('a', true)
  for (let i = 0; i < 24; i++) {
    r.read('a', 330, i * 100)
    r.sample(330, i * 100, i / 10, Math.floor(i / 10))
    r.sample(330, i * 100 + 10, i / 10, Math.floor(i / 10))
  }
  const s = r.singers.get('a')
  assert.equal(s.score.frames, 24)
  assert.equal(s.score.combo, 2)
  r.sample(330, 2400, 18, 18)
  assert.equal(s.score.combo, 0)
  assert.equal(s.trail.length, 1)
})
test('single-part UltraStar import preserves syllables, gap, rests and skips unpitched words', () => {
  const chart = parseChart('#BPM:120,0\n#GAP:500\n: 0 4 0 Pro\n* 4 4 0 va\n- 8\nF 9 2 0 Test\nE')
  assert.deepEqual(chart.melody, [
    { time: 0.5, end: 1, key: 60 },
    { time: 1, end: 1.5, key: 60 },
  ])
  assert.equal(chart.lines[0].text, 'Prova')
  assert.deepEqual(wordAt(chart.lines[0], 1.2), [3, 5])
  assert.equal(chart.lines[1].text, 'Test')
  assert.equal(parseChart('[00:01]Test'), null)
  assert.throws(() => parseChart('#BPM:100\nP1\n: 0 2 0 Test'))
  assert.throws(() => parseChart('#BPM:0\n: 0 1 0 Test'))
  assert.throws(() => parseChart('#BPM:60\n: 0 1 129 Test'))
  assert.throws(() => parseChart('#BPM:60\n#RELATIVE:YES\n: 0 1 0 Test'))
})
