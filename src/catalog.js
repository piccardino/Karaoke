// Links to the provider's Italian pages only. Karaoke Night never fetches media.
const provider = 'https://www.karafun.it/'
export const shelves = [
  ['Italia', 'playlist/top-italia-29/'],
  ['Duetti', 'styles/duetti/'],
  ['Rock italiano', 'playlist/made-in-italia-rock-edition-229/'],
  ['Anni 90', 'period/f1990t1999/'],
  ['Internazionali', 'playlist/karaoke-classics-68/'],
].map(([label, path]) => ({ label, url: provider + 'karaoke/' + path }))

export const picks = [
  [0, 'Olly', 'Balorda nostalgia', 'olly/balorda-nostalgia'],
  [0, 'Giorgia', 'La cura per me', 'giorgia/la-cura-per-me'],
  [0, 'Sal Da Vinci', 'Rossetto e caffè', 'sal-da-vinci/rossetto-e-caffe'],
  [0, 'Laura Pausini', 'La solitudine', 'laura-pausini/la-solitudine'],
  [0, 'Vasco Rossi', 'Albachiara', 'vasco-rossi/albachiara'],
  [0, 'Ricchi e Poveri', 'Sarà perché ti amo', 'ricchi-e-poveri/sara-perche-ti-amo'],
  [1, 'Lady Gaga & Bradley Cooper', 'Shallow', 'a-star-is-born-2018-film/shallow'],
  [1, 'Adriano Celentano & Mina', 'Acqua e sale', 'adriano-celentano/acqua-e-sale'],
  [1, 'Tananai & Annalisa', 'Storie brevi', 'tananai/storie-brevi'],
  [1, 'Al Bano & Romina Power', 'Felicità', 'al-bano-and-romina-power/felicita'],
  [1, 'Andrea Bocelli & Giorgia', 'Vivo per lei', 'andrea-bocelli/vivo-per-lei'],
  [1, 'Elisa & Luciano Ligabue', 'Gli ostacoli del cuore', 'elisa/gli-ostacoli-del-cuore'],
  [2, 'Måneskin', 'Morirò da re', 'maneskin/moriro-da-re'],
  [2, '883', 'Hanno ucciso l’uomo ragno', '883/hanno-ucciso-l-uomo-ragno'],
  [2, 'Gianna Nannini', 'Meravigliosa creatura', 'gianna-nannini/meravigliosa-creatura'],
  [2, 'Negramaro', 'Mentre tutto scorre', 'negramaro/mentre-tutto-scorre'],
  [2, 'Vasco Rossi', 'Bollicine', 'vasco-rossi/bollicine'],
  [2, 'Modà', 'Tappeto di fragole', 'moda/tappeto-di-fragole'],
  [3, 'Lùnapop', '50 Special', 'lunapop/50-special'],
  [3, 'Eros Ramazzotti', 'Più bella cosa', 'eros-ramazzotti/piu-bella-cosa'],
  [3, 'Oasis', 'Wonderwall', 'oasis/wonderwall'],
  [3, '883', 'Come mai', '883/come-mai'],
  [3, 'Luciano Ligabue', 'Certe notti', 'luciano-ligabue/certe-notti'],
  [3, 'Jovanotti', 'Ragazzo fortunato', 'jovanotti/ragazzo-fortunato'],
  [4, 'Queen', 'Bohemian Rhapsody', 'queen/bohemian-rhapsody'],
  [4, 'Lady Gaga', 'Poker Face', 'lady-gaga/poker-face'],
  [4, 'Vance Joy', 'Riptide', 'vance-joy/riptide'],
  [4, 'Dolly Parton', 'Jolene', 'dolly-parton/jolene'],
  [4, 'Michael Jackson', 'Beat It', 'michael-jackson/beat-it'],
  [4, 'Billy Joel', 'Piano Man', 'billy-joel/piano-man'],
].map(([shelf, artist, title, path]) => ({ shelf, artist, title, url: provider + 'karaoke/' + path + '/' }))

const normalize = (value) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function filterPicks(query, shelf = 0) {
  if (!query.trim()) return picks.filter((song) => song.shelf === shelf)
  const words = normalize(query).split(' ').filter(Boolean)
  return words.length
    ? picks.filter((song) => {
        const text = normalize(song.artist + ' ' + song.title)
        return words.every((w) => text.includes(w))
      })
    : []
}

export function catalogUrl(text) {
  const q = text.trim()
  const url = new URL(q ? 'search/' : 'karaoke/', provider)
  if (q) url.searchParams.set('query', q)
  return url.href
}

// The timer tracks the host's manual cues, not playback in another application.
export function manualTimer(now = () => performance.now()) {
  let elapsed = 0,
    start = null
  const time = () => elapsed + (start === null ? 0 : (now() - start) / 1000)
  function pause() {
    elapsed = time()
    start = null
  }
  return {
    mode: 'external',
    play() {
      start ??= now()
    },
    playing: () => start !== null,
    pause,
    time,
    seek(value) {
      elapsed = value
      if (start !== null) start = now()
    },
    duration: () => 0,
    destroy: pause,
  }
}
