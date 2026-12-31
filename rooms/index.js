import { DurableObject } from 'cloudflare:workers'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/rooms') return new Response(null, { status: 404 })
    if (!env.SITE_ORIGIN || request.headers.get('Origin') !== env.SITE_ORIGIN)
      return new Response(null, { status: 403 })
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response(null, { status: 426 })
    const join = url.searchParams.get('join')
    if (join !== null && !/^0\d{7}$/.test(join)) return new Response(null, { status: 400 })
    const key = request.headers.get('CF-Connecting-IP') || 'unknown'
    if (!(await env.OPENS.limit({ key })).success) return new Response(null, { status: 429 })

    // A host can only request a fresh code. Existing rooms cannot be taken over.
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = join ?? String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000000).padStart(8, '0')
      const room = env.ROOMS.getByName(code)
      const res = await room.fetch('https://room/' + code + (join ? '?guest' : ''), {
        headers: { Upgrade: 'websocket' },
      })
      if (res.status !== 409) return res
    }
    return new Response(null, { status: 503 })
  },
}

// The socket attachments survive hibernation. No recordings or room history are stored.
export class KaraokeRoom extends DurableObject {
  fetch(request) {
    const url = new URL(request.url)
    const guest = url.searchParams.has('guest')
    const host = this.ctx.getWebSockets('host')[0]
    const phones = this.ctx.getWebSockets('phone')
    if (!guest && (host || phones.length)) return new Response(null, { status: 409 })
    const [client, socket] = Object.values(new WebSocketPair())
    const response = new Response(null, { status: 101, webSocket: client })
    if (guest && (!host || host.readyState !== 1 || phones.length >= 12)) {
      socket.accept()
      socket.close(4004, 'Room unavailable')
      return response
    }
    this.ctx.acceptWebSocket(socket, [guest ? 'phone' : 'host'])
    socket.serializeAttachment({ id: guest ? crypto.randomUUID() : 'host', joined: false })
    socket.send(JSON.stringify({ type: 'open', code: url.pathname.slice(1) }))
    return response
  }

  webSocketMessage(socket, raw) {
    if (typeof raw !== 'string' || raw.length > 8192) return socket.close(4002)
    const state = socket.deserializeAttachment()
    const second = Math.floor(Date.now() / 1000)
    if (second !== state.second) {
      state.second = second
      state.count = 0
    }
    if (++state.count > 50) return socket.close(4002)
    let msg
    try {
      msg = JSON.parse(raw)
    } catch {
      return socket.close(4002)
    }
    if (!msg || typeof msg !== 'object') return socket.close(4002)
    const { id } = state
    if (id === 'host') {
      if (msg.type !== 'state') return socket.close(4002)
      const data = JSON.stringify({
        type: 'state',
        playing: !!msg.playing,
        finished: !!msg.finished,
        free: !!msg.free,
        guided: !!msg.guided,
        title: msg.title ? '1' : '',
        lines: ['', '', ''],
        rows: msg.finished && Array.isArray(msg.rows) ? msg.rows.slice(0, 13) : [],
      })
      for (const phone of this.ctx.getWebSockets('phone')) {
        if (phone.readyState === 1 && phone.deserializeAttachment().joined) phone.send(data)
      }
    } else {
      const host = this.ctx.getWebSockets('host')[0]
      if (!host || host.readyState !== 1) return socket.close(4001)
      let data
      if (!state.joined && msg.type === 'hello') {
        state.joined = true
        data = {
          type: 'hello',
          id,
          name: String(msg.name || 'Ospite').slice(0, 20),
          token: typeof msg.token === 'string' ? msg.token.slice(0, 32) : undefined,
        }
      } else if (state.joined && msg.type === 'mic') {
        data = { type: 'mic', id, enabled: msg.enabled === true }
      } else if (state.joined && msg.type === 'pitch') {
        data = { type: 'pitch', id, hz: Number.isFinite(msg.hz) ? msg.hz : 0 }
      } else return socket.close(4002)
      host.send(JSON.stringify(data))
    }
    socket.serializeAttachment(state)
  }

  webSocketClose(socket, code) {
    const { id, joined } = socket.deserializeAttachment()
    if (id === 'host') {
      for (const phone of this.ctx.getWebSockets('phone')) phone.close(4001)
    } else if (joined) {
      const host = this.ctx.getWebSockets('host')[0]
      if (host?.readyState === 1) host.send(JSON.stringify({ type: 'left', id }))
    }
    socket.close(code === 1000 ? 1000 : 4001)
  }

  webSocketError(socket) {
    this.webSocketClose(socket, 4001)
  }
}
