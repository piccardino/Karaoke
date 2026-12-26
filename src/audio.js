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

export async function localPlayer(file, guide, onEnd) {
  const ctx = wake()
  const decode = async (f) => ctx.decodeAudioData(await f.arrayBuffer())
  const [mix, vocal] = await Promise.all([decode(file), guide && decode(guide)])
  const gain = ctx.createGain(),
    amount = ctx.createGain()
  gain.connect(ctx.destination)
  const stereo = mix.numberOfChannels === 2
  let sources = [],
    position = 0,
    start = 0
  const time = () =>
    sources.length ? Math.min(mix.duration, position + Math.max(0, ctx.currentTime - start)) : position
  function pause() {
    position = time()
    for (const source of sources) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
    sources = []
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
    else centerFilter(ctx, source, gain, amount)
    source.onended = () => {
      pause()
      position = mix.duration
      onEnd()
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
    mode: vocal ? 'guide' : stereo ? 'stereo' : 'mono',
    seek(t) {
      const resume = sources.length
      pause()
      position = Math.max(0, Math.min(t, mix.duration))
      if (resume && position === mix.duration) onEnd()
      else if (resume) play()
    },
    volume: (value) => gain.gain.setTargetAtTime(value, ctx.currentTime, 0.01),
    voice: (value) => amount.gain.setTargetAtTime(vocal ? value : value - 1, ctx.currentTime, 0.01),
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
