import test from 'node:test'
import assert from 'node:assert/strict'
import { choose, parseLRC, metadata, lineAt } from '../src/lyrics.js'

test('multiple timestamps, global offset, fractions and seeking in both directions', () => {
  const lines = parseLRC('[offset:+250]\n[00:03.250][00:01.25]A\n[00:02.5]B\n[00:04.25]')
  assert.deepEqual(
    lines.map((l) => l.time),
    [1, 2.25, 3, 4],
  )
  assert.equal(lineAt(lines, 0), -1)
  assert.equal(lines[lineAt(lines, 4)].text, '')
  assert.equal(lines[lineAt(lines, 2.25)].text, 'B')
  assert.equal(lines[lineAt(lines, 1.9)].text, 'A')
})
test('matching prioritizes valid timestamps and close durations on the correct song', () => {
  const meta = metadata('Artista - Città (Karaoke Version) [Official Video]')
  assert.deepEqual(meta, { artist: 'Artista', title: 'Città' })
  const base = { trackName: 'Citta', artistName: 'Artista', duration: 120, plainLyrics: 'plain' }
  const synced = { ...base, syncedLyrics: '[00:02]Test', duration: 122 }
  const choice = choose(
    [base, { ...synced, artistName: 'Altro' }, { ...synced, duration: 90 }, synced],
    meta.title,
    meta.artist,
    120,
  )
  assert.equal(choice.lines[0].text, 'Test')
  assert.equal(choose([synced], 'Titolo', 'Artista', 120), undefined)
  assert.equal(choose([synced], 'Città', 'Artista', 180), undefined)
})

test('enhanced LRC tracks word boundaries after offsets and repeats', async () => {
  const { wordAt } = await import('../src/lyrics.js')
  const rows = parseLRC('[offset:100]\n[00:02.00][00:06.00]<00:02.00>Test <00:02.40>due<00:03.00>')
  assert.equal(rows[0].text, 'Test due')
  assert.deepEqual(wordAt(rows[0], 1.9), [0, 4])
  assert.deepEqual(wordAt(rows[1], 6.3), [5, 8])
  assert.equal(wordAt(rows[1], 7), null)
  assert.equal(wordAt({ time: 0, text: 'A' }, 1), null)
})
test('retry after a network error and preserve plain lyrics when the next search fails', async (t) => {
  const { lookup } = await import('../src/lyrics.js')
  let call = 0
  const song = { trackName: 'Titolo', artistName: 'Artista', plainLyrics: 'test' }
  t.mock.method(globalThis, 'fetch', async () => {
    if ([1, 4].includes(++call)) throw Error('offline')
    return Response.json([song])
  })
  for (let i = 0; i < 2; i++) {
    const result = await lookup('Titolo', 'Artista', 0, new AbortController().signal)
    assert.equal(result.plain, 'test')
  }
})
