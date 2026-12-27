import { pitch } from './pitch.js'

let context
function wake() {
  context ??= new AudioContext()
  context.resume()
  return context
}
export async function microphone(onEnded) {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
    throw Error('Per il microfono apri la pagina in HTTPS o su localhost.')
  const ctx = wake()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  })
  const track = stream.getAudioTracks()[0]
  track.addEventListener('ended', onEnded, { once: true })
  try {
    const input = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = ctx.sampleRate > 64000 ? 4096 : 2048
    const data = new Float32Array(analyser.fftSize)
    input.connect(analyser)
    return {
      read() {
        if (!stream.getAudioTracks()[0]?.enabled || !stream.active) return 0
        analyser.getFloatTimeDomainData(data)
        return pitch(data, ctx.sampleRate)
      },
      close() {
        track.removeEventListener('ended', onEnded)
        stream.getTracks().forEach((track) => track.stop())
        input.disconnect()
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
