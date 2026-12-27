import { icons, icon } from './icons.js'
import { motion, setMotion, react } from './visualizer.js'
import { config, connect, makeQR } from './room.js'
import { microphone, localPlayer } from './audio.js'
import { isBacking, matchBacking } from './backing.js'
import { note } from './pitch.js'
import { Session } from './session.js'
import { metadata, parseLRC, lookup, lineAt, wordAt } from './lyrics.js'
import { videoId, search, embed, searchEndpoint } from './youtube.js'
icons()

const $ = (id) => document.getElementById(id)
const dialog = $('dialog'),
  content = $('content')
const escape = (text) =>
  String(text ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const clock = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
const button = (action, text, glyph, style = 'outline') =>
  '<button type="button" class="' +
  style +
  '" data-action="' +
  action +
  '" data-icon="' +
  glyph +
  '">' +
  text +
  '</button>'
let toastTimer,
  modalVersion = 0
function notice(text) {
  if (dialog.open) {
    let area = content.querySelector('.notice')
    if (!area) {
      area = document.createElement('small')
      area.className = 'notice'
      area.setAttribute('role', 'alert')
      content.append(area)
    }
    area.textContent = text
    return
  }
  clearTimeout(toastTimer)
  $('toast').hidden = false
  $('toast').textContent = text
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4300)
}
function modal(title, html) {
  modalVersion++
  $('toast').hidden = true
  $('modalTitle').textContent = title
  content.innerHTML = html
  icons(content)
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  content.querySelector('[autofocus]')?.focus()
  return modalVersion
}
function page(id) {
  dialog.close()
  for (const name of ['home', 'player', 'phone']) $(name).hidden = name !== id
  document.querySelector('nav').hidden = id === 'phone'
  $('joinBtn').hidden = id === 'phone'
  document.querySelector('nav [data-action=home]').classList.toggle('active', id === 'home')
  window.scrollTo(0, 0)
}

let guestPlaying = false,
  guestTrack = '',
  micToken = 0,
  wakeLock,
  requestingLock = false
// A per-tab token lets a phone recover its own score in the same round.
const guestToken = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
  n.toString(16).padStart(2, '0'),
).join('')

function needsScreen() {
  return (
    document.visibilityState === 'visible' &&
    !!(mic || guestPlaying || (player && !finished && player.playing()))
  )
}
async function keepScreen() {
  if (!needsScreen()) {
    await wakeLock?.release().catch(() => {})
    return
  }
  if (!navigator.wakeLock || wakeLock || requestingLock) return
  requestingLock = true
  try {
    const lock = await navigator.wakeLock.request('screen')
    wakeLock = lock
    lock.addEventListener(
      'release',
      () => {
        if (wakeLock === lock) wakeLock = null
      },
      { once: true },
    )
    if (!needsScreen()) await lock.release()
  } catch {
    /* Screen lock is optional and may be denied in battery saver. */
  } finally {
    requestingLock = false
  }
}
document.addEventListener('visibilitychange', keepScreen)

let player,
  track,
  session,
  lyricsRequest,
  mic,
  micPending = false,
  room,
  roomCode,
  guestName
let lines = [],
  plain = '',
  shift = 0,
  finished = false,
  lyricKey,
  previousPlaying,
  elapsedTicks = 0
const round = new Session()
const singers = round.singers,
  queue = []
let favorites = []
try {
  const saved = JSON.parse(localStorage.favorites || '[]')
  if (Array.isArray(saved)) favorites = saved.filter((item) => /^[\w-]{11}$/.test(item?.id))
} catch {
  /* Private browsing can disable storage. */
}
const isFavorite = (song) => favorites.some((v) => v.id === song.id)
function favorite(song) {
  favorites = isFavorite(song)
    ? favorites.filter((v) => v.id !== song.id)
    : [...favorites, { id: song.id, title: song.title, artist: song.artist }]
  try {
    localStorage.favorites = JSON.stringify(favorites)
  } catch {
    notice('Preferiti disponibili solo per questa sessione.')
  }
  if (track) $('like').classList.toggle('liked', isFavorite(track))
}
function updateCount() {
  $('count').hidden = !queue.length
  $('count').textContent = queue.length
}
function collection(title, items) {
  const isQueue = items === queue
  const isSaved = items === favorites
  modal(
    title,
    items.length
      ? ''
      : '<p>' +
          (isSaved
            ? 'Premi il cuore su un video per salvarlo qui.'
            : isQueue
              ? 'Usa il pulsante + nei risultati per aggiungere brani.'
              : 'Nessun video disponibile.') +
          '</p>',
  )
  for (const song of items) {
    const row = document.createElement('div')
    row.className = 'item'
    row.innerHTML =
      '<button><img alt="" src="https://i.ytimg.com/vi/' +
      encodeURIComponent(song.id) +
      '/default.jpg"><span>' +
      escape(song.title) +
      '</span></button>' +
      '<button class="icon" aria-label="' +
      (isQueue ? 'Rimuovi dalla scaletta' : 'Aggiungi alla scaletta') +
      '">' +
      icon(isQueue ? 'close' : 'plus') +
      '</button>' +
      '<button class="icon" aria-label="Preferiti">' +
      icon('heart') +
      '</button>'
    const [play, add, like] = row.children
    const remove = () => {
      queue.splice(queue.indexOf(song), 1)
      updateCount()
    }
    play.onclick = () => {
      if (isQueue) remove()
      select({ ...song }, { auto: (isSaved || isQueue) && $('bases').checked })
    }
    add.onclick = () => {
      if (isQueue) {
        remove()
        collection(title, queue)
      } else {
        queue.push({ ...song })
        updateCount()
        add.innerHTML = icon('check')
      }
    }
    like.classList.toggle('liked', isFavorite(song))
    like.onclick = () => {
      favorite(song)
      if (isSaved) collection(title, favorites)
      else like.classList.toggle('liked', isFavorite(song))
    }
    content.append(row)
  }
}
$('like').onclick = () => favorite(track)

async function find(q, manual = false) {
  const id = videoId(q)
  if (id) return select({ id, title: 'Video YouTube' }, { auto: !manual && $('bases').checked })
  if (/^https?:/i.test(q)) return notice('Incolla il link di un singolo video YouTube.')
  const preferBase = manual || $('bases').checked
  const query = q + (preferBase && !isBacking(q) ? ' karaoke' : '')
  const version = modal('Cerca su YouTube', '<p>Ricerca in corso…</p>')
  let items,
    limited = false
  try {
    items = await search(query)
  } catch (error) {
    limited = error.status === 429
  }
  if (!dialog.open || version !== modalVersion) return
  if (items?.length) {
    if (preferBase) items.sort((a, b) => Number(isBacking(b.title)) - Number(isBacking(a.title)))
    return collection('Risultati YouTube', items)
  }
  modal(
    'Cerca su YouTube',
    '<p>' +
      (items
        ? 'Nessun video riproducibile trovato.'
        : limited
          ? 'Limite di ricerca raggiunto. Riprova più tardi.'
          : 'Ricerca integrata momentaneamente non disponibile.') +
      ' Puoi cercare il brano su YouTube e incollare qui il link.</p>' +
      '<a class="primary" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/results?search_query=' +
      encodeURIComponent(query) +
      '">' +
      icon('youtube') +
      'Apri YouTube</a>' +
      '<form id="linkForm"><input type="url" aria-label="Link YouTube" placeholder="Incolla il link del video" required><button class="outline">Apri video</button></form>',
  )
  $('linkForm').onsubmit = (e) => {
    e.preventDefault()
    find(e.target.elements[0].value.trim(), manual)
  }
}
$('search').onsubmit = (e) => {
  e.preventDefault()
  if ($('query').value.trim()) find($('query').value.trim())
}
$('findBase').onclick = () => {
  if (track.title === 'Video YouTube') return notice('Avvia prima il video per riconoscere il brano.')
  if (track.candidates?.length) return collection('Altre versioni', track.candidates)
  find([track.meta.artist, track.meta.title].join(' ').trim(), true)
}
// Keep two independent official videos. Never change a performance in progress.
function offerVersion(song, other, isOriginal) {
  $('versions').hidden = $('alternate').hidden = false
  $('baseStatus').textContent = isOriginal
    ? 'Video originale · Trovata una possibile base karaoke.'
    : 'Base karaoke · Video alternativo scelto per titolo e artista.'
  $('baseStatus').textContent += ' Cambiando video riparti da zero.'
  $('alternate').textContent = isOriginal ? 'Passa alla base' : 'Torna all’originale'
  $('alternate').onclick = () => select(other, { other: song, original: !isOriginal })
}

async function autoBacking(song, signal) {
  if (!song.auto || song.title === 'Video YouTube' || song.manual) return
  song.auto = false
  if (isBacking(song.title)) return
  const { artist, title } = song.meta
  $('versions').hidden = false
  const status = $('baseStatus')
  if (!artist || !title) {
    status.textContent = 'Artista o titolo incerto. Scegli la base manualmente.'
    return
  }
  status.textContent = 'Cerco una base per questo video…'
  try {
    const results = await search([artist, title, 'karaoke'].join(' '), signal)
    if (signal.aborted) return
    if (!results) throw Error()
    song.candidates = results.filter((r) => r.id !== song.id)
    const match = matchBacking(song, song.candidates)
    if (!match) {
      status.textContent = 'Nessuna base sicura. Resta attivo il video originale.'
      return
    }
    const base = { ...match, sourceMeta: song.meta }
    if (
      !song.started &&
      !player.playing() &&
      !player.time() &&
      !finished &&
      !dialog.open &&
      !song.manual &&
      !shift
    ) {
      return select(base, { other: song, original: false })
    }
    offerVersion(song, base, true)
  } catch (error) {
    if (!signal.aborted)
      status.textContent =
        error.status === 429
          ? 'Limite di ricerca raggiunto. Puoi usare il video originale.'
          : 'Ricerca basi non disponibile. Resta attivo il video originale.'
  }
}

async function settings() {
  const available = await searchEndpoint()
  modal(
    'Impostazioni',
    '<label class="toggle"><input id="animations" type="checkbox" ' +
      (motion() ? 'checked' : '') +
      '><span></span>Animazioni Three.js</label>' +
      '<small>La riduzione del movimento del dispositivo ha la precedenza.</small>' +
      (available
        ? '<p>La ricerca YouTube è configurata per tutti i dispositivi.</p>'
        : '<p>Puoi aprire un video incollando il link YouTube nella barra di ricerca.</p>'),
  )
  $('animations').onchange = (e) => setMotion(e.target.checked)
}

function upload() {
  modal(
    'Carica brano',
    '<form id="files"><label>Audio o base strumentale<input type="file" id="mix" accept="audio/*" required></label>' +
      '<label class="toggle"><input id="reduce" type="checkbox" checked><span></span>Riduci la voce all’apertura</label>' +
      '<label>Voce isolata, facoltativa<input type="file" id="guide" accept="audio/*"></label>' +
      '<small>Per valutare le note e regolare solo la voce usa una base e la sua voce separata, allineate dall’inizio. Con un solo file stereo il filtro può attenuare anche gli strumenti centrali.</small>' +
      '<label>Testo sincronizzato, facoltativo<input type="file" id="lrc" accept=".lrc,.txt"></label>' +
      '<small>L’audio resta in memoria fino al cambio brano o all’uscita. Nella stanza si vedono titolo e righe sincronizzate.</small><button class="primary">Apri nel player</button></form>',
  )
  $('files').onsubmit = async (e) => {
    e.preventDefault()
    const file = $('mix').files[0],
      guide = $('guide').files[0],
      lrc = $('lrc').files[0]
    if (lrc?.size > 512000) return notice('File di testo troppo grande.')
    if (file.size + (guide?.size || 0) > 125000000) return notice('Seleziona al massimo 125 MB di audio.')
    select({ title: file.name.replace(/\.[^.]+$/, ''), file, guide, lrc, reduce: $('reduce').checked })
  }
}
function clearFiles() {
  for (const input of content.querySelectorAll('input[type=file]')) input.value = ''
}
dialog.addEventListener('close', () => {
  if (!dialog.open) clearFiles()
})
function resetTrack() {
  session?.abort()
  lyricsRequest?.abort()
  player?.destroy()
  player = track = null
  clearFiles()
  $('track').textContent = ''
  $('voiceNote').textContent = ''
  $('versions').hidden = $('alternate').hidden = true
  $('alternate').onclick = null
  $('baseStatus').textContent = ''
  keepScreen()
  $('video').replaceChildren()
  lines = []
  shift = 0
  plain = ''
  lyricKey = previousPlaying = undefined
  finished = false
  round.reset()
  $('scores').replaceChildren()
  $('lines').replaceChildren()
  $('status').textContent = ''
  $('seek').value = 0
  $('duration').textContent = $('elapsed').textContent = '0:00'
  $('play').disabled = true
  $('seek').disabled = true
  $('play').innerHTML = icon('play')
  $('voiceRow').hidden = $('findBase').hidden = true
  $('record').classList.remove('playing')
}
async function select(song, { auto = false, other, original } = {}) {
  resetTrack()
  track = song
  song.auto = auto
  song.started = false
  song.checked = false
  session = new AbortController()
  const { signal } = session
  page('player')
  $('track').textContent = song.title
  $('like').hidden = !song.id
  $('like').classList.toggle('liked', isFavorite(song))
  $('video').hidden = !song.id
  $('record').hidden = !!song.id
  if (other) offerVersion(song, other, original)
  $('status').textContent = 'Caricamento…'
  sendState()
  try {
    const current = song.id
      ? await embed(song, $('video'), signal, finish, notice)
      : await localPlayer(song.file, song.guide, finish, signal)
    if (signal.aborted) {
      current.destroy()
      return
    }
    player = current
  } catch (e) {
    if (signal.aborted) return
    delete song.file
    delete song.guide
    delete song.lrc
    $('status').textContent = song.id
      ? e.message
      : 'Impossibile leggere l’audio. Prova con un MP3 o WAV valido.'
    return
  }
  delete song.file
  delete song.guide
  $('play').disabled = false
  $('seek').disabled = false
  $('track').textContent = song.title
  song.meta = song.sourceMeta || metadata(song.title, song.artist)
  $('findBase').hidden = !song.id
  const guided = player.mode === 'guide'
  $('voiceRow').hidden = !!song.id
  $('voice').disabled = player.mode === 'mono'
  $('voice').value = song.reduce && !$('voice').disabled ? 20 : 100
  $('voiceValue').textContent = $('voice').value + '%'
  $('vLabel').innerHTML =
    icon('mic') + (guided ? 'Voce' : player.mode === 'adaptive' ? 'Voce stimata' : 'Centro')
  $('voiceNote').textContent = guided
    ? 'Voce separata · Punteggio per intonazione'
    : player.mode === 'mono'
      ? 'Il file mono non ha un centro stereo da attenuare.'
      : player.mode === 'adaptive'
        ? 'Filtro stereo attivo. Anche gli strumenti centrali possono attenuarsi. Al 100% ascolti il mix originale.'
        : 'Filtro stereo di base. Riduce anche gli strumenti al centro.'
  player.volume($('volume').value / 100)
  player.voice?.($('voice').value / 100)
  if (song.id) autoBacking(song, signal)
  if (song.lrc) {
    const file = song.lrc
    delete song.lrc
    await readText(file)
  } else if (song.id && song.title !== 'Video YouTube') loadText()
  else if (song.id) $('status').textContent = 'Avvia il video per riconoscere il brano.'
  else $('status').textContent = 'Importa un LRC o cerca il testo da Sincronizza.'
  tick()
}
$('volume').oninput = (e) => player?.volume(e.target.value / 100)
$('voice').oninput = (e) => {
  $('voiceValue').textContent = e.target.value + '%'
  player?.voice?.(e.target.value / 100)
}
$('seek').oninput = (e) => {
  player?.seek(+e.target.value)
  tick()
}
$('play').onclick = () => {
  if (finished) replay()
  else if (player.playing()) player.pause()
  else {
    track.started = true
    player.play()
  }
}
$('restart').onclick = () => {
  if (player) replay()
}
$('finish').onclick = finish
function replay() {
  finished = false
  round.reset()
  player.seek(0)
  player.play()
  dialog.close()
  tick()
}

function updateText(data, message) {
  lines = data?.lines || []
  plain = lines.length ? '' : data?.plain || ''
  lyricKey = undefined
  $('status').textContent =
    message ||
    (lines.length
      ? 'Testo sincronizzato'
      : plain
        ? 'Testo senza sincronizzazione'
        : 'Testo non trovato. Controlla titolo e artista o importa un LRC.')
  tick()
}
async function readText(file) {
  if (file.size > 512000) return notice('File di testo troppo grande.')
  lyricsRequest?.abort()
  lyricsRequest = new AbortController()
  const { signal } = lyricsRequest
  track.manual = true
  try {
    const raw = await file.text()
    if (!signal.aborted) {
      if (raw.trim()) updateText({ lines: parseLRC(raw), plain: raw })
      else $('status').textContent = 'Il file di testo è vuoto.'
    }
  } catch {
    if (!signal.aborted) notice('Errore di lettura del testo.')
  }
}
async function loadText() {
  lyricsRequest?.abort()
  lyricsRequest = new AbortController()
  const { signal } = lyricsRequest
  $('status').textContent = 'Ricerca su LRCLIB…'
  try {
    track.durationKnown = !!player.duration()
    const data = await lookup(track.meta.title, track.meta.artist, player.duration(), signal)
    if (signal.aborted) return
    if (!data && (lines.length || plain))
      $('status').textContent = 'Nessun risultato. Mantengo il testo attuale.'
    else updateText(data)
  } catch {
    if (!signal.aborted) $('status').textContent = 'LRCLIB non disponibile. Puoi importare il tuo LRC.'
  }
}
function lyrics() {
  if (!player) return notice('Attendi il caricamento del brano.')
  modal(
    'Sincronizza testo',
    '<div class="row spread"><button id="delay" class="outline">− 0,25 s</button><b id="offset"></b><button id="advance" class="outline">+ 0,25 s</button></div>' +
      '<small>Il segno + anticipa le righe. Il segno − le ritarda.</small>' +
      '<label>Importa testo<input id="import" type="file" accept=".lrc,.txt"></label>' +
      '<form id="match"><label>Titolo<input id="titleField" required></label><label>Artista<input id="artistField"></label><button class="primary">Cerca su LRCLIB</button></form>',
  )
  $('titleField').value = track.meta.title
  $('artistField').value = track.meta.artist
  const adjust = (amount) => {
    shift += amount
    $('offset').textContent = (shift > 0 ? '+' : '') + shift.toFixed(2) + ' s'
    tick()
  }
  adjust(0)
  $('delay').onclick = () => adjust(-0.25)
  $('advance').onclick = () => adjust(0.25)
  $('import').onchange = (e) => {
    if (e.target.files[0]) {
      readText(e.target.files[0])
      dialog.close()
    }
  }
  $('match').onsubmit = (e) => {
    e.preventDefault()
    track.manual = true
    track.meta = { title: $('titleField').value.trim(), artist: $('artistField').value.trim() }
    dialog.close()
    loadText()
  }
}

function displayLines(container, rows, text = '', word = null) {
  container.classList.toggle('plain', !!text)
  if (text) {
    container.textContent = text
    return
  }
  container.replaceChildren()
  rows.forEach((value, i) => {
    const row = document.createElement(i === 1 ? 'strong' : 'div')
    row.textContent = value || '\u00a0'
    if (i === 1 && typeof value === 'string' && Array.isArray(word)) {
      const [a, b] = word
      if (Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b > a && b <= value.length) {
        const highlight = document.createElement('mark')
        highlight.textContent = value.slice(a, b)
        row.replaceChildren(value.slice(0, a), highlight, value.slice(b))
      }
    }
    container.append(row)
  })
}
function lyricWindow(time = (player?.time() || 0) + shift) {
  const idx = lineAt(lines, time)
  const word = wordAt(lines[idx], time)
  const rows = [lines[idx - 1]?.text, lines[idx]?.text || (lines.length ? '♪' : ''), lines[idx + 1]?.text]
  return { rows, word, key: idx + '-' + (word?.[0] ?? '') }
}
function summary(rows, guided) {
  return (
    '<small>' +
    (guided
      ? 'Intonazione rispetto alla voce guida, anche in un’altra ottava, e presenza.'
      : 'Canto libero · Stima di stabilità e presenza della voce. Senza guida non si verifica la melodia.') +
    '</small>' +
    (rows.length
      ? rows
          .map(
            (s) =>
              '<div class="score"><div class="row spread"><strong>' +
              escape(s.name) +
              '</strong><b>' +
              (s.result ? escape(s.result.points) + '/100' : '—') +
              '</b></div><small>' +
              (s.result
                ? (guided ? 'Intonazione ' : 'Stabilità ') +
                  escape(s.result.accuracy) +
                  '% · Presenza ' +
                  escape(s.result.presence) +
                  '%'
                : 'Voce insufficiente per un voto') +
              '</small></div>',
          )
          .join('')
      : '<p>Nessun microfono attivo. Attivane uno prima di cantare.</p>')
  )
}
function finish() {
  if (!player || finished) return
  player.pause()
  finished = true
  round.finish()
  stopMic()
  const html =
    summary(round.results(), player.mode === 'guide') +
    '<small>Per un altro giro riattiva il microfono.</small>'
  modal(
    'Risultati',
    html +
      (queue.length ? button('next', 'Prossimo brano', 'arrow', 'primary') : '') +
      button('replay', 'Canta di nuovo', 'restart') +
      button('home', 'Torna alla home', 'home'),
  )
  sendState()
}
function tick() {
  if (!player) return
  const playing = player.playing()
  if (playing) track.started = true
  if (track.id && !track.checked && (playing || (track.auto && !track.manual))) {
    const data = player.info()
    if (data.title && (player.duration() || track.auto)) {
      track.checked = !!player.duration()
      if (track.title !== data.title || !track.artist || !track.durationKnown || track.auto) {
        track.title = data.title
        track.artist = data.author || track.artist || ''
        $('track').textContent = track.title
        if (!track.manual) {
          track.meta = track.sourceMeta || metadata(track.title, track.artist)
          autoBacking(track, session.signal)
          loadText()
        }
      }
    }
  }
  if (finished && playing && !previousPlaying && !dialog.open) {
    finished = false
    round.reset()
  }
  if (playing !== previousPlaying) {
    $('play').innerHTML = icon(playing ? 'pause' : 'play')
    $('play').ariaLabel = playing ? 'Pausa' : 'Riproduci'
    $('record').classList.toggle('playing', playing)
    previousPlaying = playing
    keepScreen()
    sendState()
  }
  const time = player.time(),
    duration = player.duration()
  $('elapsed').textContent = clock(time)
  $('duration').textContent = clock(duration)
  $('seek').max = duration || 1
  if (!$('seek').matches(':active')) $('seek').value = Math.min(time, duration || 1)
  const view = lyricWindow(time + shift)
  if (view.key !== lyricKey) {
    lyricKey = view.key
    displayLines($('lines'), view.rows, plain, view.word)
    sendState()
  }
}
function announceMic(enabled) {
  if (guestName) room?.send({ type: 'mic', enabled })
  else round.setMic('host', enabled)
  keepScreen()
}
function stopMic() {
  micToken++
  const enabled = !!mic
  mic?.close()
  mic = null
  micPending = false
  if (enabled) announceMic(false)
  else keepScreen()
  react(0)
  updateMicButtons()
}
function updateMicButtons() {
  document.querySelectorAll('[data-action=toggleMic]').forEach((node) => {
    node.innerHTML =
      icon('mic') + (mic ? 'Spegni microfono' : micPending ? 'Consenti accesso…' : 'Attiva microfono')
    node.disabled = micPending
  })
  document.querySelectorAll('.reading').forEach((node) => (node.textContent = mic ? 'In ascolto…' : ''))
}
async function toggleMic() {
  if (mic) return stopMic()
  if (micPending) return
  const token = ++micToken
  micPending = true
  updateMicButtons()
  try {
    const input = await microphone(() => {
      if (token === micToken) {
        stopMic()
        notice('Microfono scollegato. Riattivalo per continuare.')
      }
    })
    if (token !== micToken) {
      input.close()
      return
    }
    mic = input
    if (!guestName && !$('player').hidden && !singers.has('host')) round.join('host', 'Host')
    announceMic(true)
  } catch (e) {
    if (token !== micToken) return
    notice(
      e.name === 'NotAllowedError'
        ? 'Accesso negato. Consenti il microfono nelle impostazioni del browser.'
        : e.message,
    )
  } finally {
    if (token === micToken) {
      micPending = false
      updateMicButtons()
    }
  }
}
function testMic() {
  modal(
    'Prova microfono',
    '<p>Canta una nota per controllare il microfono. Usa le cuffie per ridurre il rientro della base.</p><div class="reading"></div>' +
      button('toggleMic', 'Attiva microfono', 'mic', 'primary') +
      '<small>La prova termina quando chiudi questa finestra.</small>',
  )
  updateMicButtons()
}
dialog.addEventListener('close', () => {
  if ($('modalTitle').textContent === 'Prova microfono') stopMic()
  if ($('modalTitle').textContent === 'Connessione' && !roomCode) room?.close()
})

function sendState() {
  if (!roomCode || guestName) return
  const view = lyricWindow()
  room.send({
    type: 'state',
    title: track?.title.slice(0, 180) || '',
    playing: !finished && !!player?.playing(),
    word: view.word,
    lines: view.rows.map((t) => t?.slice(0, 320)),
    finished,
    guided: player?.mode === 'guide',
    rows: finished ? round.results() : [],
  })
}
function receive(msg) {
  if (guestName) {
    if (
      msg.type !== 'state' ||
      !Array.isArray(msg.lines) ||
      msg.lines.length !== 3 ||
      !Array.isArray(msg.rows)
    )
      return
    const guestPlayingBefore = guestPlaying
    guestPlaying = !!msg.playing && !msg.finished
    $('phoneTitle').textContent = msg.finished ? 'Risultati' : msg.title || 'In attesa del brano'
    const key = JSON.stringify([msg.title, msg.lines, msg.word, msg.playing, msg.finished])
    if (key !== lyricKey) {
      lyricKey = key
      displayLines($('phoneLines'), msg.lines, '', msg.word)
      $('phoneLines').hidden = msg.finished || !msg.title
    }
    if ((msg.finished && !finished) || (!msg.title && guestTrack)) stopMic()
    if (guestPlayingBefore !== guestPlaying) keepScreen()
    guestTrack = msg.title
    finished = !!msg.finished
    $('phoneScores').innerHTML = msg.finished
      ? summary(msg.rows.filter((s) => s && typeof s.name === 'string').slice(0, 13), msg.guided)
      : '<small>' + (msg.playing ? 'In riproduzione' : msg.title ? 'In pausa' : '') + '</small>'
    return
  }
  if (msg.type === 'hello' && !singers.has(msg.id)) {
    round.join(msg.id, msg.name, msg.token)
    roomLabels()
    sendState()
  }
  if (msg.type === 'left') {
    round.leave(msg.id)
    roomLabels()
  }
  if (msg.type === 'mic' && round.setMic(msg.id, msg.enabled === true)) roomLabels()
  if (msg.type === 'pitch') round.read(msg.id, msg.hz, performance.now())
}
function roomLabels() {
  const names = [...singers]
    .filter(([id]) => id !== 'host')
    .map(([, s]) => s.name + (s.active ? ' (microfono acceso)' : ' (microfono spento)'))
  $('roomTitle').textContent = roomCode ? 'Stanza ' + roomCode : 'Crea stanza'
  $('roomNote').textContent = roomCode
    ? names.length + ' collegati · Mostra QR'
    : 'Collega i telefoni con il QR'
  $('liveRoom').innerHTML = icon('qr') + (roomCode || 'Stanza')
  $('joinBtn').innerHTML = roomCode ? icon('qr') + 'Stanza' : icon('enter') + 'Unisciti'
  if ($('members')) $('members').textContent = names.join(' · ') || 'In attesa dei cantanti…'
}
function leave() {
  room?.close()
  room = roomCode = undefined
  if (guestName) {
    guestPlaying = false
    guestTrack = ''
    stopMic()
    guestName = undefined
    history.replaceState(null, '', location.pathname)
    page('home')
  }
  for (const id of singers.keys()) if (id !== 'host') singers.delete(id)
  round.disconnected.clear()
  roomLabels()
  dialog.close()
}
function openRoom(code, name) {
  room?.close()
  modal('Connessione', '<p>Apertura della stanza…</p>')
  room = connect(
    code,
    (id) => {
      if (!dialog.open || $('modalTitle').textContent !== 'Connessione') {
        room.close()
        return
      }
      roomCode = id
      if (code) {
        resetTrack()
        stopMic()
        singers.clear()
        guestPlaying = false
        guestName = name
        page('phone')
        $('codeLabel').textContent = 'Stanza ' + id + ' · ' + name
        $('phoneTitle').textContent = 'In attesa del brano'
        $('phoneScores').replaceChildren()
        room.send({ type: 'hello', name, token: guestToken })
      } else if (dialog.open) invite()
      roomLabels()
    },
    receive,
    (message) => {
      leave()
      if (code && !message.startsWith('Stanza chiusa')) {
        join(code)
        $('name').value = name
      }
      notice(message)
    },
    notice,
  )
}
async function invite() {
  if (!roomCode) return openRoom()
  const activeRoom = room
  const { publicUrl } = await config
  if (!roomCode || room !== activeRoom) return
  const link = new URL(location.href)
  if (publicUrl) {
    try {
      const external = new URL(publicUrl)
      if (!['http:', 'https:'].includes(external.protocol)) throw Error('URL')
      link.href = external.href
    } catch {
      notice('Indirizzo pubblico non valido.')
    }
  }
  link.search = '?room=' + roomCode
  link.hash = ''
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(link.hostname)
  modal(
    'Stanza ' + roomCode,
    '<div id="qr"></div><p class="center">Scansiona il QR con il telefono o inserisci il codice stanza.</p>' +
      '<small id="members" class="center"></small>' +
      (local || link.protocol !== 'https:'
        ? '<small class="notice">Per altri dispositivi usa un indirizzo HTTPS raggiungibile. Configura PUBLIC_URL o apri l’app dal dominio pubblico.</small>'
        : '') +
      '<button class="primary" data-icon="copy" id="copy">Copia invito</button>' +
      button('leave', 'Chiudi stanza', 'exit'),
  )
  roomLabels()
  $('copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(link.href)
      $('copy').textContent = 'Copiato'
    } catch {
      notice(link.href)
    }
  }
  try {
    await makeQR(link.href, $('qr'))
  } catch {
    notice('QR non disponibile. Usa il codice o copia l’invito.')
  }
}
function join(code = '') {
  if (roomCode) return invite()
  modal(
    'Unisciti alla stanza',
    '<form id="joinForm"><label>Il tuo nome<input id="name" autofocus required maxlength="20" placeholder="Nome"></label>' +
      '<label>Codice stanza<input id="code" inputmode="numeric" pattern="[0-9]{8}" required maxlength="8" placeholder="8 cifre"></label>' +
      '<small>Il telefono mostra il testo e analizza la voce in locale. Per cantare, attiva il microfono dopo l’ingresso.</small><button class="primary">Entra</button></form>',
  )
  $('code').value = code
  $('joinForm').onsubmit = (e) => {
    e.preventDefault()
    const name = $('name').value.trim()
    if (!name) return notice('Inserisci il tuo nome.')
    openRoom($('code').value, name)
  }
}
function home() {
  if (guestName) return leave()
  resetTrack()
  stopMic()
  singers.delete('host')
  page('home')
  sendState()
}
const actions = {
  home,
  leave,
  settings,
  lyrics,
  finish,
  upload,
  replay,
  join: () => join(),
  room: invite,
  close: () => dialog.close(),
  mic: testMic,
  toggleMic,
  queue: () => collection('Scaletta', queue),
  favorites: () => collection('Preferiti', favorites),
  next: () => {
    select(queue.shift(), { auto: $('bases').checked })
    updateCount()
  },
}
document.addEventListener('click', (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action
  if (action) actions[action]()
})

setInterval(() => {
  const hz = mic?.read() || 0
  if (mic) {
    document
      .querySelectorAll('.reading')
      .forEach((node) => (node.textContent = note(hz) + (hz ? ' · ' + Math.round(hz) + ' Hz' : '')))
    react(hz ? 1 : 0)
  }
  if (guestName) {
    if (mic && guestPlaying) room.send({ type: 'pitch', hz })
    return
  }
  if (mic) round.read('host', hz, performance.now())
  if (player) {
    tick()
    if (!finished && player.playing() && (singers.size || round.disconnected.size)) {
      const time = player.time()
      const currentLine = lines[lineAt(lines, time + shift)]
      const rest = lines.length && (!currentLine?.text || time + shift - currentLine.time > 12)
      const expected = player.mode === 'guide' ? player.reference(time) : rest ? 0 : undefined
      round.sample(expected, performance.now())
    }
    if (++elapsedTicks % 2 === 0) {
      $('scores').textContent = [...singers.values()]
        .map(
          (s) =>
            s.name +
            ' · ' +
            (!s.active && !s.score.frames ? 'Mic spento' : (s.score.result()?.points ?? '—') + '/100'),
        )
        .join('   •   ')
      // Text and playback changes are sent immediately. Refresh idle screens once per second.
      if (elapsedTicks % 10 === 0 && !finished) sendState()
    }
  }
}, 100)
window.addEventListener('pagehide', () => {
  stopMic()
  room?.close()
  resetTrack()
  dialog.close()
  content.replaceChildren()
  if (!guestName) page('home')
})
window.addEventListener('pageshow', (event) => {
  if (event.persisted && room) leave()
})
const code = new URLSearchParams(location.search).get('room')
if (code) {
  history.replaceState(null, '', location.pathname)
  join(code)
}
