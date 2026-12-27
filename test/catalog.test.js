import { Score } from '../src/pitch.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { picks, filterPicks, trackUrl } from '../src/catalog.js'
import { readArrangement, render, wav, frequency } from '../src/instruments.js'
import { targetAt } from '../src/audio.js'

const data = (seed) => Uint8Array.from(readFileSync(trackUrl(seed))).buffer
test('all bundled tracks have separate melodies, accompaniment and timing matching the catalog', () => {
  assert.equal(picks.length, 31)
  assert.equal(new Set(picks.map((s) => s.seed)).size, picks.length)
  for (const song of picks) {
    const arrangement = readArrangement(data(song.seed))
    assert.equal(Math.floor(arrangement.duration), song.duration)
    assert.ok(arrangement.melody.length > 100)
    for (const n of arrangement.melody) assert.equal(targetAt(arrangement.melody, n.time), frequency(n.key))
    assert.equal(targetAt(arrangement.melody, arrangement.duration), 0)
  }
})
test('search handles accents, numbers and tempo filtering and only loads bundled tracks', () => {
  assert.equal(filterPicks('citta')[0].title, 'Centro città')
  assert.equal(filterPicks('12201')[0].seed, 12201)
  assert.equal(filterPicks('148 bpm', 1).length, 0)
  assert.equal([1, 2, 3].flatMap((range) => filterPicks('', range)).length, picks.length)
  assert.throws(() => trackUrl('../invalid'))
  assert.throws(() => readArrangement(new ArrayBuffer(16)))
})
test('render produces synchronized separate stems and exports backing only as mono PCM', () => {
  const { mix, guide, rate } = render(readArrangement(data(picks[0].seed)))
  assert.equal(mix.length, guide.length)
  assert.ok(mix.some((v) => Math.abs(v) > 0.1))
  assert.ok(guide.some((v) => Math.abs(v) > 0.1))
  const view = new DataView(wav(mix, rate))
  assert.equal(view.getUint32(0), 0x52494646)
  assert.equal(view.getUint32(24, true), rate)
  assert.equal(view.getUint32(40, true), mix.length * 2)
  for (let i = 0; i < mix.length; i += 137) {
    assert.ok(Math.abs(mix[i]) + Math.abs(guide[i]) <= 0.941)
    assert.ok(Math.abs(view.getInt16(44 + 2 * i, true) / 32767 - mix[i]) < 0.00002)
  }
})

test('instrumental intros do not lower pitch scores and correct notes outscore mismatched singing', () => {
  const { melody } = readArrangement(data(23016))
  const perfect = new Score(),
    offKey = new Score()
  for (let t = 0; t < 12; t += 0.1) perfect.sample(440, targetAt(melody, t))
  assert.equal(perfect.frames, 0)
  for (let t = 12; t < 32; t += 0.1) {
    const hz = targetAt(melody, t)
    perfect.sample(hz / 2, hz)
    offKey.sample(hz * 1.25, hz)
  }
  assert.equal(perfect.result().points, 100)
  assert.equal(offKey.result().points, 0)
})
