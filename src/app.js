import { icons, icon } from './icons.js'
import { motion, setMotion, react } from './visualizer.js'
import { config, connect, makeQR } from './room.js'
import { microphone, localPlayer } from './audio.js'
import { Score, note } from './pitch.js'
import { metadata, parseLRC, lookup, lineAt } from './lyrics.js'
import { videoId, search, embed } from './youtube.js'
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

let guestPlaying = false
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
const singers = new Map(),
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
      select({ ...song })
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

async function find(q) {
  const id = videoId(q)
  if (id) return select({ id, title: 'Video YouTube' })
  if (/^https?:/i.test(q)) return notice('Incolla il link di un singolo video YouTube.')
  const query = q + ($('bases').checked && !/karaoke/i.test(q) ? ' karaoke' : '')
  const version = modal('Cerca su YouTube', '<p>Ricerca in corso…</p>')
  let items, problem
  try {
    items = await search(query)
  } catch {
    problem = true
  }
  if (!dialog.open || version !== modalVersion) return
  if (items) return collection('Risultati YouTube', items)
  modal(
    'Cerca su YouTube',
    '<p>' +
      (problem
        ? 'Ricerca integrata non disponibile.'
        : 'Per la ricerca integrata serve una chiave YouTube Data API.') +
      ' Puoi cercare il brano su YouTube e incollare qui il link.</p>' +
      '<a class="primary" target="_blank" rel="noopener noreferrer" href="https://www.youtube.com/results?search_query=' +
      encodeURIComponent(query) +
      '">' +
      icon('youtube') +
      'Apri YouTube</a>' +
      '<form id="linkForm"><input type="url" aria-label="Link YouTube" placeholder="Incolla il link del video" required><button class="outline">Apri video</button></form>' +
      button('settings', 'Impostazioni', 'settings'),
  )
  $('linkForm').onsubmit = (e) => {
    e.preventDefault()
    find(e.target.elements[0].value.trim())
  }
}
$('search').onsubmit = (e) => {
  e.preventDefault()
  if ($('query').value.trim()) find($('query').value.trim())
}
$('findBase').onclick = () => {
  $('bases').checked = true
  find([track.meta.artist, track.meta.title].join(' ').trim())
}
async function settings() {
  const { search: available } = await config
  modal(
    'Impostazioni',
    '<label class="toggle"><input id="animations" type="checkbox" ' +
      (motion() ? 'checked' : '') +
      '><span></span>Animazioni Three.js</label>' +
      '<small>La riduzione del movimento del dispositivo ha la precedenza.</small>' +
      (available
        ? '<p>Ricerca YouTube configurata sul server.</p>'
        : '<form id="keys"><label>Chiave YouTube Data API v3<input type="password" id="key" autocomplete="off" placeholder="Facoltativa"></label>' +
          '<small>Solo per questa scheda. Usa una chiave limitata al dominio e alla Data API v3. Lascia vuoto per rimuoverla.</small><button class="primary">Salva</button></form>'),
  )
  $('animations').onchange = (e) => setMotion(e.target.checked)
  if (!available) {
    $('key').value = sessionStorage.ytKey || ''
    $('keys').onsubmit = (e) => {
      e.preventDefault()
      sessionStorage.ytKey = $('key').value.trim()
      dialog.close()
    }
  }
}

function upload() {
  modal(
    'Carica brano',
    '<form id="files"><label>Audio o base strumentale<input type="file" id="mix" accept="audio/*" required></label>' +
      '<label>Voce isolata, facoltativa<input type="file" id="guide" accept="audio/*"></label>' +
      '<small>Per valutare le note e regolare solo la voce usa una base e la sua voce separata, allineate dall’inizio. Con un unico file stereo puoi attenuare il centro del mix.</small>' +
      '<label>Testo sincronizzato, facoltativo<input type="file" id="lrc" accept=".lrc,.txt"></label>' +
      '<small>I file restano sul dispositivo. Nella stanza si vedono titolo e righe sincronizzate.</small><button class="primary">Apri nel player</button></form>',
  )
  $('files').onsubmit = async (e) => {
    e.preventDefault()
    const file = $('mix').files[0],
      guide = $('guide').files[0],
      lrc = $('lrc').files[0]
    if (lrc?.size > 512000) return notice('File di testo troppo grande.')
    if (file.size + (guide?.size || 0) > 125000000) return notice('Seleziona al massimo 125 MB di audio.')
    select({ title: file.name.replace(/\.[^.]+$/, ''), file, guide, lrc })
  }
}
function resetTrack() {
  session?.abort()
  lyricsRequest?.abort()
  player?.destroy()
  player = track = null
  $('video').replaceChildren()
  lines = []
  shift = 0
  plain = ''
  lyricKey = previousPlaying = undefined
  finished = false
  for (const singer of singers.values()) singer.score = new Score()
  $('scores').replaceChildren()
  $('lines').replaceChildren()
  $('status').textContent = ''
  $('seek').value = 0
  $('duration').textContent = $('elapsed').textContent = '0:00'
  $('play').disabled = true
  $('play').innerHTML = icon('play')
  $('voiceRow').hidden = $('findBase').hidden = true
  $('record').classList.remove('playing')
}
async function select(song) {
  resetTrack()
  track = song
  session = new AbortController()
  const { signal } = session
  page('player')
  $('track').textContent = song.title
  $('like').hidden = !song.id
  $('like').classList.toggle('liked', isFavorite(song))
  $('video').hidden = !song.id
  $('record').hidden = !!song.id
  $('status').textContent = 'Caricamento…'
  sendState()
  try {
    const current = song.id
      ? await embed(song, $('video'), signal, finish, notice)
      : await localPlayer(song.file, song.guide, finish)
    if (signal.aborted) {
      current.destroy()
      return
    }
    player = current
  } catch (e) {
    if (signal.aborted) return
    $('status').textContent = song.id
      ? e.message
      : 'Impossibile leggere l’audio. Prova con un MP3 o WAV valido.'
    return
  }
  $('play').disabled = false
  $('track').textContent = song.title
  song.meta = metadata(song.title, song.artist)
  $('findBase').hidden = !song.id
  const guided = player.mode === 'guide'
  $('voiceRow').hidden = !!song.id
  $('voice').disabled = player.mode === 'mono'
  $('voice').value = 100
  $('vLabel').innerHTML = icon('mic') + (guided ? 'Voce' : 'Centro')
  $('voiceNote').textContent = guided
    ? 'Voce separata · Punteggio per intonazione'
    : player.mode === 'mono'
      ? 'Il file mono non ha un centro stereo da attenuare.'
      : 'Riduce anche gli strumenti al centro. Risultato variabile.'
  player.volume($('volume').value / 100)
  player.voice?.(1)
  if (song.lrc) await readText(song.lrc)
  else if (song.id && song.title !== 'Video YouTube') loadText()
  else if (song.id) $('status').textContent = 'Avvia il video per riconoscere il brano.'
  else $('status').textContent = 'Importa un LRC o cerca il testo da Sincronizza.'
  tick()
}
$('volume').oninput = (e) => player?.volume(e.target.value / 100)
$('voice').oninput = (e) => player?.voice?.(e.target.value / 100)
$('seek').oninput = (e) => {
  player?.seek(+e.target.value)
  tick()
}
$('play').onclick = () => {
  if (finished) replay()
  else if (player.playing()) player.pause()
  else player.play()
}
$('restart').onclick = () => {
  if (player) replay()
}
$('finish').onclick = finish
function replay() {
  finished = false
  for (const s of singers.values()) s.score = new Score()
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
    if (!signal.aborted) updateText({ lines: parseLRC(raw), plain: raw })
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
    if (!signal.aborted) updateText(data)
  } catch {
    if (!signal.aborted) updateText(null, 'LRCLIB non disponibile. Puoi importare il tuo LRC.')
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

function displayLines(container, rows, text = '') {
  container.classList.toggle('plain', !!text)
  if (text) {
    container.textContent = text
    return
  }
  container.replaceChildren()
  rows.forEach((value, i) => {
    const row = document.createElement(i === 1 ? 'strong' : 'div')
    row.textContent = value || '\u00a0'
    container.append(row)
  })
}
function lyricWindow() {
  const idx = lineAt(lines, (player?.time() || 0) + shift)
  return [lines[idx - 1]?.text, lines[idx]?.text || (lines.length ? '♪' : ''), lines[idx + 1]?.text]
}
function ranking() {
  return [...singers.values()]
    .map((s) => ({ name: s.name, result: s.score.result() }))
    .sort((a, b) => (b.result?.points ?? -1) - (a.result?.points ?? -1))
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
  stopMic()
  const html = summary(ranking(), player.mode === 'guide')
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
  if (playing && track.id && !track.checked) {
    const data = player.info()
    if (data.title && player.duration()) {
      track.checked = true
      if (track.title !== data.title || !track.artist || !track.durationKnown) {
        track.title = data.title
        track.artist = data.author || track.artist || ''
        $('track').textContent = track.title
        if (!track.manual) {
          track.meta = metadata(track.title, track.artist)
          loadText()
        }
      }
    }
  }
  if (finished && playing) {
    finished = false
    for (const singer of singers.values()) singer.score = new Score()
  }
  if (playing !== previousPlaying) {
    $('play').innerHTML = icon(playing ? 'pause' : 'play')
    $('play').ariaLabel = playing ? 'Pausa' : 'Riproduci'
    $('record').classList.toggle('playing', playing)
    previousPlaying = playing
  }
  const time = player.time(),
    duration = player.duration()
  $('elapsed').textContent = clock(time)
  $('duration').textContent = clock(duration)
  $('seek').max = duration || 1
  $('seek').value = time
  const idx = lineAt(lines, time + shift)
  if (idx !== lyricKey) {
    lyricKey = idx
    displayLines($('lines'), lyricWindow(), plain)
  }
}
function stopMic() {
  mic?.close()
  mic = null
  micPending = false
  if (singers.has('host')) singers.get('host').hz = 0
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
  micPending = true
  updateMicButtons()
  try {
    const input = await microphone()
    if (!micPending) {
      input.close()
      return
    }
    mic = input
    if (!guestName && !$('player').hidden && !singers.has('host'))
      singers.set('host', { name: 'Host', score: new Score() })
  } catch (e) {
    notice(
      e.name === 'NotAllowedError'
        ? 'Accesso negato. Consenti il microfono nelle impostazioni del browser.'
        : e.message,
    )
  } finally {
    micPending = false
    updateMicButtons()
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
  room.send({
    type: 'state',
    title: track?.title.slice(0, 180) || '',
    playing: !!player?.playing(),
    lines: lyricWindow().map((t) => t?.slice(0, 320)),
    finished,
    guided: player?.mode === 'guide',
    rows: ranking(),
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
    const key = JSON.stringify([msg.title, msg.lines, msg.playing, msg.finished])
    if (key !== lyricKey) {
      lyricKey = key
      displayLines($('phoneLines'), msg.lines)
      $('phoneLines').hidden = msg.finished || !msg.title
    }
    if ((msg.finished && !finished) || (!msg.title && guestPlayingBefore)) stopMic()
    finished = !!msg.finished
    $('phoneScores').innerHTML = msg.finished
      ? summary(msg.rows.filter((s) => s && typeof s.name === 'string').slice(0, 13), msg.guided)
      : '<small>' + (msg.playing ? 'In riproduzione' : msg.title ? 'In pausa' : '') + '</small>'
    return
  }
  if (msg.type === 'hello' && !singers.has(msg.id)) {
    singers.set(msg.id, { name: String(msg.name || 'Ospite').slice(0, 20), score: new Score() })
    roomLabels()
    sendState()
  }
  if (msg.type === 'left') {
    singers.delete(msg.id)
    roomLabels()
  }
  if (msg.type === 'pitch') {
    const singer = singers.get(msg.id)
    if (!singer) return
    singer.hz = Number.isFinite(msg.hz) && msg.hz >= 65 && msg.hz <= 1100 ? msg.hz : 0
    singer.last = performance.now()
  }
}
function roomLabels() {
  const names = [...singers].filter(([id]) => id !== 'host').map(([, s]) => s.name)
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
    stopMic()
    guestName = undefined
    history.replaceState(null, '', location.pathname)
    page('home')
  }
  for (const id of singers.keys()) if (id !== 'host') singers.delete(id)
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
        room.send({ type: 'hello', name })
      } else if (dialog.open) invite()
      roomLabels()
    },
    receive,
    (message) => {
      leave()
      notice(message)
    },
  )
}
async function invite() {
  if (!roomCode) return openRoom()
  const { publicUrl } = await config
  const link = new URL(location.href)
  if (publicUrl) {
    try {
      link.href = new URL(publicUrl).href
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
    if (name) openRoom($('code').value, name)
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
    select(queue.shift())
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
  if (singers.has('host')) singers.get('host').hz = hz
  if (player) {
    tick()
    if (!finished && player.playing() && singers.size) {
      const time = player.time()
      const currentLine = lines[lineAt(lines, time + shift)]
      const rest = lines.length && (!currentLine?.text || time + shift - currentLine.time > 12)
      const expected = player.mode === 'guide' ? player.reference(time) : rest ? 0 : undefined
      for (const [id, s] of singers) {
        const fresh = id === 'host' || performance.now() - s.last < 260
        s.score.sample(fresh ? s.hz : 0, expected)
      }
    }
    if (++elapsedTicks % 2 === 0) {
      $('scores').textContent = [...singers.values()]
        .map((s) => s.name + ' · ' + (s.score.result()?.points ?? '—') + '/100')
        .join('   •   ')
      sendState()
    }
  }
}, 100)
window.addEventListener('pagehide', () => {
  stopMic()
  room?.close()
  player?.pause()
})
window.addEventListener('pageshow', (event) => {
  if (event.persisted && room) leave()
})
const code = new URLSearchParams(location.search).get('room')
if (code) {
  history.replaceState(null, '', location.pathname)
  join(code)
}
