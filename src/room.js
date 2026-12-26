import { peerRoom } from './peer.js'
export const server = document.documentElement.dataset.mode === 'server'
export const config = server
  ? fetch('/api/config', { signal: AbortSignal.timeout(6000) })
      .then((r) => r.json())
      .catch(() => ({}))
  : Promise.resolve({})

export async function makeQR(url, holder) {
  const { default: qr } = await import(
    server ? '/qr.js' : 'https://cdn.jsdelivr.net/npm/qrcode-generator@2.0.4/dist/qrcode.mjs'
  )
  const code = qr(0, 'M')
  code.addData(url)
  code.make()
  holder.innerHTML = code.createSvgTag({ cellSize: 5, margin: 20, scalable: true })
}

// Only transport signalling, pitch and the current view. Audio never leaves the device.
export function connect(code, onOpen, onMessage, onClose, status = () => {}) {
  let stopped = false,
    channel,
    peer

  const send = (msg) => {
    if (stopped) return
    if (server) {
      if (channel.readyState === 1 && channel.bufferedAmount < 65536) channel.send(JSON.stringify(msg))
    } else peer?.send(msg)
  }
  const timer = setTimeout(() => end('Connessione scaduta. Riprova.'), 25000)
  function end(reason) {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    channel?.close()
    peer?.close()
    if (reason) onClose(reason)
  }
  function ready(id) {
    clearTimeout(timer)
    if (!stopped) onOpen(id)
  }
  const failed = () => end('Stanza non disponibile. Controlla il codice e la connessione.')
  if (server) {
    try {
      channel = new WebSocket(location.origin.replace(/^http/, 'ws') + '/rooms')
    } catch {
      queueMicrotask(failed)
      return { send, close: () => end() }
    }
    channel.onopen = () => send(code ? { type: 'join', code } : { type: 'create' })
    channel.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.type === 'open') ready(msg.code)
      else onMessage(msg)
    }
    channel.onclose = (event) =>
      event.code === 4004 ? failed() : end('Stanza chiusa o connessione interrotta.')
  } else {
    // GitHub Pages has no resident server. Use PeerJS data channels there.
    const start = () => {
      if (stopped) return
      try {
        peer = peerRoom(window.Peer, code, ready, onMessage, end, status)
      } catch {
        queueMicrotask(failed)
      }
    }
    if (window.Peer) start()
    else {
      const script = document.createElement('script')
      script.src = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js'
      script.onload = start
      script.onerror = failed
      document.head.append(script)
    }
  }
  return { send, close: () => end() }
}
