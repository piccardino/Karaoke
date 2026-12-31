import { timingQuery, fetchTiming } from './worker/timing.js'
import { readQuery, searchYouTube } from './worker/youtube.js'
import express from 'express'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { randomInt, randomUUID } from 'node:crypto'
import { WebSocketServer } from 'ws'
import { fileURLToPath } from 'node:url'

const app = express()
const root = fileURLToPath(new URL('.', import.meta.url))
const html = readFileSync(root + 'index.html', 'utf8')
  .replace('data-mode="static"', 'data-mode="server"')
  .replaceAll('https://cdn.jsdelivr.net/npm/@fontsource-variable/manrope@5.3.2/files/', '/fonts/')
app.get(['/', '/index.html'], (_, res) => res.type('html').send(html))
app.use('/src', express.static(root + 'src'))
app.use('/fonts', express.static(root + 'node_modules/@fontsource-variable/manrope/files'))
app.use('/three', express.static(root + 'node_modules/three/build'))
app.get('/qr.js', (_, res) => res.sendFile(root + 'node_modules/qrcode-generator/dist/qrcode.mjs'))
app.get('/sw.js', (_, res) => res.sendFile(root + 'sw.js'))
app.get('/api/config', (_, res) =>
  res.json({ search: !!process.env.YOUTUBE_API_KEY, publicUrl: process.env.PUBLIC_URL || '' }),
)

const searches = new Map()
setInterval(() => searches.clear(), 60000).unref()
app.post('/api/timing', express.urlencoded({ extended: false, limit: 2048 }), async (req, res) => {
  res.set('Cache-Control', 'no-store')
  if (!req.is('application/x-www-form-urlencoded')) return res.sendStatus(400)
  if (Object.values(req.body).some(value => typeof value !== 'string')) return res.sendStatus(400)
  const params = timingQuery(new URLSearchParams(req.body))
  if (!params) return res.sendStatus(400)
  const key = 'timing:' + req.ip
  const count = searches.get(key) || 0
  if (count >= 12) return res.sendStatus(429)
  searches.set(key, count + 1)
  try {
    const data = await fetchTiming(params, process.env.BETTERLYRICS_API_KEY)
    if (!data) return res.sendStatus(404)
    res.json(data)
  } catch {
    res.sendStatus(502)
  }
})
app.get('/api/search', async (req, res) => {
  res.set('Cache-Control', 'no-store')
  const q = readQuery(new URL(req.originalUrl, 'http://localhost').searchParams)
  if (!q) return res.sendStatus(400)
  if (!process.env.YOUTUBE_API_KEY) return res.sendStatus(503)
  const count = searches.get(req.ip) || 0
  if (count >= 12) return res.sendStatus(429)
  searches.set(req.ip, count + 1)
  try {
    const { status, items } = await searchYouTube(q, process.env.YOUTUBE_API_KEY)
    if (status !== 200) return res.sendStatus(status)
    res.json({ items })
  } catch {
    res.sendStatus(503)
  }
})

const server = createServer(app)
const sockets = new WebSocketServer({ server, path: '/rooms', maxPayload: 16384 })
const rooms = new Map()
const send = (socket, data) => {
  if (socket.readyState === 1 && socket.bufferedAmount < 65536) socket.send(JSON.stringify(data))
}
sockets.on('connection', (ws, req) => {
  try {
    if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return ws.close()
  } catch {
    return ws.close()
  }
  ws.on('error', () => ws.terminate())
  const id = randomUUID()
  let room,
    events = 0
  const limit = setInterval(() => {
    events = 0
  }, 1000)
  const timeout = setTimeout(() => {
    if (!room || (room.host !== ws && !ws.joined)) ws.close()
  }, 10000)
  ws.on('message', (raw) => {
    if (++events > 50) return ws.close()
    let msg
    try {
      msg = JSON.parse(raw)
    } catch {
      return ws.close()
    }
    if (!msg || typeof msg !== 'object') return ws.close()
    if (!room) {
      if (msg.type === 'create') {
        let code
        do {
          code = String(randomInt(10000000, 100000000))
        } while (rooms.has(code))
        room = { code, host: ws, guests: new Map() }
        rooms.set(code, room)
        return send(ws, { type: 'open', code })
      }
      if (msg.type !== 'join' || !rooms.has(msg.code) || rooms.get(msg.code).guests.size >= 12)
        return ws.close(4004)
      room = rooms.get(msg.code)
      room.guests.set(id, ws)
      send(ws, { type: 'open', code: room.code })
      return
    }
    if (room.host === ws) {
      if (msg.type === 'live') {
        const listener = room.guests.get(msg.target)
        if (listener?.joined) send(listener, msg)
      }
      if (msg.type === 'state') for (const guest of room.guests.values()) send(guest, msg)
    } else if (msg.type === 'hello' && !ws.joined) {
      ws.joined = true
      send(room.host, {
        type: 'hello',
        name: typeof msg.name === 'string' ? msg.name.slice(0, 20) : 'Ospite',
        token: typeof msg.token === 'string' ? msg.token.slice(0, 32) : undefined,
        id,
      })
    } else if (ws.joined && msg.type === 'live') {
      send(room.host, { ...msg, id })
    } else if (ws.joined && msg.type === 'pitch') {
      send(room.host, { type: 'pitch', hz: Number.isFinite(msg.hz) ? msg.hz : 0, id })
    } else if (ws.joined && msg.type === 'mic') {
      send(room.host, { type: 'mic', enabled: msg.enabled === true, id })
    }
  })
  ws.on('close', () => {
    clearInterval(limit)
    clearTimeout(timeout)
    if (!room) return
    if (room.host === ws) {
      rooms.delete(room.code)
      for (const guest of room.guests.values()) guest.close(4001)
    } else {
      room.guests.delete(id)
      send(room.host, { type: 'left', id })
    }
  })
})
const heartbeat = setInterval(() => {
  for (const ws of sockets.clients) {
    if (ws.waiting) ws.terminate()
    else {
      ws.waiting = true
      ws.once('pong', () => {
        ws.waiting = false
      })
      ws.ping()
    }
  }
}, 20000)
heartbeat.unref()
server.listen(process.env.PORT || 3000, () =>
  console.log('Karaoke Night • http://localhost:' + server.address().port),
)
