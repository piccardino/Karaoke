export const server = document.documentElement.dataset.mode === 'server'
export const config = server
  ? fetch('/api/config')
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
export function connect(code, onOpen, onMessage, onClose) {
  let stopped = false,
    channel,
    peer
  const guests = new Set()
  const send = (msg) => {
    if (stopped) return
    if (server) {
      if (channel.readyState === 1 && channel.bufferedAmount < 65536) channel.send(JSON.stringify(msg))
    } else if (code) {
      if (channel?.open) channel.send(msg)
    } else for (const guest of guests) if (guest.open) guest.send(msg)
  }
  const timer = setTimeout(() => end('Connessione scaduta. Riprova.'), 15000)
  function end(reason) {
    if (stopped) return
    stopped = true
    clearTimeout(timer)
    channel?.close()
    peer?.destroy()
    if (reason) onClose(reason)
  }
  function ready(id) {
    clearTimeout(timer)
    if (!stopped) onOpen(id)
  }
  const failed = () => end('Stanza non disponibile. Controlla il codice e la connessione.')
  if (server) {
    channel = new WebSocket(location.origin.replace(/^http/, 'ws') + '/rooms')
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
      const id = code || String(10000000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000000))
      const address = 'karaoke-night-v3-' + id
      peer = new window.Peer(code ? undefined : address)
      peer.on('error', failed)
      peer.on('disconnected', failed)
      peer.on('open', () => {
        if (!code) return ready(id)
        channel = peer.connect(address, { reliable: true })
        channel.on('open', () => ready(id))
        channel.on('data', (data) => {
          if (data?.type === 'state') onMessage(data)
        })
        channel.on('close', () => end('Stanza chiusa.'))
        channel.on('error', failed)
      })
      peer.on('connection', (guest) => {
        if (code || guests.size >= 12) return guest.close()
        const guestId = 'guest-' + guest.connectionId
        guests.add(guest)
        guest.on('data', (msg) => {
          if (msg?.type === 'hello' || msg?.type === 'pitch') onMessage({ ...msg, id: guestId })
        })
        guest.on('close', () => {
          guests.delete(guest)
          if (!stopped) onMessage({ type: 'left', id: guestId })
        })
      })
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
