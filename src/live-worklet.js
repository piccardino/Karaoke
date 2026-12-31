import { BLOCK, RATE, TRIALS, WINDOW, probe } from './live-dsp.js'

class Capture extends AudioWorkletProcessor {
  sequence = 0
  process(inputs) {
    const data = inputs[0]?.[0]
    if (data?.length === BLOCK) {
      const packet = new ArrayBuffer(4 + 2 * BLOCK)
      new Uint32Array(packet)[0] = ++this.sequence
      const samples = new Int16Array(packet, 4)
      for (let i = 0; i < BLOCK; i++) samples[i] = Math.round(Math.max(-1, Math.min(1, data[i])) * 32767)
      this.port.postMessage(packet, [packet])
    }
    return true
  }
}

class Monitor extends AudioWorkletProcessor {
  queue = []
  pulses = Array.from({ length: TRIALS }, (_, i) => probe(i))
  trial = 0
  cursor = -RATE / 2
  capture = new Float32Array(WINDOW)
  started = false
  enabled = false
  stopped = false
  missing = 0
  drops = 0
  frames = 0
  volume = 0.2
  level = 0
  constructor() {
    super()
    this.port.onmessage = ({ data }) => {
      if (this.stopped) return
      if (data === 'stop') return this.stop()
      if (data === 'enable' && this.trial === TRIALS) {
        this.enabled = true
        return
      }
      if (typeof data === 'number') {
        this.volume = Math.max(0, Math.min(1, data))
        return
      }
      if (!(data instanceof ArrayBuffer) || data.byteLength !== 4 + 2 * BLOCK) return
      const seq = new Uint32Array(data)[0]
      if (seq <= this.last) return
      if (this.last && seq > this.last + 1) this.drops += seq - this.last - 1
      this.last = seq
      if (this.queue.length >= 3) {
        this.queue.shift()
        this.drops++
      }
      this.queue.push(new Int16Array(data, 4))
    }
  }
  stop(reason) {
    this.stopped = true
    this.queue.length = 0
    this.capture.fill(0)
    if (reason) this.port.postMessage(reason)
  }
  process(_, outputs) {
    if (this.stopped) return false
    const out = outputs[0][0]
    if (out.length !== BLOCK || sampleRate !== RATE) {
      this.stop('unsupported')
      return false
    }
    if (!this.started && this.queue.length < 2) return true
    this.started = true
    const packet = this.queue.shift()
    if (!packet) {
      this.missing++
      this.drops++
    } else this.missing = 0
    // Fail closed after a gap or repeated loss. A stopped processor never re-enables itself.
    if (this.missing >= 6 || (this.frames >= 90 && this.drops > 8)) {
      this.stop('unstable')
      return false
    }
    if (++this.frames % 90 === 0) this.drops = 0
    if (this.trial < TRIALS) {
      const pulse = this.pulses[this.trial]
      for (let i = 0; i < BLOCK; i++, this.cursor++) {
        const pos = this.cursor
        if (pos < 0) continue
        if (pos < pulse.length) out[i] = pulse[pos]
        this.capture[pos] = packet ? packet[i] / 32768 : 0
        if (pos + 1 === WINDOW) {
          this.port.postMessage(this.capture)
          this.capture.fill(0)
          this.trial++
          this.cursor = -4801
          break
        }
      }
    } else if (this.enabled && packet) {
      // Soft peak limit without look-ahead. Shut off sustained near-clipping input.
      for (let i = 0; i < BLOCK; i++) {
        const x = packet[i] / 32768
        this.level += 0.0005 * (x * x - this.level)
        if (this.level > 0.48) {
          this.stop('loud')
          return false
        }
        out[i] = 0.6 * Math.tanh((x * this.volume) / 0.6)
      }
    }
    return true
  }
}
registerProcessor('karaoke-capture', Capture)
registerProcessor('karaoke-monitor', Monitor)
