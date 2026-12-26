import { readQuery, searchYouTube } from './youtube.js'

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    const headers = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
    }
    const error = (status) => new Response(null, { status, headers })
    if (url.pathname !== '/api/search') return error(404)
    if (!env.SITE_ORIGIN || request.headers.get('Origin') !== env.SITE_ORIGIN) return error(403)
    headers['Access-Control-Allow-Origin'] = env.SITE_ORIGIN
    if (request.method !== 'GET') return error(405)
    const query = readQuery(url.searchParams)
    if (!query) return error(400)
    if (!env.YOUTUBE_API_KEY || !env.PER_CLIENT || !env.PER_LOCATION) return error(503)
    try {
      // Only Cloudflare supplies this header at the public edge. Never accept X-Forwarded-For.
      const client = request.headers.get('CF-Connecting-IP') || 'unknown'
      if (!(await env.PER_CLIENT.limit({ key: client })).success) return error(429)
      // Cache only public search metadata. No secret, audio, IP or upstream errors.
      const cache = globalThis.caches?.default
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
