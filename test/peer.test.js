import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { peerOptions, peerRoom } from '../src/peer.js'

class Peer extends EventEmitter {
  static current
  constructor(id) {
    super()
    this.id = id
    Peer.current = this
  }
  connect() {
    return (this.link = new Link())
  }
  destroy() {
    this.destroyed = true
    this.emit('close')
  }
  reconnect() {
    this.disconnected = false
    this.emit('open')
  }
}
class Link extends EventEmitter {
  open = true
  messages = []
  send(msg) {
    this.messages.push(msg)
  }
  close() {
    this.open = false
    this.emit('close')
  }
}
test('signalling recovery preserves existing guest channels and does not create another room', async () => {
  let opened = 0
  const messages = []
  const host = peerRoom(
    Peer,
    undefined,
    () => opened++,
    (msg) => messages.push(msg),
    assert.fail,
    () => {},
  )
  const peer = Peer.current
  peer.emit('open')
  const phone = new Link()
  peer.emit('connection', phone)
  phone.emit('data', { type: 'hello', name: 'A' })
  peer.disconnected = true
  peer.emit('disconnected')
  host.send({ type: 'state' })
  assert.equal(phone.messages.length, 1)
  await new Promise((resolve) => setTimeout(resolve, 1100))
  assert.equal(peer.disconnected, false)
  assert.equal(opened, 1)
  peer.emit('error', { type: 'webrtc' })
  phone.emit('data', { type: 'pitch', hz: 330 })
  assert.equal(messages[0].id, messages[1].id)
  phone.close()
  assert.equal(messages[2].type, 'left')
  host.close()
  assert.ok(peer.destroyed)
})
test('guest reconnect does not open duplicate data channels or emit another hello', () => {
  let count = 0
  const room = peerRoom(
    Peer,
    '12345678',
    () => count++,
    () => {},
    assert.fail,
    () => {},
  )
  const peer = Peer.current
  peer.emit('open')
  assert.match(peer.id, /^phone-[0-9-]+$/)
  const channel = peer.link
  channel.emit('open')
  peer.emit('open')
  assert.equal(peer.link, channel)
  assert.equal(count, 1)
  room.close()
})

test('direct connection keeps default ICE servers and also offers TCP to the same TURN servers', () => {
  const config = {
    iceServers: [
      { urls: 'stun:example.org' },
      { urls: ['turn:a.example.org', 'turn:b.example.org?transport=tcp'], username: 'test' },
    ],
  }
  const options = peerOptions(config)
  assert.deepEqual(options.config.iceServers[0], config.iceServers[0])
  assert.deepEqual(options.config.iceServers[1], {
    urls: ['turn:a.example.org', 'turn:b.example.org?transport=tcp', 'turn:a.example.org?transport=tcp'],
    username: 'test',
  })
  assert.equal(config.iceServers[1].urls.length, 2)
  assert.deepEqual(peerOptions(), {})
})

test('live invitations are delivered only to the selected phone, and replies use the connection identity', () => {
  const inbox = []
  const host = peerRoom(
    Peer,
    undefined,
    () => {},
    (msg) => inbox.push(msg),
    assert.fail,
    () => {},
  )
  const peer = Peer.current
  peer.emit('open')
  const a = new Link(),
    b = new Link()
  for (const link of [a, b]) {
    peer.emit('connection', link)
    link.emit('data', { type: 'hello', name: 'same name' })
  }
  const invite = { type: 'live', action: 'invite', target: inbox[0].id, token: '123456789' }
  host.send(invite)
  assert.deepEqual(a.messages, [invite])
  assert.deepEqual(b.messages, [])
  b.emit('data', { ...invite, action: 'offer', id: inbox[0].id })
  assert.equal(inbox[2].id, inbox[1].id)
  host.close()
})
