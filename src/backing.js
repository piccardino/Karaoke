// Match only explicit backing versions. Treat an uncertain result as a manual choice.
const backing =
  /\b(?:karaoke|instrumental|strumentale|base musicale|senza voce|no vocals?|backing track|minus one)\b/i
const unsuitable =
  /\b(?:with (?:lead )?vocals?|con (?:la )?voce|voce guida|guide (?:melody|vocals?)|tutorial|reaction|medley|mashup|remix|sped up|slowed|cover live)\b/i
export const isBacking = (title) => backing.test(title) && !unsuitable.test(title)
const words = (text) =>
  String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .match(/[\p{L}\p{N}]+/gu) || []

const labels = new Set(
  (
    'karaoke instrumental strumentale base musicale senza voce no vocal vocals backing track minus one version versione original ' +
    'key tonalita originale lyric lyrics testo hd 4k con with by in the style of sing king italiano italiana piano official audio video'
  ).split(' '),
)

export function matchBacking(song, results) {
  const title = words(song.meta.title)
  const artist = words(song.meta.artist)
  if (!title.length || !artist.length || !artist.some((w) => !title.includes(w))) return
  const required = [...title, ...artist]
  let best,
    highest = -1
  for (const candidate of results) {
    if (candidate.id === song.id || !isBacking(candidate.title)) continue
    const tokens = words(candidate.title)
    // Require both names in the title, even when the channel is a karaoke publisher.
    const text = ' ' + tokens.join(' ') + ' '
    if (![title, artist].every((name) => text.includes(' ' + name.join(' ') + ' '))) continue
    const rest = tokens.filter((w) => !required.includes(w))
    if (rest.some((w) => !labels.has(w))) continue
    const score =
      100 -
      rest.length +
      (/\b(?:instrumental|strumentale|senza voce|no vocals?)\b/i.test(candidate.title) ? 4 : 0)
    if (score > highest) {
      best = candidate
      highest = score
    }
  }
  return best
}
