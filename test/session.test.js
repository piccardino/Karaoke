import test from 'node:test'
import assert from 'node:assert/strict'
import { Session } from '../src/session.js'
const key = '0123456789abcdef0123456789abcdef'
test('a guest can recover the same score and spectators do not enter the final ranking', () => {
  const round = new Session()
  round.join('one', 'A', key)
  round.join('two', 'B')
  round.setMic('one', true)
  for (let t = 0; t < 2000; t += 100) {
    round.read('one', 330, t)
    round.sample(330, t)
  }
  round.leave('one')
  round.sample(330, 2100)
  round.join('new', 'A', key)
  const final = round.finish()
  assert.equal(final.length, 1)
  assert.equal(final[0].result.presence, 95)
  round.leave('new')
  round.join('three', 'C')
  assert.deepEqual(round.results(), final)
  round.reset()
  assert.deepEqual(round.results(), [])
})
test('stale or invalid frequencies and disabled microphones never earn points', () => {
  const round = new Session()
  round.join('id', 'A', key)
  round.setMic('id', true)
  round.read('id', 330, 0)
  for (let t = 300; t < 2000; t += 100) round.sample(330, t)
  round.read('id', Infinity, 2000)
  round.sample(330, 2000)
  round.setMic('id', false)
  round.read('id', 330, 2100)
  round.sample(330, 2100)
  assert.equal(round.singers.get('id').score.sung, 0)
  assert.equal(round.finish()[0].result, null)
})
