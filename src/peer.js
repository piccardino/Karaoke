// Preserve PeerJS's servers and credentials. Offer TURN over TCP as well on
// networks where UDP is unavailable, without modifying the library's defaults.
export function peerOptions(config) {
  if (!config?.iceServers) return {}
  const iceServers = config.iceServers.map((server) => {
    const urls = Array.isArray(server.urls) ? server.urls : [server.urls]
    const tcp = urls.filter((url) => /^turn:[^?]+$/.test(url)).map((url) => url + '?transport=tcp')
    return tcp.length ? { ...server, urls: [...urls, ...tcp] } : server
  })
  return { config: { ...config, iceServers } }
}

// A signalling outage can prevent new joins while existing data channels still work.
export function peerRoom(Peer, code, ready, receive, fail, status) {
  const id = code || String(10000000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000000))
  const address = 'karaoke-night-v3-' + id
  // Assign the phone ID here, avoiding a separate HTTP request before signalling.
  const phoneId = () => 'phone-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
  const peer = new Peer(code ? phoneId() : address, peerOptions(globalThis.peerjs?.util.defaultConfig))
  const guests = new Map()
  let channel,
    retry,
    attempts = 0,
    opened = false,
    stopped = false
  const closed = () => {
    if (!stopped) fail('Stanza chiusa o connessione interrotta.')
  }
  function reconnect() {
    if (stopped || retry || peer.destroyed) return
    if (!opened) return closed()
    if (!attempts) status('Connessione al servizio interrotta. Riprovo…')
    const delay = Math.min(15000, 1000 * 2 ** attempts++)
    retry = setTimeout(() => {
      retry = null
      if (stopped || peer.open) return
      if (peer.disconnected && !peer.destroyed) peer.reconnect()
      else reconnect()
    }, delay)
  }
  peer.on('disconnected', reconnect)
  peer.on('close', closed)
  peer.on('error', (error) => {
    if (stopped) return
    if (opened && ['network', 'socket-error', 'socket-closed', 'server-error'].includes(error.type)) {
      reconnect()
    } else if (opened && !code && ['peer-unavailable', 'webrtc', 'connection-closed'].includes(error.type)) {
      status('Un telefono non è riuscito a collegarsi. Gli altri restano in stanza.')
    } else if (error.type === 'peer-unavailable') {
      fail('Stanza non trovata. Ricontrolla il codice.')
    } else fail('Connessione non riuscita. Riprova o cambia rete.')
  })
  peer.on('open', () => {
    clearTimeout(retry)
    retry = null
    attempts = 0
    if (stopped) return
    if (opened) return status('Connessione ripristinata.')
    if (!code) {
      opened = true
      return ready(id)
    }
    status('Stanza richiesta. Collegamento diretto all’host…')
    try {
      channel = peer.connect(address, { reliable: true })
    } catch {
      return fail('Collegamento diretto non disponibile in questo browser.')
    }
    if (!channel) return closed()
    channel.on('open', () => {
      opened = true
      ready(id)
    })
    channel.on('data', (data) => {
      if (!stopped && (data?.type === 'state' || data?.type === 'live')) receive(data)
    })
    channel.on('close', closed)
    channel.on('error', closed)
  })
  peer.on('connection', (guest) => {
    if (stopped || code || guests.size >= 12) return guest.close()
    // Never use an identifier supplied by a remote phone as a local score key.
    const guestId = 'guest-' + crypto.getRandomValues(new Uint32Array(4)).join('-')
    guest.liveId = guestId
    let joined = false
    const timeout = setTimeout(remove, 20000)
    function remove() {
      if (!guests.delete(guest)) return
      clearTimeout(timeout)
      guest.close()
      if (joined && !stopped) receive({ type: 'left', id: guestId })
    }
    guests.set(guest, remove)
    guest.on('data', (msg) => {
      if (stopped || !guests.has(guest)) return
      if (msg?.type === 'hello' && !joined) {
        clearTimeout(timeout)
        joined = true
        receive({ type: 'hello', name: msg.name, token: msg.token, id: guestId })
      } else if (joined && msg?.type === 'mic')
        receive({ type: 'mic', enabled: msg.enabled === true, id: guestId })
      else if (joined && msg?.type === 'live') receive({ ...msg, id: guestId })
      else if (joined && msg?.type === 'pitch') receive({ type: 'pitch', hz: msg.hz, id: guestId })
    })
    guest.on('close', remove)
    guest.on('error', remove)
  })
  return {
    send(msg) {
      if (stopped) return
      const deliver = (connection) => {
        if (connection?.open && !(connection.dataChannel?.bufferedAmount > 65536)) connection.send(msg)
      }
      if (code) deliver(channel)
      else for (const guest of guests.keys()) {
        if (msg.type !== 'live' || msg.target === guest.liveId) deliver(guest)
      }
    },
    close() {
      if (stopped) return
      stopped = true
      clearTimeout(retry)
      for (const remove of guests.values()) remove()
      channel?.close()
      peer.destroy()
    },
  }
}
