import { CenterReducer } from './center.js'

class VoiceFilter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'reduction', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }]
  }
  constructor() {
    super()
    this.filter = new CenterReducer(sampleRate)
    this.silence = new Float32Array(128)
    this.port.onmessage = () => {
      this.filter = null
    }
  }
  process([input], [output], params) {
    if (!this.filter) return false
    if (!input.length) {
      if (this.silence.length !== output[0].length) this.silence = new Float32Array(output[0].length)
      this.filter.process(this.silence, this.silence, output[0], output[1], params.reduction[0])
      return true
    }
    this.filter.process(input[0], input[1] || input[0], output[0], output[1], params.reduction[0])
    return true
  }
}
registerProcessor('karaoke-voice', VoiceFilter)
