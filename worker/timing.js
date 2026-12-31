// Fixed provider and four metadata fields only. No user-controlled destinations or media.
export function timingQuery(params) {
  const keys = ['s', 'a', 'al', 'd']
  if ([...params.keys()].length !== keys.length) return null
  for (const key of keys) {
    const value = params.get(key)
    if (
      value === null ||
      (key !== 'al' && !value.trim()) ||
      value.length > 200 ||
      /[\x00-\x1f\x7f]/.test(value)
    )
      return null
  }
  if (!/^[1-9]\d{0,4}$/.test(params.get('d'))) return null
  return params
}

export async function fetchTiming(params, token) {
  const response = await fetch('https://api.betterlyrics.org/getLyrics?' + params, {
    headers: token ? { 'X-API-Key': token } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  })
  if (!response.ok || Number(response.headers.get('content-length')) > 1500000) return null
  const data = await response.json()
  if (typeof data?.ttml !== 'string' || !data.ttml || data.ttml.length > 512000) return null
  return { ttml: data.ttml, score: Number.isFinite(data.score) ? data.score : undefined }
}
