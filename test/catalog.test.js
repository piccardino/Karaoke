import test from 'node:test'
import assert from 'node:assert/strict'
import { picks, shelves, filterPicks, catalogUrl, manualTimer } from '../src/catalog.js'

test('catalog entries link exclusively to distinct official song pages', () => {
  assert.equal(new Set(picks.map((s) => s.url)).size, picks.length)
  for (const entry of [...picks, ...shelves])
    assert.match(entry.url, /^https:\/\/www\.karafun\.it\/karaoke\/[a-z0-9-]+\/[a-z0-9-]+\/$/)
  for (const [i] of shelves.entries()) assert.equal(filterPicks('', i).length, 6)
})
test('search ignores accents across categories and encodes a query without changing the domain', () => {
  assert.equal(filterPicks('perche RICCHI', 2)[0].title, 'Sarà perché ti amo')
  assert.equal(filterPicks('maneskin')[0].artist, 'Måneskin')
  assert.equal(filterPicks('nonpresentenellaselezione').length, 0)
  const q = 'A & B #C?query=<x>'
  const url = new URL(catalogUrl(q))
  assert.equal(url.origin, 'https://www.karafun.it')
  assert.equal(url.pathname, '/search/')
  assert.deepEqual([...url.searchParams], [['query', q]])
  assert.equal(catalogUrl(' '), 'https://www.karafun.it/karaoke/')
})
test('external scoring clock follows host play, pause, restart and teardown', () => {
  let t = 0
  const player = manualTimer(() => t)
  assert.equal(player.playing(), false)
  player.play()
  t = 2500
  player.play()
  assert.equal(player.time(), 2.5)
  player.pause()
  t = 4000
  assert.equal(player.time(), 2.5)
  player.play()
  t = 5000
  assert.equal(player.time(), 3.5)
  player.seek(0)
  assert.equal(player.time(), 0)
  player.destroy()
  t = 7000
  assert.equal(player.time(), 0)
})
