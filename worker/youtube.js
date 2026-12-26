// Server-only. Keep credentials out of URLs, logs, errors and response data.
export function readQuery(params) {
  if (params.getAll('q').length !== 1 || [...params.keys()].some((k) => k !== 'q')) return null
  const q = params.get('q').normalize('NFC').trim().replace(/\s+/gu, ' ')
  return q && q.length <= 160 && !/[\x00-\x1f\x7f]/.test(q) ? q : null
}

export async function searchYouTube(query, secret) {
  const params = new URLSearchParams({
    q: query,
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: '12',
    fields: 'items(id/videoId,snippet(title,channelTitle))',
  })
  const response = await fetch('https://youtube.googleapis.com/youtube/v3/search?' + params, {
    headers: { 'X-Goog-Api-Key': secret },
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) {
    if (response.status === 429) return { status: 429 }
    if (response.status === 403) {
      const body = await response.json().catch(() => null)
      const reason = body?.error?.errors?.[0]?.reason
      if (
        ['quotaExceeded', 'rateLimitExceeded', 'dailyLimitExceeded', 'userRateLimitExceeded'].includes(reason)
      )
        return { status: 429 }
    }
    return { status: 502 }
  }
  const data = await response.json()
  if (!Array.isArray(data?.items)) return { status: 502 }
  const items = []
  for (const item of data.items.slice(0, 12)) {
    const videoId = item?.id?.videoId
    const { title, channelTitle } = item?.snippet || {}
    if (
      typeof videoId !== 'string' ||
      !/^[\w-]{11}$/.test(videoId) ||
      typeof title !== 'string' ||
      typeof channelTitle !== 'string'
    )
      continue
    items.push({ id: { videoId }, snippet: { title, channelTitle } })
  }
  return { status: 200, items }
}
