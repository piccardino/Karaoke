import test from 'node:test'
import assert from 'node:assert/strict'

test('the app owns fullscreen and a blocked start explains how to reach the inline player', async (t) => {
  let options
  class Player {
    constructor(div, opts) {
      options = opts
      queueMicrotask(opts.events.onReady)
    }
    destroy() {}
  }
  globalThis.document = { documentElement: { dataset: { mode: 'static' } }, createElement: () => ({}) }
  globalThis.location = { origin: 'https://example.test' }
  globalThis.window = { YT: { Player } }
  globalThis.YT = window.YT
  t.after(() => {
    for (const name of ['document', 'location', 'window', 'YT']) delete globalThis[name]
  })
  const { embed } = await import('../src/youtube.js')
  let visible = false
  const holder = { replaceChildren() {}, getClientRects: () => (visible ? [{}] : []) }
  const notices = []
  const session = new AbortController()
  const player = await embed({ id: '11111111111' }, holder, session.signal, assert.fail, (message) =>
    notices.push(message),
  )
  t.after(() => player.destroy())
  assert.equal(options.playerVars.fs, 0)
  assert.equal(options.playerVars.playsinline, 1)
  options.events.onAutoplayBlocked()
  assert.match(notices[0], /Esci da schermo intero/)
  visible = true
  options.events.onAutoplayBlocked()
  assert.match(notices[1], /^Premi Play/)
  session.abort()
  options.events.onAutoplayBlocked()
  assert.equal(notices.length, 2)
})
