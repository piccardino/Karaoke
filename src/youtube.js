import { config } from './room.js'

export function videoId(text) {
  try {
    const url = new URL(text)
    if (!['https:', 'http:'].includes(url.protocol)) return
    const host = url.hostname.replace(/^(www|m|music)\./, '')
    const parts = url.pathname.split('/')
    const id =
      host === 'youtu.be'
        ? parts[1]
        : ['youtube.com', 'youtube-nocookie.com'].includes(host) &&
          (parts[1] === 'watch'
            ? url.searchParams.get('v')
            : ['shorts', 'embed', 'live'].includes(parts[1]) && parts[2])
    if (typeof id === 'string' && /^[\w-]{11}$/.test(id)) return id
  } catch {
    return
  }
}

export async function search(q) {
  const { search: available } = await config
  if (!available && !sessionStorage.ytKey) return null
  const url = available
    ? '/api/search?' + new URLSearchParams({ q })
    : 'https://www.googleapis.com/youtube/v3/search?' +
      new URLSearchParams({
        q,
        part: 'snippet',
        type: 'video',
        videoEmbeddable: 'true',
        maxResults: 12,
        key: sessionStorage.ytKey,
      })
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) })
  if (!res.ok) throw Error()
  const { items } = await res.json()
  const decode = (text) => {
    const area = document.createElement('textarea')
    area.innerHTML = text.replaceAll('<', '&lt;')
    return area.value
  }
  return items
    .filter((row) => row.id.videoId)
    .map(({ id, snippet }) => ({
      id: id.videoId,
      title: decode(snippet.title),
      artist: decode(snippet.channelTitle),
    }))
}

let loader
function loadAPI() {
  if (window.YT?.Player) return Promise.resolve()
  loader ??= new Promise((resolve, reject) => {
    const timer = setTimeout(reject, 12000)
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(timer)
      resolve()
    }
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = reject
    document.head.append(script)
  }).catch(() => {
    loader = null
    throw Error('YouTube non raggiungibile. Controlla la rete.')
  })
  return loader
}

export async function embed(video, holder, signal, onEnd, onError) {
  await loadAPI()
  if (signal.aborted) throw signal.reason
  return new Promise((resolve, reject) => {
    const div = document.createElement('div')
    holder.replaceChildren(div)
    const error = 'Video non riproducibile qui. Scegli un’altra versione.'
    let ready = false,
      disposed = false
    const timer = setTimeout(() => fail(error), 15000)
    const info = () => player.getVideoData?.() || {}
    function dispose() {
      if (disposed) return
      disposed = true
      clearTimeout(timer)
      player.destroy()
    }
    function fail(message) {
      if (disposed || signal.aborted) return
      clearTimeout(timer)
      if (ready) onError(message)
      else {
        dispose()
        reject(Error(message))
      }
    }
    const player = new YT.Player(div, {
      videoId: video.id,
      width: '100%',
      height: '100%',
      playerVars: { origin: location.origin, playsinline: 1, rel: 0 },
      events: {
        onReady() {
          if (disposed || signal.aborted) return
          ready = true
          clearTimeout(timer)
          const data = info()
          video.title = data.title || video.title
          video.artist ||= data.author || ''
          resolve({
            mode: 'youtube',
            info,
            play: () => player.playVideo(),
            pause: () => player.pauseVideo(),
            playing: () => player.getPlayerState() === 1,
            duration: () => player.getDuration() || 0,
            time: () => player.getCurrentTime() || 0,
            seek: (t) => player.seekTo(t, true),
            volume: (v) => player.setVolume(v * 100),
            destroy: dispose,
          })
        },
        onStateChange(e) {
          if (ready && !signal.aborted && e.data === 0) onEnd()
        },
        onError: (e) =>
          fail(
            e.data === 153
              ? 'YouTube richiede un sito HTTPS con referrer. Apri la pagina nel browser.'
              : error,
          ),
        onAutoplayBlocked: () => {
          if (!disposed && !signal.aborted) onError('Premi Play direttamente nel video YouTube.')
        },
      },
    })
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        if (!ready) {
          dispose()
          reject(signal.reason)
        }
      },
      { once: true },
    )
  })
}
