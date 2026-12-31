import { peerRoom } from './peer.js'
export const server = document.documentElement.dataset.mode === 'server'
export const config = server
  ? fetch('/api/config', { signal: AbortSignal.timeout(6000) })
      .then((r) => r.json())
      .catch(() => ({}))
  : Promise.resolve({})

export async function makeQR(url, holder) {
  const { default: qr } = await import('./vendor/qrcode.js')
  const code = qr(0, 'M')
  code.addData(url)
  code.make()
  holder.innerHTML = code.createSvgTag({ cellSize: 5, margin: 20, scalable: true })
}

// Codes starting with zero belong to the relay. Existing PeerJS rooms use 1–9.
const relay = ''
export function connect(code, onOpen, onMessage, onClose, status = () => {}) {
  let stopped = false,
    opened = false,
    channel,
    peer,
    timer,
    loader
  const useRelay = !server && relay && (!code || code.startsWith('0'))

  function send(msg) {
    if (stopped || !opened) return
    if (!channel) return peer?.send(msg)
    if (channel.readyState !== 1 || channel.bufferedAmount > 65536) return
    // A microphone only needs to know whether a track exists and is playing.
    if (useRelay && msg.type === 'state')
      msg = {
        type: 'state',
        title: msg.title ? '1' : '',
        playing: msg.playing,
        finished: msg.finished,
        free: !!msg.free,
        guided: msg.guided,
        rows: msg.rows,
      }
    channel.send(JSON.stringify(msg))
  }
  function releaseChannel() {
    if (!channel) return
    channel.onopen = channel.onmessage = channel.onclose = null
    channel.close()
    channel = null
  }
  function end(reason) {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    loader?.remove()
    releaseChannel()
    peer?.close()
    if (reason) onClose(reason)
  }
  function ready(id) {
    if (stopped || opened) return
    clearTimeout(timer)
    opened = true
    onOpen(id)
  }
  function direct() {
    if (stopped) return
    clearTimeout(timer)
    releaseChannel()
    status(code ? 'Cerco la stanza…' : 'Apro una stanza con collegamento diretto…')
    timer = setTimeout(
      () =>
        end(
          code
            ? 'Il telefono non riesce a raggiungere l’host. Verifica che la stanza sia aperta e riprova sulla stessa rete Wi-Fi.'
            : 'Il servizio delle stanze non risponde. Riprova tra poco.',
        ),
      14000,
    )
    const start = () => {
      if (stopped) return
      try {
        peer = peerRoom(window.Peer, code, ready, onMessage, end, status)
      } catch {
        end('Connessione diretta non disponibile. Prova un altro browser.')
      }
    }
    if (window.Peer) queueMicrotask(start)
    else {
      loader = document.createElement('script')
      loader.src = new URL('./vendor/peerjs.min.js', import.meta.url)
      loader.onload = start
      loader.onerror = () => end('Caricamento delle stanze non riuscito. Ricarica la pagina.')
      document.head.append(loader)
    }
  }
  function unavailable() {
    if (stopped) return
    if (!opened && useRelay && !code) return direct()
    end(
      opened
        ? 'Collegamento alla stanza interrotto.'
        : 'Servizio stanze non raggiungibile. Controlla la rete e riprova.',
    )
  }
  if (server || useRelay) {
    timer = setTimeout(unavailable, code ? 10000 : 6000)
    try {
      channel = new WebSocket(
        server
          ? location.origin.replace(/^http/, 'ws') + '/rooms'
          : relay + (code ? '?join=' + encodeURIComponent(code) : ''),
      )
      if (server)
        channel.onopen = () =>
          channel.send(JSON.stringify(code ? { type: 'join', code } : { type: 'create' }))
      channel.onmessage = (event) => {
        if (stopped) return
        let msg
        try {
          msg = JSON.parse(event.data)
        } catch {
          return
        }
        if (!opened && msg?.type === 'open' && /^\d{8}$/.test(msg.code) && (!code || code === msg.code))
          ready(msg.code)
        else if (opened && msg && msg.type !== 'open') onMessage(msg)
      }
      channel.onclose = (event) => {
        if (event.code === 4004) end('Stanza non trovata o piena. Verifica il codice con l’host.')
        else if (event.code === 4001) end('Stanza chiusa dall’host.')
        else unavailable()
      }
    } catch {
      queueMicrotask(unavailable)
    }
  } else direct()
  return {
    send,
    get live() {
      return !!peer || server
    },
    close: () => end(),
  }
}
