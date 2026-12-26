import test from 'node:test'
import assert from 'node:assert/strict'
import { pitch, note, Score } from '../src/pitch.js'

test('YIN rejects silence and tracks isolated tones across vocal registers', () => {
  for (const rate of [44100, 48000]) {
    assert.equal(pitch(new Float32Array(2048), rate), 0)
    for (const hz of [82.4, 220, 330, 440, 880]) {
      const samples = Float32Array.from(
        { length: 2048 },
        (_, i) => 0.12 * Math.sin((2 * Math.PI * hz * i) / rate),
      )
      assert.ok(Math.abs(pitch(samples, rate) - hz) < 1)
    }
  }
  assert.equal(note(440), 'La4')
})
test('scores compare pitch only with a guide, ignore rests and penalize silence', () => {
  const accurate = new Score(),
    wrong = new Score(),
    missing = new Score()
  for (let i = 0; i < 60; i++) {
    accurate.sample(220, 440)
    wrong.sample(330, 440)
    missing.sample(i < 30 ? 440 : 0, 440)
    accurate.sample(0, 0)
  }
  assert.equal(accurate.result().points, 100)
  assert.equal(wrong.result().points, 0)
  assert.equal(missing.result().presence, 50)
  assert.ok(missing.result().points < 100)
})
test('free mode requires enough voiced samples and accounts for unstable pitch', () => {
  const performance = new Score()
  for (let i = 0; i < 25; i++) performance.sample(0)
  assert.equal(performance.result(), null)
  for (let i = 0; i < 25; i++) performance.sample(i % 2 ? 330 : 440)
  assert.ok(performance.result().points < 20)
})
