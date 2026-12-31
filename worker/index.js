import { timingQuery, fetchTiming } from './timing.js'
import { readQuery, searchYouTube } from './youtube.js'

// Read at most a small form even when Content-Length is absent.
async function formQuery(request, parse) {
  if (!request.body || request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') return null
  let body = ''
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 2048) {
      await reader.cancel()
      return null
    }
    body += decoder.decode(value, { stream: true })
  }
  return parse(new URLSearchParams(body + decoder.decode()))
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const headers = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
    }
    const error = (status) => new Response(null, { status, headers })
    const timing = url.pathname === '/api/timing'
    if (!timing && url.pathname !== '/api/search') return error(404)
    if (!env.SITE_ORIGIN || request.headers.get('Origin') !== env.SITE_ORIGIN) return error(403)
    headers['Access-Control-Allow-Origin'] = env.SITE_ORIGIN
    if (request.method !== 'POST') return error(405)
    if (url.search) return error(400)
    const query = await formQuery(request, timing ? timingQuery : readQuery).catch(() => null)
    if (!query) return error(400)
    if ((!timing && !env.YOUTUBE_API_KEY) || !env.PER_CLIENT || !env.PER_LOCATION) return error(503)
    try {
      // Only Cloudflare supplies this header at the public edge. Never accept X-Forwarded-For.
      const client = request.headers.get('CF-Connecting-IP') || 'unknown'
      if (timing) {
        if (!(await env.PER_CLIENT.limit({ key: 'timing:' + client })).success) return error(429)
        if (!(await env.PER_LOCATION.limit({ key: 'timing' })).success) return error(429)
        const data = await fetchTiming(query, env.BETTERLYRICS_API_KEY)
        return data ? Response.json(data, { headers }) : error(404)
      }
      if (!(await env.PER_CLIENT.limit({ key: client })).success) return error(429)
      // Cache only public search metadata. No secret, audio, IP or upstream errors.
      const cache = typeof caches === 'undefined' ? undefined : caches.default
      const cacheUrl = new URL('/search-cache/v1', url.origin)
      cacheUrl.searchParams.set('q', query.toLowerCase())
      const key = new Request(cacheUrl)
      const hit = await cache?.match(key).catch(() => undefined)
      if (hit) return Response.json(await hit.json(), { headers })
      if (!(await env.PER_LOCATION.limit({ key: 'youtube-search' })).success) return error(429)
      const { status, items } = await searchYouTube(query, env.YOUTUBE_API_KEY)
      if (status !== 200) return error(status)
      const body = { items }
      if (cache && items.length) {
        const entry = Response.json(body, { headers: { 'Cache-Control': 'public, max-age=180' } })
        ctx.waitUntil(cache.put(key, entry).catch(() => {}))
      }
      return Response.json(body, { headers })
    } catch {
      return error(502)
    }
  },
}
