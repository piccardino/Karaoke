import assert from 'node:assert/strict'
import { once } from 'node:events'
import WebSocket from 'ws'

const endpoint = process.argv[2] || 'ws://127.0.0.1:8793/rooms'
const sockets = []
const timeout = setTimeout(() => {
  throw Error('Room test timed out')
}, 25000)
function open(code) {
  const ws = new WebSocket(endpoint + (code ? '?join=' + code : ''), {
    origin: 'https://piccardino.github.io',
  })
  sockets.push(ws)
  return ws
}
async function read(ws) {
  return JSON.parse((await once(ws, 'message'))[0])
}
const send = (ws, data) => ws.send(JSON.stringify(data))
try {
  const host = open()
  const { code } = await read(host)
  assert.match(code, /^0\d{7}$/)
  const a = open(code)
  assert.equal((await read(a)).code, code)
  send(a, { type: 'hello', name: 'Uno', id: 'host' })
  const first = await read(host)
  assert.equal(first.name, 'Uno')
  assert.notEqual(first.id, 'host')
  const b = open(code)
  await read(b)
  send(b, { type: 'hello', name: 'Due' })
  const second = await read(host)
  assert.notEqual(second.id, first.id)
  send(a, { type: 'mic', enabled: true })
  assert.deepEqual(await read(host), { type: 'mic', enabled: true, id: first.id })
  send(b, { type: 'pitch', hz: 88, id: first.id })
  assert.deepEqual(await read(host), { type: 'pitch', hz: 88, id: second.id })
  const states = Promise.all([read(a), read(b)])
  send(host, { type: 'state', playing: true, title: 'Test', lines: ['a', 'b', 'c'] })
  for (const msg of await states) {
    assert.equal(msg.playing, true)
    assert.deepEqual(msg.lines, ['', '', ''])
  }
  send(a, { type: 'state', playing: false })
  assert.deepEqual(await read(host), { type: 'left', id: first.id })
  const results = [{ name: 'Due', result: { points: 88 } }]
  send(host, { type: 'state', finished: true, rows: results })
  assert.deepEqual((await read(b)).rows, results)
  host.close()
  assert.equal((await once(b, 'close'))[0], 4001)
  const expired = open(code)
  assert.equal((await once(expired, 'close'))[0], 4004)
  console.log('OK: two phones, host-only state, pitch, teardown and expired code')
} finally {
  clearTimeout(timeout)
  for (const socket of sockets) socket.terminate()
}
