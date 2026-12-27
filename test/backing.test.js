import test from 'node:test'
import assert from 'node:assert/strict'
import { isBacking, matchBacking } from '../src/backing.js'
import { CenterReducer } from '../src/center.js'

test('auto selection requires matching artist, title and an explicit backing version', () => {
  const song = { id: 'a', meta: { artist: 'Città Blu', title: 'Viaggio di sera' } }
  const candidate = { id: 'b', title: 'Viaggio di sera — CITTA BLU (Karaoke Version)' }
  const instrumental = { id: 'c', title: 'Città Blu - Viaggio di sera (strumentale)' }
  const wrong = [
    { ...candidate, id: 'a' },
    { title: 'Viaggio di sera Karaoke' },
    { title: 'Citta Blu - Viaggio di sera' },
    { title: 'Citta Blu - Viaggio di sera Karaoke con voce guida' },
    { title: 'Citta Blu - Viaggio di sera insieme (Karaoke)' },
    { title: 'Citta Blu - Viaggio di sera (Karaoke remix)' },
    { title: 'Citta Blu - Viaggio di sera (Karaoke with vocals)' },
  ]
  assert.equal(matchBacking(song, wrong), undefined)
  assert.equal(matchBacking(song, [...wrong, candidate]), candidate)
  assert.equal(matchBacking(song, [candidate, instrumental]), instrumental)
  assert.equal(matchBacking({ meta: { artist: '', title: 'Citta' } }, [candidate]), undefined)
  assert.equal(isBacking('Backing Track'), true)
  assert.equal(isBacking('Karaoke con voce'), false)
})

function render(rate, frequency, pan, amount) {
  const filter = new CenterReducer(rate)
  let power = 0,
    original = 0,
    error = 0
  const tone = (i) => 0.4 * Math.sin((2 * Math.PI * frequency * i) / rate)
  for (let block = 0; block < 90; block++) {
    const left = Float32Array.from({ length: 128 }, (_, i) => tone(block * 128 + i))
    const right = left.map((x) => pan * x)
    const a = new Float32Array(128),
      b = new Float32Array(128)
    filter.process(left, right, a, b, amount)
    if (block < 16) continue
    for (let i = 0; i < 128; i++) {
      const expected = tone(block * 128 + i - 1024)
      original += expected ** 2
      power += a[i] ** 2
      error += (a[i] - expected) ** 2 + (b[i] - pan * expected) ** 2
    }
  }
  return { gain: Math.sqrt(power / original), error: Math.sqrt(error / original) }
}
test('stereo filter removes a centred test tone but preserves side signals and low bass', () => {
  for (const rate of [44100, 48000]) {
    const center = render(rate, 440, 1, 1)
    assert.ok(center.gain < 0.015, JSON.stringify(center))
    assert.ok(render(rate, 50, 1, 1).gain > 0.95)
    assert.ok(render(rate, 1000, 0, 1).error < 0.001)
    assert.ok(render(rate, 1000, -1, 1).error < 0.001)
    assert.ok(Math.abs(render(rate, 440, 1, 0.8).gain - 0.2) < 0.01)
    assert.ok(render(rate, 440, 1, 0).error < 0.0001)
  }
})
