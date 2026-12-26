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
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const div = document.createElement('div')
    holder.replaceChildren(div)
    const error = 'Video non riproducibile qui. Scegli un’altra versione.'
    let ready = false
    const timer = setTimeout(() => fail(error), 15000)
    function fail(message) {
      clearTimeout(timer)
      if (ready) onError(message)
      else {
        player.destroy()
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
          ready = true
          clearTimeout(timer)
          const data = player.getVideoData()
          video.title = data.title || video.title
          video.artist ||= data.author || ''
          resolve({
            mode: 'youtube',
            info: () => player.getVideoData(),
            play: () => player.playVideo(),
            pause: () => player.pauseVideo(),
            playing: () => player.getPlayerState() === 1,
            duration: () => player.getDuration() || 0,
            time: () => player.getCurrentTime() || 0,
            seek: (t) => player.seekTo(t, true),
            volume: (v) => player.setVolume(v * 100),
            destroy: () => player.destroy(),
          })
        },
        onStateChange(e) {
          if (ready && !signal.aborted && e.data === 0) onEnd()
        },
        onError: () => fail(error),
      },
    })
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        if (!ready) {
          player.destroy()
          reject(signal.reason)
        }
      },
      { once: true },
    )
  })
}
