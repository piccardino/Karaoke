const stamp = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
export function parseLRC(raw) {
  const offset = Number(raw.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0) / 1000
  const lines = []
  for (const line of raw.split(/\r?\n/)) {
    const text = line
      .replace(stamp, '')
      .replace(/<\d+:\d+(?:\.\d+)?>/g, '')
      .trim()
    for (const [, min, sec, frac] of line.matchAll(stamp)) {
      if (+sec >= 60) continue
      lines.push({ time: 60 * min + Number(sec) + Number('0.' + (frac || 0)) - offset, text })
    }
  }
  return lines.sort((a, b) => a.time - b.time)
}

export function lineAt(lines, time) {
  let lo = 0,
    hi = lines.length
  while (lo < hi) {
    const middle = (lo + hi) >> 1
    if (lines[middle].time <= time) lo = middle + 1
    else hi = middle
  }
  return lo - 1
}

export function metadata(title, channel = '') {
  const clean = title
    .replace(
      /\s*[[(](?:[^\])]*?(?:official|video|audio|lyrics?|karaoke|strumentale|instrumental|testo|hd|4k|visualizer|remaster))[^\])]*[\])]/gi,
      '',
    )
    .replace(/\b(?:official (?:music )?video|karaoke(?: version)?|lyrics?|base musicale|strumentale)\b/gi, '')
    .replace(/\s*[|].*$/, '')
    .trim()
    .replace(/\s+[-–—]$/, '')
  const parts = clean.split(/\s+[-–—]\s+/)
  const artist = channel.replace(/(VEVO| - Topic|Official)$/i, '').trim()
  if (parts.length === 1) return { title: clean, artist: /karaoke/i.test(artist) ? '' : artist }
  if (artist && key(parts.at(-1)) === key(artist)) return { artist: parts.pop(), title: parts.join(' - ') }
  return { artist: parts.shift(), title: parts.join(' - ') }
}
const key = (s) =>
  String(s || '')
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
export function choose(rows, title, artist, duration) {
  const matches = []
  for (const item of rows) {
    if (item.instrumental) continue
    const name = key(item.trackName || item.name)
    const singer = key(item.artistName)
    const delta = duration && item.duration ? Math.abs(duration - item.duration) : 0
    if (!name || name !== key(title) || (artist && !singer.includes(key(artist))) || delta > 12) continue
    const lines = parseLRC(item.syncedLyrics || '')
    if (lines.some((l) => l.text)) matches.push({ lines, rank: 100 - delta })
    else if (item.plainLyrics) matches.push({ lines: [], plain: item.plainLyrics, rank: -delta })
  }
  return matches.sort((a, b) => b.rank - a.rank)[0]
}
export async function lookup(title, artist, duration, signal) {
  let plain
  const queries = [
    { track_name: title, ...(artist ? { artist_name: artist } : {}) },
    { q: [title, artist].join(' ').trim() },
  ]
  for (const params of queries) {
    const res = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(params), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]),
    })
    if (!res.ok) continue
    const rows = await res.json()
    const match = choose(rows, title, artist, duration) || (artist && choose(rows, artist, title, duration))
    if (match?.lines.length) return match
    plain ||= match
  }
  return plain
}
