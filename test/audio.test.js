import test from 'node:test'
import assert from 'node:assert/strict'
import { pitch, note, Score, voiceDetector } from '../src/pitch.js'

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

test('quiet low and high voices are detected without lowering the isolated guide gate', () => {
  for (const rate of [16000, 44100, 48000, 96000]) {
    const detector = voiceDetector(rate)
    for (const hz of [65.4, 88, 110, 205, 440, 880]) {
      const samples = Float32Array.from({ length: detector.required }, (_, i) => {
        const phase = (2 * Math.PI * hz * i) / rate
        return 0.004 * Math.sin(phase) + 0.002 * Math.sin(2 * phase)
      })
      assert.ok(Math.abs(detector.read(samples) - hz) < 2)
      assert.equal(pitch(samples, rate), 0)
    }
  }
})

test('short vowels between ticks are recovered without filling silence or scoring noise', () => {
  const detector = voiceDetector(48000)
  const data = Float32Array.from({ length: detector.required }, (_, i) =>
    i < 2150 ? 0.01 * Math.sin((2 * Math.PI * 135 * i) / 48000) : 0,
  )
  assert.ok(Math.abs(detector.read(data) - 135) < 1)
  assert.equal(detector.read(data.fill(0)), 0)
  assert.equal(detector.level, 0)
  let seed = 25
  for (let trial = 0; trial < 20; trial++) {
    for (let i = 0; i < data.length; i++) {
      seed = (16807 * seed) % 2147483647
      data[i] = 0.05 * (seed / 2147483647 - 0.5)
    }
    assert.equal(detector.read(data), 0)
    assert.ok(detector.level > 0)
  }
})
