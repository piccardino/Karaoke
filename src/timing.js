import { workerOrigin } from './search-config.js'
import { choose, lineAt, lookup } from './lyrics.js'

function clock(value) {
  if (!value || !/^(?:\d+:){0,2}\d+(?:\.\d+)?s?$/.test(value)) return NaN
  return value
    .replace(/s$/, '')
    .split(':')
    .reduce((n, part) => n * 60 + Number(part), 0)
}

// Keep only plain text and timings. Never attach provider markup to the page.
export function parseTTML(xml, duration) {
  if (typeof xml !== 'string' || xml.length > 512000 || /<!DOCTYPE/i.test(xml)) return []
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.documentElement.localName !== 'tt' || doc.querySelector('parsererror')) return []
  const lines = []
  for (const p of doc.getElementsByTagNameNS('*', 'p')) {
    const time = clock(p.getAttribute('begin'))
    const end = clock(p.getAttribute('end'))
    if (!(time >= 0 && end > time && end <= duration + 2)) return []
    let text = ''
    const words = []
    function visit(node) {
      if (node.nodeType === 3) text += node.data.replace(/\s+/g, ' ')
      if (node.nodeType !== 1 || node.getAttribute('ttm:role') === 'x-bg') return
      const begin = clock(node.getAttribute('begin'))
      const stop = clock(node.getAttribute('end'))
      if (node.localName === 'span' && begin >= time && stop > begin && stop <= end) {
        const start = text.length
        text += node.textContent.replace(/\s+/g, ' ')
        if (text.length > start)
          words.push({ time: begin - time, until: stop - time, start, end: text.length })
      } else {
        for (const child of node.childNodes) visit(child)
      }
    }
    visit(p)
    if (text.trim() && text.length < 1500) lines.push({ time, end, text, words })
  }
  return lines.sort((a, b) => a.time - b.time)
}

async function request(url, params, signal, post = false) {
  const local = new AbortController()
  const abort = () => local.abort()
  const timer = setTimeout(abort, post ? 3500 : 2200)
  signal.addEventListener('abort', abort, { once: true })
  try {
    if (signal.aborted) return
    const form = new URLSearchParams(params)
    const response = await fetch(post ? url : url + '?' + form, {
      ...(post ? { method: 'POST', body: form } : {}),
      signal: local.signal,
      credentials: 'omit',
      referrerPolicy: post ? 'strict-origin' : 'no-referrer',
    })
    if (!response.ok || Number(response.headers.get('content-length')) > 1500000) return
    const body = await response.text()
    if (body.length <= 1500000) return JSON.parse(body)
  } catch {
    // A provider can be offline, rate-limited or require a key on a cache miss.
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

function detailed(lines) {
  return lines?.length >= 2 && lines.filter((l) => l.words?.length >= 2).length >= lines.length / 2
}

export async function resolveTiming(title, artist, duration, signal) {
  if (signal.aborted) throw signal.reason
  const exact = Boolean(artist && title && duration > 0 && Number.isFinite(duration))
  const kara =
    exact &&
    request(
      'https://www.karalyr.com/api/get',
      {
        artist_name: artist,
        track_name: title,
        duration: Math.round(duration),
      },
      signal,
    )
  const local = new AbortController()
  const abort = () => local.abort()
  signal.addEventListener('abort', abort, { once: true })
  const lrclib = lookup(title, artist, duration, local.signal).then(
    (fallback) => ({ fallback }),
    (failure) => ({ failure }),
  )
  try {
    const row = await kara
    if (signal.aborted) throw signal.reason
    const match = row && Math.abs(row.duration - duration) <= 2 && choose([row], title, artist, duration)
    if (detailed(match?.lines)) return { ...match, source: 'Karalyr' }
    const { fallback, failure } = await lrclib
    if (signal.aborted) throw signal.reason
    if (exact && !(fallback?.delta > 2) && !detailed(fallback?.lines)) {
      const origin = globalThis.document?.documentElement?.dataset.mode === 'server' ? '' : workerOrigin
      const payload = await request(
        origin + '/api/timing',
        {
          s: fallback?.trackName || title,
          a: fallback?.artistName || artist,
          al: fallback?.album || '',
          d: Math.round(duration),
        },
        signal,
        true,
      )
      if (signal.aborted) throw signal.reason
      if (payload?.ttml && (payload.score == null || payload.score >= 0.85)) {
        try {
          const lines = parseTTML(payload.ttml, duration)
          if (detailed(lines)) return { lines, source: 'Better Lyrics' }
        } catch {
          // Malformed XML should never displace a usable LRC.
        }
      }
    }
    if (failure) throw failure
    return fallback && { ...fallback, source: 'LRCLIB' }
  } finally {
    local.abort()
    signal.removeEventListener('abort', abort)
  }
}

// Combine adjacent syllables. A singer need not re-attack every word in a legato phrase.
export function phrases(lines) {
  const list = []
  for (const [i, line] of lines.entries()) {
    if (!line.text.trim()) continue
    const next = lines[i + 1]?.time ?? Infinity
    const words = line.words || []
    const last = words.at(-1)
    const stop = line.end ?? (last && last.start === last.end ? line.time + last.time : undefined)
    const end = Math.min(next, stop ?? (last ? line.time + last.time + 0.65 : line.time + 4.5))
    let start = line.time
    const add = (until) => {
      if (until - start >= 0.18) list.push({ time: start, end: until })
    }
    for (let j = 1; j < words.length; j++) {
      const prev = words[j - 1]
      const until = prev.until ?? prev.time + 0.65
      const t = words[j].time
      if (t - until >= 0.55 && line.time + t < end && t > start - line.time) {
        add(line.time + until)
        start = line.time + t
      }
    }
    add(end)
  }
  return list
}

export function phraseAt(list, t) {
  const p = list[lineAt(list, t)]
  return p && t < p.end ? p : null
}
