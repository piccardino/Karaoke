import { BLOCK, RATE, TRIALS, LIMIT_MS, measure, verdict } from './live-dsp.js'

export const reasons = {
  missing: 'Segnali non rilevati. Avvicina il telefono alle casse e riprova in silenzio.',
  slow: 'Ritardo oltre ' + LIMIT_MS + ' ms. Amplificazione esclusa.',
  unstable: 'Ritardo instabile o interruzioni. Amplificazione esclusa.',
  unsupported: 'Questo browser non supporta la prova audio.',
  network: 'Connessione diretta non riuscita. Verifica che i dispositivi siano sulla stessa rete.',
  loud: 'Livello troppo alto. Abbassa il volume e allontana il telefono dalle casse.',
  changed: 'Uscita audio o pagina cambiata. Ripeti la prova.',
  timeout: 'Tempo scaduto. Puoi riprovare.',
  stop: 'Microfono Live spento.',
}

// Exchange only application-channel descriptions through the existing private room.
// No STUN/TURN infrastructure or server audio forwarding for Live.
export class LiveLink {
  constructor({ stream, signal, report, stop }) {
    this.stream = stream
    this.signal = signal
    this.report = report
    this.stop = stop
    this.times = []
  }

  async prepare() {
    this.ctx = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' })
    const ctx = this.ctx
    if (!ctx.audioWorklet || ctx.sampleRate !== RATE) throw Error()
    await Promise.all([
      ctx.resume(),
      ctx.audioWorklet.addModule(new URL('./live-worklet.js', import.meta.url)),
    ])
    if (this.closed) return
    const pc = (this.pc = new RTCPeerConnection({ iceServers: [] }))
    const dc = (this.dc = pc.createDataChannel('voice', {
      ordered: false,
      maxRetransmits: 0,
      negotiated: true,
      id: 2,
    }))
    dc.binaryType = 'arraybuffer'
    dc.onerror = dc.onclose = () => this.fail('network')
    pc.onconnectionstatechange = () => {
      if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) this.fail('network')
    }
    ctx.addEventListener?.('sinkchange', () => this.fail('changed'))
    ctx.onstatechange = () => {
      if (ctx.state !== 'running') this.fail('changed')
    }
    dc.onopen = () => {
      clearTimeout(this.iceTimer)
      if (this.closed) return
      try {
        this.connectAudio()
      } catch {
        this.fail('unsupported')
      }
    }
  }

  async negotiate(remote) {
    const pc = this.pc
    if (this.closed || !pc || this.busy) return
    this.busy = true
    try {
      if (remote) {
        if (
          typeof remote !== 'string' ||
          remote.length > 6000 ||
          !/^m=application /m.test(remote) ||
          /^m=(?!application )/m.test(remote)
        )
          throw Error()
        await pc.setRemoteDescription({ type: this.stream ? 'answer' : 'offer', sdp: remote })
        if (this.stream || this.closed) return
      }
      await pc.setLocalDescription(this.stream ? await pc.createOffer() : await pc.createAnswer())
      if (this.closed) return
      const publish = () => {
        if (this.closed || pc.iceGatheringState !== 'complete') return
        pc.onicegatheringstatechange = null
        const sdp = pc.localDescription.sdp
        if (!sdp.includes('a=candidate:') || sdp.length > 6000) return this.fail('network')
        this.signal({ action: this.stream ? 'offer' : 'answer', sdp })
      }
      this.iceTimer = setTimeout(() => this.fail('network'), 6500)
      pc.onicegatheringstatechange = publish
      publish()
    } catch {
      this.fail('network')
    } finally {
      this.busy = false
    }
  }

  connectAudio() {
    const { ctx, dc, stream } = this
    const node = (this.node = new AudioWorkletNode(ctx, stream ? 'karaoke-capture' : 'karaoke-monitor', {
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: 'explicit',
    }))
    node.onprocessorerror = () => this.fail('unsupported')
    this.report('testing')
    if (stream) {
      this.source = ctx.createMediaStreamSource(stream)
      this.source.connect(node)
      node.port.onmessage = ({ data }) => {
        if (this.closed || dc.readyState !== 'open') return
        if (dc.bufferedAmount > 4 * (BLOCK * 2 + 4)) return this.fail('unstable')
        try {
          dc.send(data)
        } catch {
          this.fail('network')
        }
      }
      let lastPing = performance.now()
      this.timer = setInterval(() => {
        if (performance.now() - lastPing > 1500) this.fail('network')
      }, 250)
      dc.onmessage = ({ data }) => {
        if (!this.closed && typeof data === 'string' && data.length <= 24 && dc.readyState === 'open') {
          lastPing = performance.now()
          try {
            dc.send(data)
          } catch {
            this.fail('network')
          }
        }
      }
    } else {
      this.listen(node, dc)
    }
    // The capture processor always outputs silence on the phone.
    node.connect(ctx.destination)
  }

  listen(node, dc) {
    let lastPong = performance.now(),
      strikes = 0,
      lowest = Infinity
    this.timer = setInterval(() => {
      if (this.closed) return
      const now = performance.now()
      if (now - lastPong > 1200 || dc.readyState !== 'open') return this.fail('network')
      try {
        dc.send(String(now))
      } catch {
        this.fail('network')
      }
    }, 250)
    dc.onmessage = ({ data }) => {
      if (this.closed) return
      if (typeof data === 'string') {
        lastPong = performance.now()
        const roundTrip = lastPong - Number(data)
        strikes = !Number.isFinite(roundTrip) || roundTrip > LIMIT_MS ? strikes + 1 : 0
        if (strikes >= 3) this.fail('unstable')
        return
      }
      if (!(data instanceof ArrayBuffer) || data.byteLength !== BLOCK * 2 + 4) return
      // Compare elapsed capture frames to local arrival times, without synchronizing clocks.
      const now = performance.now()
      const seq = new Uint32Array(data)[0]
      if (!seq || seq <= this.lastSeq) return
      this.lastSeq = seq
      const relative = now - (seq * BLOCK * 1000) / RATE
      lowest = Math.min(lowest, relative)
      if (relative - lowest > LIMIT_MS) return this.fail('unstable')
      // Follow slow drift between the two sample clocks.
      lowest += 0.0008
      node.port.postMessage(data, [data])
    }
    node.port.onmessage = ({ data }) => {
      if (this.closed) return
      if (typeof data === 'string') return this.fail(data)
      this.times.push(measure(data, this.times.length))
      if (this.times.length !== TRIALS) return
      const result = verdict(this.times)
      const ms = Math.ceil(Math.max(...this.times))
      if (result !== 'pass') return this.fail(result, result === 'missing' ? undefined : ms)
      node.port.postMessage('enable')
      this.report('active', ms)
    }
  }

  volume(value) {
    this.node?.port.postMessage(value)
  }
  fail(reason, ms) {
    if (!this.closed) this.stop(reason, ms)
  }
  close() {
    this.closed = true
    clearInterval(this.timer)
    clearTimeout(this.iceTimer)
    if (this.node) {
      this.node.port.postMessage('stop')
      this.node.port.close()
      this.node.disconnect()
    }
    this.source?.disconnect()
    this.dc?.close()
    this.pc?.close()
    this.ctx?.close().catch(() => {})
  }
}
