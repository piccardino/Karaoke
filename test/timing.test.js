import test from 'node:test'
import assert from 'node:assert/strict'
import { parseLRC, wordAt } from '../src/lyrics.js'
import { resolveTiming, phrases, phraseAt } from '../src/timing.js'
import { readGuide, saveGuide } from '../src/video-guide.js'

const song = {
  trackName: 'Test',
  artistName: 'A',
  albumName: 'Album',
  syncedLyrics: '[00:01]a\n[00:04]b',
  duration: 100,
}
const detailed = '[00:01]<00:01>a <00:01.5>b<00:02>\n[00:04]<00:04>c <00:04.4>d<00:05>'
const lookup = () => resolveTiming('Test', 'A', 100, new AbortController().signal)

test('enhanced timings exclude the intro, instrumental breaks and outro', () => {
  const windows = phrases(parseLRC(detailed))
  assert.deepEqual(windows, [
    { time: 1, end: 2 },
    { time: 4, end: 5 },
  ])
  for (const t of [0, 2, 3.9, 5, 15]) assert.equal(phraseAt(windows, t), null)
  assert.equal(phraseAt(windows, 4).time, 4)
  assert.deepEqual(phrases(parseLRC('[00:01]a\n[00:20]b'))[0], { time: 1, end: 5.5 })
})
test('syllable gaps split a phrase without making each word a new attack', () => {
  const line = {
    time: 2,
    text: 'abc',
    end: 6,
    words: [
      { time: 0, until: 0.4, start: 0, end: 1 },
      { time: 0.4, until: 1, start: 1, end: 2 },
      { time: 3, until: 4, start: 2, end: 3 },
    ],
  }
  assert.deepEqual(phrases([line]), [
    { time: 2, end: 3 },
    { time: 5, end: 6 },
  ])
  assert.equal(wordAt(line, 3.5), null)
})
test('Karalyr exact match wins even if LRCLIB is slow, then cancels its request', async (t) => {
  let cancelled = false
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.includes('karalyr.com')) return Response.json({ ...song, syncedLyrics: detailed })
    return new Promise((_, reject) =>
      opts.signal.addEventListener('abort', () => {
        cancelled = true
        reject(opts.signal.reason)
      }),
    )
  })
  assert.equal((await lookup()).source, 'Karalyr')
  assert.ok(cancelled)
})
test('reject a different version, pass album metadata, survive a cache miss', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push({ url: new URL(url), body: opts.body })
    if (url.includes('karalyr.com')) return Response.json({ ...song, duration: 106, syncedLyrics: detailed })
    if (url.includes('lrclib.net')) return Response.json([song])
    return new Response(null, { status: 401 })
  })
  const hit = await lookup()
  assert.equal(hit.source, 'LRCLIB')
  assert.equal(calls.find((c) => c.url.pathname === '/api/timing').body.get('al'), 'Album')
  assert.equal(hit.lines.length, 2)
})
test('an aborted search cannot replace a newer track', async (t) => {
  const c = new AbortController()
  t.mock.method(globalThis, 'fetch', async () => {
    c.abort()
    return Response.json([song])
  })
  await assert.rejects(resolveTiming('Test', 'A', 100, c.signal), { name: 'AbortError' })
})
test('guides and adjustments are per-video, deletable, and optional in private mode', () => {
  const data = new Map()
  globalThis.localStorage = {
    setItem: (k, v) => data.set(k, v),
    getItem: (k) => data.get(k),
    removeItem: (k) => data.delete(k),
  }
  try {
    assert.ok(saveGuide('id1', '#BPM:120\n: 0 4 0 test\nE', -0.5))
    assert.equal(readGuide('id1').shift, -0.5)
    assert.equal(readGuide('id1').melody.length, 1)
    assert.equal(readGuide('id2'), undefined)
    assert.ok(saveGuide('id1', null))
    assert.equal(readGuide('id1'), undefined)
    globalThis.localStorage.setItem = () => {
      throw Error('full')
    }
    assert.equal(saveGuide('id1', 'a', 0), false)
  } finally {
    delete globalThis.localStorage
  }
})

test('worker validates timing requests, restricts destinations and keeps the optional secret server-side', async (t) => {
  const worker = (await import('../worker/index.js')).default
  const origin = 'https://piccardino.github.io'
  const limit = { limit: async () => ({ success: true }) }
  const send = (body) =>
    worker.fetch(
      new Request('https://worker.example/api/timing', {
        method: 'POST',
        body: new URLSearchParams(body),
        headers: { Origin: origin },
      }),
      { SITE_ORIGIN: origin, PER_CLIENT: limit, PER_LOCATION: limit, BETTERLYRICS_API_KEY: 'test-secret' },
    )
  const params = { a: 'artist', s: 'song', al: '', d: '100' }
  const provider = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(new URL(url).origin, 'https://api.betterlyrics.org')
    assert.equal(opts.headers['X-API-Key'], 'test-secret')
    return Response.json({ ttml: '<tt/>', score: 0.9, debug: 'test-secret' })
  })
  assert.equal((await send({ ...params, url: 'https://other.invalid' })).status, 400)
  assert.equal((await send({ ...params, d: 'NaN' })).status, 400)
  assert.equal(provider.mock.callCount(), 0)
  const r = await send(params)
  assert.equal(r.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual(await r.json(), { ttml: '<tt/>', score: 0.9 })
})
