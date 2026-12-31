import test from 'node:test'
import assert from 'node:assert/strict'
import { BLOCK, RATE, TRIALS, WINDOW, measure, probe, verdict } from '../src/live-dsp.js'
import { LiveLink } from '../src/live-link.js'

test('three acoustic returns must be audible, fast and consistent', () => {
  const values = []
  for (let trial = 0; trial < TRIALS; trial++) {
    const samples = Float32Array.from({ length: WINDOW }, (_, i) => 0.0007 * Math.sin(i / 10))
    const burst = probe(trial)
    const offset = ((11 + trial) * RATE) / 1000
    burst.forEach((value, i) => {
      samples[offset + i] += 0.25 * value
      samples[offset + i + 432] -= 0.07 * value
    })
    const time = measure(samples, trial)
    assert.ok(Math.abs(time - 11 - trial) < 0.15)
    values.push(time)
  }
  assert.equal(verdict(values), 'pass')
  assert.equal(verdict([8, 10, 20.01]), 'slow')
  assert.equal(verdict([4, 8, 14]), 'unstable')
  assert.equal(verdict([9, 9, null]), 'missing')
  assert.equal(verdict([9, 9]), 'missing')
  assert.equal(measure(new Float32Array(WINDOW), 0), null)
  assert.equal(
    measure(
      Float32Array.from({ length: WINDOW }, (_, i) => Math.sin(i / 12)),
      0,
    ),
    null,
  )
  const late = new Float32Array(WINDOW)
  late.set(probe(0), RATE / 4)
  assert.equal(measure(late, 0), 250)
})

const processors = {}
globalThis.registerProcessor = (key, cls) => (processors[key] = cls)
globalThis.sampleRate = RATE
globalThis.AudioWorkletProcessor = class {
  port = {
    messages: [],
    postMessage(value) {
      this.messages.push(structuredClone(value))
    },
  }
}
await import('../src/live-worklet.js')

function harness() {
  const player = new processors['karaoke-monitor']()
  const capture = new processors['karaoke-capture']()
  function process(input) {
    const output = new Float32Array(BLOCK)
    if (input) {
      capture.process([[input]])
      player.port.onmessage({ data: capture.port.messages.shift() })
    }
    player.process([], [[output]])
    return output
  }
  return { player, process }
}

test('capture and monitor reproduce a synthetic acoustic return, stay silent until enabled and mute on loss', () => {
  const { player, process } = harness()
  const history = []
  for (let i = 0; i < 940; i++) {
    const mic = history[i - 4] || new Float32Array(BLOCK)
    history.push(process(mic))
  }
  const times = player.port.messages.map((data, i) => measure(data, i))
  assert.equal(verdict(times), 'pass')
  for (const ms of times) assert.ok(Math.abs(ms - (5 * BLOCK * 1000) / RATE) < 0.1)
  const voice = new Float32Array(BLOCK).fill(0.25)
  for (let i = 0; i < 5; i++) assert.ok(process(voice).every((x) => x === 0))
  player.port.onmessage({ data: 'enable' })
  assert.ok(process(voice).every((x) => x > 0 && x < 0.06))
  player.port.onmessage({ data: 0 })
  assert.ok(process(voice).every((x) => x === 0))
  for (let i = 0; i < 8; i++) process()
  assert.equal(player.port.messages.at(-1), 'unstable')
  assert.equal(player.stopped, true)
  assert.ok(process(voice).every((x) => x === 0))
})

test('the monitor never passes microphone audio on a premature enable request', () => {
  const { player, process } = harness()
  player.port.onmessage({ data: 'enable' })
  for (let i = 0; i < 150; i++) assert.ok(process(new Float32Array(BLOCK).fill(0.7)).every((x) => x === 0))
  assert.equal(player.enabled, false)
  player.port.onmessage({ data: 'stop' })
  assert.equal(player.queue.length, 0)
})

test('a late acoustic path cannot enable the receiver even when network packets arrive quickly', () => {
  let failed
  const link = new LiveLink({
    stop: (reason, ms) => {
      failed = { reason, ms }
      link.close()
    },
    report: assert.fail,
  })
  const port = { postMessage: assert.fail }
  const dc = { readyState: 'open', send() {} }
  link.listen({ port }, dc)
  try {
    for (let i = 0; i < 3; i++) {
      const samples = new Float32Array(WINDOW)
      samples.set(probe(i), 48 * 72)
      port.onmessage({ data: samples })
    }
    assert.deepEqual(failed, { reason: 'slow', ms: 72 })
  } finally {
    link.close()
  }
})

test('after a valid calibration three slow heartbeats stop the live link', () => {
  const events = []
  const link = new LiveLink({
    report: (state, ms) => events.push([state, ms]),
    stop: (reason) => {
      events.push(reason)
      link.close()
    },
  })
  const port = { postMessage: (value) => events.push(value) }
  const dc = { readyState: 'open', send() {} }
  link.listen({ port }, dc)
  try {
    for (let i = 0; i < 3; i++) {
      const samples = new Float32Array(WINDOW)
      samples.set(probe(i), 48 * 12)
      port.onmessage({ data: samples })
    }
    assert.deepEqual(events, ['enable', ['active', 12]])
    for (let i = 0; i < 3; i++) dc.onmessage({ data: String(performance.now() - 80) })
    assert.equal(events.at(-1), 'unstable')
    assert.ok(link.closed)
  } finally {
    link.close()
  }
})
