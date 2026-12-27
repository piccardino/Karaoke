import { config, server } from './room.js'
import { workerOrigin } from './search-config.js'

// Discard credentials saved by the old per-tab settings form.
try {
  sessionStorage.removeItem('ytKey')
} catch {
  /* Storage may be disabled. */
}

export async function searchEndpoint() {
  if (server && (await config).search) return '/api/search'
  if (workerOrigin && /^https:\/\/[a-z0-9.-]+$/.test(workerOrigin)) return workerOrigin + '/api/search'
  return null
}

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

export async function search(q, signal) {
  const endpoint = await searchEndpoint()
  if (!endpoint) return null
  const body = new URLSearchParams({ q })
  const local = endpoint === '/api/search'
  const res = await fetch(local ? endpoint + '?' + body : endpoint, {
    ...(local ? {} : { method: 'POST', body }),
    signal:
      signal && AbortSignal.any
        ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
        : AbortSignal.timeout(10000),
    credentials: 'omit',
    redirect: 'error',
  })
  if (!res.ok) throw Object.assign(Error('Search unavailable'), { status: res.status })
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
      // Only the app's fullscreen control opens the lyrics view.
      playerVars: { origin: location.origin, playsinline: 1, fs: 0, rel: 0 },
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
          if (!disposed && !signal.aborted)
            onError(
              holder.getClientRects().length
                ? 'Premi Play direttamente nel video YouTube.'
                : 'Esci da schermo intero e premi Play nel video YouTube.',
            )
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
