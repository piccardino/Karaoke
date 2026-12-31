import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import WebSocket from 'ws'

test(
  'two guests, late join, pitch routing, host-only state and room teardown',
  { timeout: 10000 },
  async (t) => {
    const child = spawn(process.execPath, ['server.js'], {
      env: { ...process.env, PORT: '0', YOUTUBE_API_KEY: '' },
    })
    t.after(() => child.kill())
    const [output] = await once(child.stdout, 'data')
    const url = output.toString().trim().split(' ').at(-1).replace('localhost', '127.0.0.1')
    const open = async (data) => {
      const socket = new WebSocket(url.replace('http', 'ws') + '/rooms')
      t.after(() => socket.terminate())
      await once(socket, 'open')
      socket.send(JSON.stringify(data))
      return socket
    }
    async function incoming(socket) {
      const [frame] = await once(socket, 'message')
      return JSON.parse(frame)
    }
    const host = await open({ type: 'create' })
    const { code } = await incoming(host)
    assert.match(code, /^\d{8}$/)
    const guest = await open({ type: 'join', code })
    assert.equal((await incoming(guest)).code, code)
    guest.send(JSON.stringify({ type: 'hello', id: 'spoof', name: 'A' }))
    const joined = await incoming(host)
    assert.notEqual(joined.id, 'spoof')
    const second = await open({ type: 'join', code })
    await incoming(second)
    second.send(JSON.stringify({ type: 'state', title: 'ignored' }))
    second.send(JSON.stringify({ type: 'hello', name: 'B' }))
    assert.equal((await incoming(host)).name, 'B')
    second.send(JSON.stringify({ type: 'mic', enabled: true }))
    assert.equal((await incoming(host)).enabled, true)
    second.send(JSON.stringify({ type: 'pitch', hz: 330 }))
    const pitch = await incoming(host)
    assert.equal(pitch.hz, 330)
    assert.notEqual(pitch.id, joined.id)
    const invite = { type: 'live', action: 'invite', target: joined.id, token: '123456789' }
    host.send(JSON.stringify(invite))
    assert.deepEqual(await incoming(guest), invite)
    second.send(JSON.stringify({ type: 'live', action: 'stop', id: joined.id }))
    assert.equal((await incoming(host)).id, pitch.id)
    const state = { type: 'state', title: 'Test', playing: true }
    const both = Promise.all([incoming(guest), incoming(second)])
    host.send(JSON.stringify(state))
    assert.deepEqual(await both, [state, state])
    guest.close()
    assert.deepEqual(await incoming(host), { type: 'left', id: joined.id })
    host.close()
    assert.equal((await once(second, 'close'))[0], 4001)
    const expired = await open({ type: 'join', code })
    assert.equal((await once(expired, 'close'))[0], 4004)
  },
)
