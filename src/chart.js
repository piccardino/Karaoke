// UltraStar single-part charts with absolute timestamps. Never follow media
// links or filenames embedded in a chart. The player supplies its own clock.
export function parseChart(raw) {
  if (!/^#BPM\s*:/im.test(raw.trimStart())) return null
  const rows = raw.trimStart().split(/\r?\n/)
  const header = (name) =>
    rows
      .find((s) => s.toUpperCase().startsWith('#' + name + ':'))
      ?.split(':')[1]
      ?.trim()
  const number = (value) => Number(value?.replace(',', '.'))
  const bpm = number(header('BPM')),
    gap = number(header('GAP') ?? '0') / 1000
  if (!Number.isFinite(bpm) || bpm <= 0 || !Number.isFinite(gap))
    throw Error('Tempo o ritardo UltraStar non valido.')
  if (/^(yes|true|1)$/i.test(header('RELATIVE')) || rows.some((s) => /^(?:P\s*[123]|B\s)/i.test(s)))
    throw Error('Scegli una traccia UltraStar a voce singola, con tempi assoluti e BPM costante.')
  const beat = 15 / bpm,
    melody = [],
    lines = []
  let line,
    last = -Infinity
  for (const row of rows) {
    if (!row.trim() || row.startsWith('#')) continue
    if (row.trim() === 'E') break
    if (row.startsWith('-')) {
      line = null
      continue
    }
    const m = /^([:*FRG])\s+(-?\d+)\s+(\d+)\s+(-?\d+)(?:[ \t](.*))?$/.exec(row)
    if (!m) throw Error('Riga UltraStar non valida.')
    const [, type, offset, length, pitch, text = ''] = m
    const time = gap + Number(offset) * beat,
      end = time + Number(length) * beat,
      key = 60 + Number(pitch)
    if (!Number.isFinite(time) || !Number.isFinite(end) || time < last || end <= time || key < 0 || key > 127)
      throw Error('Controlla i tempi e le note del file UltraStar.')
    last = time
    if (!line) {
      line = { time, text: '', words: [] }
      lines.push(line)
    }
    const start = line.text.length
    line.text += text
    line.words.push({ time: time - line.time, start, end: line.text.length })
    // Freestyle and spoken sections have words but no pitch target.
    if (type === ':' || type === '*') melody.push({ time, end, key })
  }
  if (!melody.length) throw Error('Nel file mancano le note da cantare.')
  return { melody, lines }
}
