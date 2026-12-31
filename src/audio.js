import { pitch, voiceDetector } from './pitch.js'
import { trackUrl } from './catalog.js'
import { lineAt } from './lyrics.js'
import { frequency, wav } from './instruments.js'

let context
function wake() {
  context ??= new AudioContext()
  context.resume()
  return context
}
export async function microphone(onEnded, { echo = true, deviceId } = {}) {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
    throw Error('Per il microfono apri la pagina in HTTPS o su localhost.')
  const ctx = wake()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: echo,
      noiseSuppression: false,
      autoGainControl: false,
      ...(deviceId ? { deviceId: { ideal: deviceId } } : {}),
    },
  })
  const track = stream.getAudioTracks()[0]
  track.addEventListener('ended', onEnded, { once: true })
  try {
    const input = ctx.createMediaStreamSource(stream)
    // Filter only the analyser branch. Never route the microphone to the speakers.
    const cut = ctx.createBiquadFilter()
    cut.type = 'highpass'
    cut.frequency.value = 60
    const analyser = ctx.createAnalyser()
    const detector = voiceDetector(ctx.sampleRate)
    analyser.fftSize = 2 ** Math.ceil(Math.log2(detector.required))
    const data = new Float32Array(analyser.fftSize)
    input.connect(cut).connect(analyser)
    return {
      stream,
      label: track.label,
      echo: track.getSettings?.().echoCancellation,
      level: 0,
      read() {
        if (!track.enabled || track.muted || !stream.active || ctx.state !== 'running') {
          this.level = 0
          return 0
        }
        analyser.getFloatTimeDomainData(data)
        const hz = detector.read(data)
        this.level = detector.level
        return hz
      },
      close() {
        track.removeEventListener('ended', onEnded)
        stream.getTracks().forEach((track) => track.stop())
        input.disconnect()
        cut.disconnect()
      },
    }
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop())
    throw error
  }
}

// For a single stereo mix, subtract the shared midrange from both channels.
// This can also attenuate centred instruments. With stems, only change vocal gain.
function centerFilter(ctx, source, output, amount) {
  source.connect(output)
  const mono = ctx.createGain()
  mono.channelCountMode = 'explicit'
  mono.channelCount = 1
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 140
  const lp = ctx.createBiquadFilter()
  lp.frequency.value = 8500
  source.connect(mono).connect(hp).connect(lp).connect(amount).connect(output)
}

let filterModule
async function enableFilter(ctx) {
  if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return false
  filterModule ??= ctx.audioWorklet
    .addModule(new URL('./voice-worklet.js', import.meta.url))
    .then(() => true)
    .catch(() => false)
  return filterModule
}

export async function localPlayer(file, guide, onEnd, signal) {
  const ctx = wake()
  const decode = async (f) => {
    const bytes = await f.arrayBuffer()
    signal?.throwIfAborted()
    return ctx.decodeAudioData(bytes)
  }
  const [mix, vocal] = await Promise.all([decode(file), guide && decode(guide)])
  return bufferPlayer(ctx, mix, vocal, onEnd, signal)
}

async function prepareArrangement(seed, signal) {
  const response = await fetch(trackUrl(seed), { signal, cache: 'no-store' })
  if (!response.ok) throw Error('Base non disponibile')
  const bytes = await response.arrayBuffer()
  signal.throwIfAborted()
  const worker = new Worker(new URL('./arrangement-worker.js', import.meta.url), { type: 'module' })
  let cancel
  try {
    return await new Promise((resolve, reject) => {
      cancel = () => reject(signal.reason)
      signal.addEventListener('abort', cancel, { once: true })
      worker.onmessage = ({ data }) => resolve(data)
      worker.onerror = () => reject(Error('Errore di lettura MIDI'))
      worker.postMessage(bytes, [bytes])
    })
  } finally {
    signal.removeEventListener('abort', cancel)
    worker.terminate()
  }
}

export function targetAt(melody, t) {
  const current = melody[lineAt(melody, t)]
  return current && t < current.end ? frequency(current.key) : 0
}

export async function catalogPlayer(seed, onEnd, signal) {
  const ctx = wake()
  const { mix, guide, rate, melody } = await prepareArrangement(seed, signal)
  signal.throwIfAborted()
  const buffer = (data) => {
    const audio = ctx.createBuffer(1, data.length, rate)
    audio.copyToChannel(data, 0)
    return audio
  }
  const backing = buffer(mix)
  const controls = await bufferPlayer(ctx, backing, buffer(guide), onEnd, signal)
  return {
    ...controls,
    melody,
    reference: (t) => targetAt(melody, t),
    exportBase: () => new Blob([wav(backing.getChannelData(0), rate)], { type: 'audio/wav' }),
  }
}

async function bufferPlayer(ctx, mix, vocal, onEnd, signal) {
  const stereo = mix.numberOfChannels === 2
  const adaptive = !vocal && stereo && (await enableFilter(ctx))
  signal?.throwIfAborted()
  const gain = ctx.createGain(),
    amount = ctx.createGain()
  gain.connect(ctx.destination)
  let filter,
    endTimer,
    voiceLevel = 1
  const latency = adaptive ? 1024 / ctx.sampleRate : 0
  let sources = [],
    position = 0,
    start = 0
  const time = () =>
    sources.length
      ? Math.min(mix.duration, position + Math.max(0, ctx.currentTime - start - latency))
      : position
  function pause() {
    position = time()
    for (const source of sources) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
    sources = []
    clearTimeout(endTimer)
    if (filter) {
      filter.port.postMessage('stop')
      filter.disconnect()
      filter = null
    }
    amount.disconnect()
  }
  function play() {
    if (sources.length) return
    wake()
    if (position >= mix.duration) position = 0
    start = ctx.currentTime + 0.03
    const source = ctx.createBufferSource()
    source.buffer = mix
    sources.push(source)
    if (vocal || !stereo) source.connect(gain)
    else if (adaptive) {
      filter = new AudioWorkletNode(ctx, 'karaoke-voice', {
        outputChannelCount: [2],
        parameterData: { reduction: 1 - voiceLevel },
      })
      source.connect(filter).connect(gain)
    } else centerFilter(ctx, source, gain, amount)
    const complete = () => {
      if (source !== sources[0]) return
      pause()
      position = mix.duration
      onEnd()
    }
    source.onended = () => {
      if (latency) endTimer = setTimeout(complete, Math.ceil(latency * 1000))
      else complete()
    }
    source.start(start, position)
    if (vocal && position < vocal.duration) {
      const voice = ctx.createBufferSource()
      voice.buffer = vocal
      sources.push(voice)
      voice.connect(amount).connect(gain)
      voice.start(start, position)
    }
  }
  return {
    time,
    play,
    pause,
    duration: () => mix.duration,
    playing: () => !!sources.length,
    mode: vocal ? 'guide' : adaptive ? 'adaptive' : stereo ? 'stereo' : 'mono',
    seek(t) {
      const resume = sources.length
      pause()
      position = Math.max(0, Math.min(t, mix.duration))
      if (resume && position === mix.duration) onEnd()
      else if (resume) play()
    },
    volume: (value) => gain.gain.setTargetAtTime(value, ctx.currentTime, 0.01),
    voice(value) {
      voiceLevel = value
      if (adaptive) filter?.parameters.get('reduction').setTargetAtTime(1 - value, ctx.currentTime, 0.015)
      else amount.gain.setTargetAtTime(vocal ? value : value - 1, ctx.currentTime, 0.01)
    },
    reference(t) {
      if (!vocal) return undefined
      const size = vocal.sampleRate > 64000 ? 4096 : 2048
      const start = Math.max(0, Math.floor(t * vocal.sampleRate) - size / 2)
      if (start + size > vocal.length) return 0
      return pitch(vocal.getChannelData(0).subarray(start, start + size), vocal.sampleRate)
    },
    destroy() {
      pause()
      gain.disconnect()
    },
  }
}
