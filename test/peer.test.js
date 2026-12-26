import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { peerRoom } from '../src/peer.js'

class Peer extends EventEmitter {
  static current
  constructor() {
    super()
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
  const channel = peer.link
  channel.emit('open')
  peer.emit('open')
  assert.equal(peer.link, channel)
  assert.equal(count, 1)
  room.close()
})
