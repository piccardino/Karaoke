import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'

const origin = 'https://piccardino.github.io'
const secret = 'only-for-unit-tests'
const invoke = (query, overrides = {}, options = {}) =>
  worker.fetch(
    new Request('https://worker.example/api/search', {
      method: 'POST',
      body: new URLSearchParams(query),
      headers: { origin, 'CF-Connecting-IP': '192.0.2.1' },
      ...options,
    }),
    {
      SITE_ORIGIN: origin,
      YOUTUBE_API_KEY: secret,
      PER_CLIENT: { limit: async ({ key }) => ({ success: key === '192.0.2.1' }) },
      PER_LOCATION: { limit: async () => ({ success: true }) },
      ...overrides,
    },
    { waitUntil() {} },
  )

test('origin, method, input and secret checked before contacting the provider', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error()
  })
  for (const [query, status, env, init] of [
    ['q=x', 403, {}, { headers: { origin: origin + '.example.org' } }],
    ['q=x', 403, {}, { headers: {} }],
    ['q=x', 405, {}, { method: 'GET', body: undefined }],
    ['q=x', 400, {}, { body: 'q=x' }],
    ['q=' + 'x'.repeat(2049), 400],
    ['q=%20', 400],
    ['q=x&q=y', 400],
    ['q=x&key=x', 400],
    ['q=' + 'x'.repeat(161), 400],
    ['q=x', 503, { YOUTUBE_API_KEY: '' }],
    ['q=x', 503, { PER_CLIENT: undefined }],
    ['q=x', 429, { PER_CLIENT: { limit: async () => ({ success: false }) } }],
    ['q=x', 429, { PER_LOCATION: { limit: async () => ({ success: false }) } }],
  ]) {
    const response = await invoke(query, env, init)
    assert.equal(response.status, status)
    if (status === 403) assert.equal(response.headers.get('Access-Control-Allow-Origin'), null)
    assert.equal(await response.text(), '')
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('the secret goes only to Google in a header and the response exposes just video metadata', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      private: secret,
      items: [
        {
          id: { videoId: 'abcdefghijk' },
          snippet: { title: 'Test', channelTitle: 'A', description: secret },
        },
        { id: { videoId: 'bad' } },
      ],
    }),
  )
  const response = await invoke('q=Test%20%20karaoke')
  assert.equal(response.status, 200)
  const [url, opts] = fetch.mock.calls[0].arguments
  assert.equal(new URL(url).origin, 'https://youtube.googleapis.com')
  assert.equal(new URL(url).searchParams.get('q'), 'Test karaoke')
  assert.ok(!url.includes(secret))
  assert.equal(new Headers(opts.headers).get('x-goog-api-key'), secret)
  assert.equal(opts.redirect, 'manual')
  assert.equal(response.headers.get('access-control-allow-origin'), origin)
  assert.deepEqual(await response.json(), {
    items: [{ id: { videoId: 'abcdefghijk' }, snippet: { title: 'Test', channelTitle: 'A' } }],
  })
})

test('upstream failures and exceptions never reflect a key', async (t) => {
  let step = 0
  t.mock.method(globalThis, 'fetch', async () => {
    if (++step === 1)
      return Response.json(
        { error: { message: secret, errors: [{ reason: 'quotaExceeded' }] } },
        { status: 403 },
      )
    throw Error(secret)
  })
  for (const code of [429, 502]) {
    const result = await invoke('q=x')
    assert.equal(result.status, code)
    assert.equal(await result.text(), '')
  }
})

test('repeated queries use public metadata from cache without caching credentials', async (t) => {
  const storage = new Map()
  const old = globalThis.caches
  t.after(() => {
    if (old === undefined) delete globalThis.caches
    else globalThis.caches = old
  })
  globalThis.caches = {
    default: {
      async put(key, value) {
        storage.set(key.url, value)
      },
      async match(key) {
        return storage.get(key.url)?.clone()
      },
    },
  }
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      items: [{ id: { videoId: 'abcdefghijk' }, snippet: { title: 'Test', channelTitle: 'A' } }],
    }),
  )
  const first = await invoke('q=Test')
  const second = await invoke('q=test')
  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(await first.json(), await second.json())
  for (const [url, response] of storage) {
    assert.ok(!url.includes(secret))
    assert.ok(!(await response.text()).includes(secret))
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=180')
  }
})
