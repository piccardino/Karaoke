const stamp = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
const wordStamp = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g
const seconds = ([, mm, ss, fraction]) => 60 * mm + Number(ss) + Number('0.' + (fraction || 0))

export function parseLRC(raw) {
  const offset = Number(raw.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0) / 1000
  const lines = []
  for (const line of raw.split(/\r?\n/)) {
    const stamps = [...line.matchAll(stamp)].filter((tag) => +tag[2] < 60)
    if (!stamps.length) continue
    const body = line.replace(stamp, '').trim()
    const text = body.replace(wordStamp, '').trim()
    const tags = [...body.matchAll(wordStamp)]
    const words = []
    let cursor = 0
    for (const [i, tag] of tags.entries()) {
      const phrase = body.slice(tag.index + tag[0].length, tags[i + 1]?.index).trim()
      const start = text.indexOf(phrase, cursor)
      if (start < 0 || +tag[2] >= 60) continue
      cursor = start + phrase.length
      words.push({ time: seconds(tag) - seconds(stamps[0]), start, end: cursor })
    }
    for (const tag of stamps) {
      lines.push({ time: seconds(tag) - offset, text, ...(words.length ? { words } : {}) })
    }
  }
  return lines.sort((a, b) => a.time - b.time)
}

export function wordAt(line, time) {
  if (!line?.words) return null
  const word = line.words[lineAt(line.words, time - line.time + 1e-6)]
  if (word?.until != null && time - line.time >= word.until) return null
  return word && word.end > word.start ? [word.start, word.end] : null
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
    .replace(/^\s*[-–—:]\s*/, '')
    .replace(/\s+(?:feat\.?|ft\.?)\s+.*?(?=\s+[-–—]\s+|$)/i, '')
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
    if (!item || item.instrumental) continue
    const name = key(item.trackName || item.name)
    const singer = key(item.artistName)
    const delta = duration && item.duration ? Math.abs(duration - item.duration) : 0
    if (!name || name !== key(title) || (artist && !singer.includes(key(artist))) || delta > 12) continue
    const lines = parseLRC(typeof item.syncedLyrics === 'string' ? item.syncedLyrics : '')
    const meta = { delta, album: item.albumName, artistName: item.artistName, trackName: item.trackName }
    if (lines.some((l) => l.text)) matches.push({ ...meta, lines, rank: 100 - delta })
    else if (item.plainLyrics) matches.push({ ...meta, lines: [], plain: item.plainLyrics, rank: -delta })
  }
  return matches.sort((a, b) => b.rank - a.rank)[0]
}
export async function lookup(title, artist, duration, signal) {
  let plain,
    responded = false
  const queries = [
    { track_name: title, ...(artist ? { artist_name: artist } : {}) },
    { q: [title, artist].join(' ').trim() },
  ]
  for (const params of queries) {
    if (signal.aborted) throw signal.reason
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timer = setTimeout(abort, 2200)
    signal.addEventListener('abort', abort, { once: true })
    try {
      const res = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(params), {
        signal: controller.signal,
      })
      if (res.status === 429) break
      if (!res.ok) continue
      const rows = await res.json()
      if (!Array.isArray(rows)) continue
      responded = true
      const match = choose(rows, title, artist, duration) || (artist && choose(rows, artist, title, duration))
      if (match?.lines.length) return match
      plain ||= match
    } catch {
      if (signal.aborted) throw signal.reason
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', abort)
    }
  }
  if (!responded) throw Error('LRCLIB non disponibile')
  return plain
}
