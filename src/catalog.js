// Local display names for Keynata Commons karaoke editions. See src/tracks/README.md.
export const picks = [
  [12201, 'Vetri al sole', 132, 175],
  [12208, 'Binario nove', 152, 152],
  [12233, 'Fuori stagione', 136, 170],
  [12246, 'Giro di boa', 140, 165],
  [12274, 'Fari accesi', 152, 152],
  [12280, 'Una curva in più', 152, 152],
  [12325, 'Sotto i portici', 140, 165],
  [12609, 'Onde corte', 136, 170],
  [12627, 'Camera con vista', 128, 180],
  [12672, 'Tè alla pesca', 128, 180],
  [12716, 'Radio estate', 136, 169],
  [12737, 'Due passi', 128, 180],
  [12806, 'Linea verde', 140, 165],
  [23000, 'Primo volo', 132, 175],
  [23009, 'Strade di casa', 128, 181],
  [23015, 'Piedi nudi', 128, 181],
  [23016, 'Centro città', 148, 156],
  [23017, 'Luci sul fiume', 144, 160],
  [23022, 'Corsa al mare', 148, 156],
  [23023, 'Dopo il temporale', 148, 156],
  [23024, 'Ultimo treno', 144, 160],
  [23026, 'Vento da nord', 148, 156],
  [23027, 'Da qui si vede tutto', 144, 160],
  [23028, 'Giorno libero', 152, 152],
  [23030, 'Lato B', 144, 214],
  [23033, 'Cartoline', 136, 226],
  [23035, 'Sopra i tetti', 132, 175],
  [23036, 'Notti leggere', 132, 175],
  [23037, 'Porte aperte', 140, 165],
  [23040, 'Conto alla rovescia', 152, 152],
  [23042, 'Senza orologio', 144, 161],
].map(([seed, title, bpm, duration]) => ({ seed, title, bpm, duration, artist: 'Keynata Commons' }))
export const ranges = ['Tutte', '128–132', '136–144', '148–152']
const normalize = (value) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function filterPicks(query, range = 0) {
  const words = normalize(query).split(' ')
  return picks.filter((song) => {
    const group = song.bpm <= 132 ? 1 : song.bpm <= 144 ? 2 : 3
    const text = normalize([song.title, song.artist, song.bpm, 'bpm', song.seed].join(' '))
    return (!range || group === range) && words.every((w) => text.includes(w))
  })
}
export function trackUrl(seed) {
  if (!picks.some((s) => s.seed === seed)) throw Error('Base non disponibile')
  return new URL('./tracks/' + seed + '.mid', import.meta.url)
}
