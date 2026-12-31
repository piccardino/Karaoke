import { icons, icon } from './icons.js'
import { motion, setMotion, react, guestVisual } from './visualizer.js'
import { config, connect, makeQR } from './room.js'
import { practiceView } from './practice.js'
import { parseChart } from './chart.js'
import { microphone, localPlayer, catalogPlayer, targetAt } from './audio.js'
import { isBacking, matchBacking } from './backing.js'
import { picks, ranges, filterPicks } from './catalog.js'
import { note, voiceGate } from './pitch.js'
import { liveControls } from './live.js'
import { Session } from './session.js'
import { resolveTiming, phrases, phraseAt } from './timing.js'
import { readGuide, saveGuide } from './video-guide.js'
import { metadata, parseLRC, lineAt, wordAt } from './lyrics.js'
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
let wide = false,
  nativeWide = false,
  liveKey = ''
function displayLive(rows) {
  const panel = $('liveScores')
  panel.hidden = !wide
  if (!wide) return
  rows ??= round.live(performance.now(), !finished && player?.playing())
  const key = modeLabel() + JSON.stringify(rows)
  if (key === liveKey) return
  liveKey = key
  panel.classList.toggle('many', rows.length > 3)
  panel.innerHTML = rows.length
    ? rows
        .map(
          (row) =>
            '<div class="liveSinger' +
            (row.singing ? ' singing' : '') +
            '" style="--singer:' +
            row.color +
            '"><span><small>' +
            (row.singing ? escape(row.feedback || 'In canto') : row.active ? 'Mic acceso' : 'Mic spento') +
            (row.combo >= 2 ? '<em>Combo ×' + row.combo + '</em>' : '') +
            '</small><strong>' +
            escape(row.name) +
            '</strong></span><b>' +
            (guidedMode() || windows.length ? (row.points ?? '—') + '<i>/100</i>' : '♪') +
            '</b></div>',
        )
        .join('')
    : externalOnly
      ? '<small>Tocca il microfono sul telefono collegato. Per invitare altri cantanti apri il QR.</small>'
      : '<small>Attiva un microfono o collega un telefono da Stanza.</small>'
}
function setWide(value) {
  wide = value
  document.body.classList.toggle('wide', wide)
  $('wide').ariaPressed = String(wide)
  $('wide').ariaLabel = $('wide').title = wide ? 'Esci da schermo intero' : 'Testo a schermo intero'
  $('wide').innerHTML = icon(wide ? 'shrink' : 'expand')
  liveKey = ''
  $('liveScores').scrollTop = 0
  displayLive()
  window.scrollTo(0, 0)
}
function closeWide() {
  if (!wide) return
  setWide(false)
  if (document.fullscreenElement === document.documentElement) document.exitFullscreen().catch(() => {})
}
$('wideSync').onclick = lyrics
$('wide').onclick = async () => {
  if (wide) return closeWide()
  setWide(true)
  try {
    if (document.fullscreenEnabled) {
      await document.documentElement.requestFullscreen()
      if (!wide && document.fullscreenElement === document.documentElement) await document.exitFullscreen()
    }
  } catch {
    /* The full viewport layout still works on browsers without native fullscreen. */
  }
}
document.addEventListener('fullscreenchange', () => {
  if (nativeWide && !document.fullscreenElement && wide) setWide(false)
  nativeWide = document.fullscreenElement === document.documentElement
})
document.addEventListener('keydown', (e) => {
  if (wide && !dialog.open && e.key === 'Escape') closeWide()
})

function page(id) {
  dialog.close()
  for (const name of ['home', 'player', 'phone']) $(name).hidden = name !== id
  if (id !== 'player') closeWide()
  document.body.classList.toggle('guest', id === 'phone')
  guestVisual(id === 'phone')
  document.querySelector('nav').hidden = id === 'phone'
  $('joinBtn').hidden = id === 'phone'
  document.querySelector('nav [data-action=home]').classList.toggle('active', id === 'home')
  window.scrollTo(0, 0)
}

let externalOnly = false,
  guestPlaying = false,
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
const live = liveControls({
  room: () => room,
  stream: () => mic?.stream,
  guest: () => !!guestName,
  singers,
  ready: () => !!player && !finished,
  playing: () => !!player?.playing(),
  notice,
})
let favorites = []
try {
  const saved = JSON.parse(localStorage.favorites || '[]')
  if (Array.isArray(saved))
    favorites = saved
      .map((item) =>
        item?.seed
          ? picks.find((s) => s.seed === item.seed)
          : /^[\w-]{11}$/.test(item?.id)
            ? { id: item.id, title: item.title, artist: item.artist }
            : null,
      )
      .filter(Boolean)
} catch {
  /* Private browsing can disable storage. */
}
const sameSong = (a, b) => (a.seed ? a.seed === b.seed : !!a.id && a.id === b.id)
const isFavorite = (song) => favorites.some((v) => sameSong(v, song))
function favorite(song) {
  favorites = isFavorite(song)
    ? favorites.filter((v) => !sameSong(v, song))
    : [
        ...favorites,
        song.seed
          ? { seed: song.seed, title: song.title, artist: song.artist }
          : { id: song.id, title: song.title, artist: song.artist },
      ]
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
            ? 'Premi il cuore su un brano per salvarlo qui.'
            : isQueue
              ? 'Usa il pulsante + nei risultati per aggiungere brani.'
              : 'Nessun video disponibile.') +
          '</p>',
  )
  for (const song of items) {
    const row = document.createElement('div')
    row.className = 'item'
    row.innerHTML =
      '<button>' +
      (song.seed
        ? icon('list')
        : '<img alt="" src="https://i.ytimg.com/vi/' + encodeURIComponent(song.id) + '/default.jpg">') +
      '<span>' +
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

function showCatalog(initial = '') {
  modal(
    'Basi libere',
    '<small>31 basi J-pop · Keynata Commons · CC0. Segui il piano o importa un testo. Dal player puoi scaricare la base in WAV.</small>' +
      '<input type="search" maxlength="160" id="catalogQuery" placeholder="Cerca per titolo o BPM" aria-label="Cerca nelle basi libere">' +
      '<div class="row shelves" id="shelves" aria-label="Velocità in BPM"></div>' +
      '<div id="catalogSongs"></div>' +
      '<button id="ytQuery" class="outline" data-icon="youtube" hidden>Cerca su YouTube</button>',
  )
  const field = $('catalogQuery')
  field.value = /^https?:/i.test(initial) ? '' : initial.slice(0, 160)
  let range = 0
  function render() {
    const q = field.value.trim()
    const songs = filterPicks(q, range)
    Array.from($('shelves').children).forEach((btn, i) =>
      btn.setAttribute('aria-pressed', String(i === range)),
    )
    $('ytQuery').hidden = !q
    const list = $('catalogSongs')
    list.replaceChildren()
    if (!songs.length) {
      list.innerHTML =
        '<small>Nessuna base corrisponde alla ricerca.</small><button class="outline">Mostra tutte</button>'
      list.querySelector('button').onclick = () => {
        range = 0
        field.value = ''
        render()
      }
    }
    for (const song of songs) {
      const row = document.createElement('div')
      row.className = 'item'
      row.innerHTML =
        '<button><span class="listen">' +
        icon('play') +
        '</span><span>' +
        escape(song.title) +
        '<small>' +
        song.bpm +
        ' BPM · ' +
        clock(song.duration) +
        '</small></span></button>' +
        '<button class="icon" aria-label="Aggiungi alla scaletta">' +
        icon('plus') +
        '</button>' +
        '<button class="icon" aria-label="Preferiti">' +
        icon('heart') +
        '</button>'
      const [play, add, like] = row.children
      play.onclick = () => select({ ...song })
      add.onclick = () => {
        queue.push({ ...song })
        updateCount()
        add.innerHTML = icon('check')
      }
      like.classList.toggle('liked', isFavorite(song))
      like.onclick = () => {
        favorite(song)
        like.classList.toggle('liked', isFavorite(song))
      }
      list.append(row)
    }
    list.scrollTop = 0
  }
  for (const [i, label] of ranges.entries()) {
    const btn = document.createElement('button')
    btn.textContent = label
    btn.onclick = () => {
      range = i
      render()
    }
    $('shelves').append(btn)
  }
  field.oninput = render
  $('ytQuery').onclick = () => find(field.value.trim())
  render()
}
$('catalog').onclick = () => showCatalog($('query').value.trim())
$('otherCatalog').onclick = () => showCatalog()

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

let hostName = ''
async function settings() {
  const available = await searchEndpoint()
  modal(
    'Impostazioni',
    '<label>Il tuo nome quando ospiti<input id="hostName" maxlength="20" placeholder="Host"></label>' +
      '<label class="toggle"><input id="animations" type="checkbox" ' +
      (motion() ? 'checked' : '') +
      '><span></span>Animazioni Three.js</label>' +
      '<small>La riduzione del movimento del dispositivo ha la precedenza.</small>' +
      (available
        ? '<p>La ricerca YouTube è configurata per tutti i dispositivi.</p>'
        : '<p>Puoi aprire un video incollando il link YouTube nella barra di ricerca.</p>'),
  )
  $('hostName').value = hostName
  $('hostName').oninput = (e) => {
    hostName = e.target.value.trim()
    const host = singers.get('host')
    if (host) host.name = hostName || 'Host'
  }
  $('animations').onchange = (e) => setMotion(e.target.checked)
}

function upload() {
  modal(
    'Carica brano',
    '<form id="files"><label>Audio o base strumentale<input type="file" id="mix" accept="audio/*" required></label>' +
      '<label class="toggle"><input id="reduce" type="checkbox" checked><span></span>Riduci la voce all’apertura</label>' +
      '<label>Voce isolata, facoltativa<input type="file" id="guide" accept="audio/*"></label>' +
      '<small>Per valutare le note e regolare solo la voce usa una base e la sua voce separata, allineate dall’inizio. Con un solo file stereo il filtro può attenuare anche gli strumenti centrali.</small>' +
      '<label>Testo o guida UltraStar, facoltativi<input type="file" id="lrc" accept=".lrc,.txt"></label>' +
      '<small>L’audio resta in memoria fino al cambio brano o all’uscita. Il testo appare sullo schermo dell’host.</small><button class="primary">Apri nel player</button></form>',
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
let drawPractice, idleSince, chart, guideText
let windows = []
function modeLabel() {
  return guidedMode() ? 'Intonazione' : windows.length ? 'Ritmo' : 'Senza voto'
}
function showMode() {
  $('track').dataset.mode = modeLabel()
}
let freeGraph = false
function guidedMode() {
  return !!chart || player?.mode === 'guide'
}
function configureLane() {
  drawPractice = practiceView(chart || player.melody, player.mode === 'guide' ? player.reference : null)
  $('laneMode').textContent = guidedMode() ? 'Melodia guida' : 'Canto libero · La tua voce'
  $('pianoRoll').ariaLabel = guidedMode()
    ? 'Note della guida e voci dei cantanti'
    : 'Altezza delle voci rilevate'
}

function resetTrack() {
  live.clear()
  chart = drawPractice = idleSince = guideText = undefined
  windows = []
  delete $('track').dataset.mode
  $('lane').hidden = true
  $('practice').hidden = $('saveBase').hidden = true
  $('textLabel').textContent = 'Testo'
  $('lines').hidden = false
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
  $('player').classList.remove('withText', 'practicing')
  $('scores').replaceChildren()
  displayLive()
  $('lines').replaceChildren()
  $('lines').scrollTop = 0
  $('status').textContent = ''
  $('seek').value = 0
  $('duration').textContent = $('elapsed').textContent = '0:00'
  $('play').disabled = $('wideSync').disabled = true
  $('seek').disabled = true
  $('play').innerHTML = icon('play')
  $('voiceRow').hidden = $('findBase').hidden = $('otherCatalog').hidden = true
  $('record').classList.remove('playing')
}
async function select(song, { auto = false, other, original } = {}) {
  if (externalOnly && (mic || micPending)) stopMic()
  resetTrack()
  track = song
  song.auto = auto
  song.manual = song.checkSync = song.durationKnown = false
  song.started = false
  song.checked = false
  session = new AbortController()
  const { signal } = session
  page('player')
  $('track').textContent = song.title
  $('like').hidden = !song.id && !song.seed
  $('like').classList.toggle('liked', isFavorite(song))
  $('video').hidden = !song.id
  $('record').hidden = !!song.id
  $('otherCatalog').hidden = !song.seed

  if (other) offerVersion(song, other, original)
  $('status').textContent = song.seed ? 'Preparo la base e la guida…' : 'Caricamento…'
  sendState()
  try {
    const current = song.seed
      ? await catalogPlayer(song.seed, finish, signal)
      : song.id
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
    $('status').textContent = song.seed
      ? 'Base non disponibile. Riapri le basi libere e riprova.'
      : song.id
        ? e.message
        : 'Impossibile leggere l’audio. Prova con un MP3 o WAV valido.'
    return
  }
  delete song.file
  delete song.guide
  $('play').disabled = $('wideSync').disabled = false
  displayLive()
  $('seek').disabled = false
  $('track').textContent = song.title
  song.meta = song.sourceMeta || metadata(song.title, song.artist)
  $('otherCatalog').hidden = !song.id && !song.seed
  $('findBase').hidden = !song.id
  const guided = player.mode === 'guide'
  $('voiceRow').hidden = !!song.id
  $('voice').disabled = player.mode === 'mono'
  $('voice').value = song.seed ? 55 : song.reduce && !$('voice').disabled ? 20 : 100
  $('voiceValue').textContent = $('voice').value + '%'
  $('vLabel').innerHTML = song.seed
    ? icon('list') + 'Guida'
    : icon('mic') + (guided ? 'Voce' : player.mode === 'adaptive' ? 'Voce stimata' : 'Centro')
  $('voiceNote').textContent = song.seed
    ? 'Regola il piano guida. Anche a zero il punteggio segue la melodia.'
    : guided
      ? 'Voce separata · Punteggio per intonazione'
      : player.mode === 'mono'
        ? 'Il file mono non ha un centro stereo da attenuare.'
        : player.mode === 'adaptive'
          ? 'Filtro stereo attivo. Anche gli strumenti centrali possono attenuarsi. Al 100% ascolti il mix originale.'
          : 'Filtro stereo di base. Riduce anche gli strumenti al centro.'
  player.volume?.($('volume').value / 100)
  player.voice?.($('voice').value / 100)
  configureLane()
  showMode()
  const saved = readGuide(song.id)
  if (saved) {
    song.manual = true
    song.auto = false
    shift = saved.shift
    updateText(saved, 'Guida salvata su questo dispositivo · Voto per nota')
    return
  }
  if (song.id) autoBacking(song, signal)
  if (song.lrc) {
    const file = song.lrc
    delete song.lrc
    await readText(file)
  } else if (song.seed) {
    $('saveBase').hidden = false
    $('status').textContent = 'Segui le note sulla linea bianca. Puoi importare il tuo testo da Sincronizza.'
  } else if (song.id && song.title !== 'Video YouTube' && player.duration()) loadText()
  else if (song.id) $('status').textContent = 'Avvia il video per riconoscere il brano.'
  else $('status').textContent = 'Importa un LRC o cerca il testo da Sincronizza.'
  tick()
}
$('saveBase').onclick = () => {
  if (!player?.exportBase) return
  const link = document.createElement('a')
  link.download = track.title + ' - Base.wav'
  link.href = URL.createObjectURL(player.exportBase())
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}
$('volume').oninput = (e) => player?.volume?.(e.target.value / 100)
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
  if (finished) return
  if (data?.removeGuide || data?.melody || (!guidedMode() && windows.length)) {
    chart = data?.melody
    guideText = data?.raw
    round.reset()
    configureLane()
    displayLive()
  }
  lines = data?.lines || []
  track.checkSync = !guidedMode() && (data?.delta > 2 || data?.uncertain) && !!lines.length
  windows = track.checkSync ? [] : phrases(lines)
  showMode()
  plain = lines.length ? '' : data?.plain || ''
  lyricKey = undefined
  $('status').textContent =
    (track.checkSync &&
      'Versione da verificare. Controlla le entrate in Sincronizza per attivare il voto.') ||
    message ||
    (lines.length
      ? (data?.source || 'Testo importato') +
        (guidedMode() ? ' · Voto per nota' : windows.length ? ' · Entrate e presenza' : ' · Senza voto')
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
      if (!raw.trim()) return notice('Il file di testo è vuoto.')
      let imported
      try {
        imported = parseChart(raw)
      } catch (error) {
        return notice(error.message)
      }
      if (imported) {
        updateText({ ...imported, raw }, 'Guida UltraStar · Punteggio per nota')
        if (track.id && !saveGuide(track.id, raw, shift))
          notice('Guida attiva solo per questo turno. Memoria locale non disponibile.')
        else notice('Guida UltraStar caricata. Verifica la sincronizzazione con il brano.')
      } else updateText({ lines: parseLRC(raw), plain: raw })
    }
  } catch {
    if (!signal.aborted) notice('Errore di lettura del testo.')
  }
}
async function loadText() {
  lyricsRequest?.abort()
  lyricsRequest = new AbortController()
  const { signal } = lyricsRequest
  $('status').textContent = 'Cerco il testo e i tempi di entrata…'
  try {
    track.durationKnown = !!player.duration()
    const data = await resolveTiming(track.meta.title, track.meta.artist, player.duration(), signal)
    if (data && (!track.meta.artist || !track.durationKnown)) data.uncertain = true
    if (signal.aborted) return
    if ((!data || (!data.lines?.length && lines.length)) && (lines.length || plain))
      $('status').textContent = 'Nessun risultato. Mantengo il testo attuale.'
    else updateText(data)
  } catch {
    if (!signal.aborted)
      $('status').textContent = 'Servizi non disponibili. Puoi importare un LRC o una guida.'
  }
}
function lyrics() {
  if (!player) return notice('Attendi il caricamento del brano.')
  modal(
    'Testo e microfono',
    '<div class="row spread"><button id="delay" class="outline">− 0,25 s</button><b id="offset"></b><button id="advance" class="outline">+ 0,25 s</button></div>' +
      '<small>Il segno + anticipa le righe. Il segno − le ritarda.</small>' +
      (track.checkSync
        ? '<button id="confirmSync" class="primary">Tempi verificati · Attiva ritmo</button>'
        : '') +
      (guidedMode()
        ? ''
        : '<label class="toggle"><input id="freeGraph" type="checkbox"><span></span>Grafico nel canto libero</label>') +
      (externalOnly
        ? '<small>Solo microfoni esterni. Per cambiare apri il QR della stanza.</small>'
        : '<details><summary>Microfono dell’host</summary><div class="stack">' +
          micControls +
          '</div></details>') +
      '<label>Importa LRC, TXT o guida UltraStar<input id="import" type="file" accept=".lrc,.txt"></label>' +
      '<small>Con un TXT UltraStar a voce singola puoi seguire le note anche su YouTube. Il ritardo sposta insieme testo e note. Cambiare guida azzera il punteggio.</small>' +
      (track.id
        ? '<small>La guida importata e la regolazione dei tempi vengono salvate in questo browser solo per questo video.</small>'
        : '') +
      (chart ? '<button id="removeGuide" class="outline">Disattiva e rimuovi guida</button>' : '') +
      '<form id="match"><label>Titolo<input id="titleField" required></label><label>Artista<input id="artistField"></label><button class="primary">Cerca testo sincronizzato</button></form>',
  )
  if (!externalOnly) bindMicControls()
  if ($('confirmSync'))
    $('confirmSync').onclick = () => {
      track.manual = true
      lyricsRequest?.abort()
      updateText({ lines }, 'Ritmo · Tempi confermati')
      dialog.close()
    }
  if ($('freeGraph')) {
    $('freeGraph').checked = freeGraph
    $('freeGraph').onchange = (e) => {
      freeGraph = e.target.checked
      tick()
    }
  }
  if (chart)
    $('removeGuide').onclick = () => {
      lyricsRequest?.abort()
      if (track.id && !saveGuide(track.id, null)) notice('Non riesco a cancellare la guida salvata.')
      updateText({ lines, removeGuide: true }, 'Guida disattivata · Restano i tempi del testo')
      dialog.close()
    }
  $('titleField').value = track.meta.title
  $('artistField').value = track.meta.artist
  const adjust = (amount) => {
    shift += amount
    if (amount && guideText && track.id && !saveGuide(track.id, guideText, shift))
      notice('Regolazione valida solo per questo turno.')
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
    container.scrollTop = 0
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
function metrics(result, guided) {
  if (!result) return 'Voce insufficiente per un voto'
  const labels = guided
    ? [
        ['Intonazione', result.accuracy],
        ['Attacchi', result.timing],
        ['Tenuta', result.hold],
      ]
    : [['Entrate', result.timing]]
  labels.push(['Presenza', result.presence])
  const cells = labels
    .filter(([, value]) => Number.isFinite(value))
    .map(([label, value]) => '<span>' + label + ' <b>' + value + '%</b></span>')
    .join('')
  return (
    '<span class="metrics">' +
    cells +
    '</span>' +
    (result.bestCombo >= 2
      ? '<span class="bestCombo">Combo migliore ×' + escape(result.bestCombo) + '</span>'
      : '')
  )
}
function summary(rows, guided, free = !guided && !windows.length) {
  if (free)
    return '<p>Canto libero · Senza voto</p><small>Per valutare il ritmo serve un testo sincronizzato. Per l’intonazione serve una guida melodica.</small>'
  return (
    '<small>' +
    (guided
      ? 'Canto guidato · Intonazione, attacchi e tenuta delle note. Puoi cantare anche in un’altra ottava.'
      : 'Ritmo · Entrate e presenza nelle frasi del testo. L’intonazione non viene valutata.') +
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
              metrics(s.result, guided) +
              '</small></div>',
          )
          .join('')
      : '<p>Nessun microfono attivo. Attivane uno prima di cantare.</p>')
  )
}
function finish() {
  if (!player || finished) return
  player.pause()
  live.clear()
  lyricsRequest?.abort()
  finished = true
  round.finish()
  stopMic()
  const html =
    summary(round.results(), guidedMode()) + '<small>Per un altro giro riattiva il microfono.</small>'
  modal(
    'Risultati',
    html +
      (queue.length ? button('next', 'Prossimo brano', 'arrow', 'primary') : '') +
      button('replay', 'Canta di nuovo', 'restart') +
      button('home', 'Torna alla home', 'home'),
  )
  sendState()
}
// Score and paint against one playback timestamp, including after a seek.
function grade(time) {
  const melody = chart || player.melody
  const now = performance.now()
  if (melody) {
    const offset = chart ? shift : 0
    const t = time + offset
    const current = melody[lineAt(melody, t)]
    round.sample(targetAt(melody, t), now, time, current ? current.time - offset : undefined)
  } else if (guidedMode()) {
    round.sample(player.reference(time), now, time)
  } else {
    const current = phraseAt(windows, time + shift)
    round.sample(current ? undefined : 0, now, time, current ? current.time - shift : undefined)
  }
}
function tick(sample = false) {
  if (!player) return
  const playing = player.playing()
  if (playing) track.started = true
  if (track.id && !track.checked && !finished && (playing || track.auto || player.duration())) {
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
    if (playing) live.cancelTests()
    if ($('livePanel')) live.render()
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
  if (sample && !finished && playing && (singers.size || round.disconnected.size)) grade(time)
  const practice = guidedMode() && !lines.length && !plain
  const lane = !!drawPractice && (guidedMode() || (freeGraph && [...singers.values()].some((s) => s.active)))
  $('lane').hidden = !lane
  if (lane) drawPractice(time, singers, chart ? shift : 0)
  const view = lyricWindow(time + shift)
  if (view.key !== lyricKey) {
    $('player').classList.toggle('practicing', practice)
    $('practice').hidden = !practice
    $('lines').hidden = practice
    $('textLabel').textContent = practice ? 'Melodia' : 'Testo'
    $('player').classList.toggle('withText', !!(practice || lines.length || plain))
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
  if (guestName) live.clear()
  micToken++
  const enabled = !!mic
  mic?.close()
  mic = null
  micPending = false
  if (enabled) announceMic(false)
  else keepScreen()
  react(0)
  $('phoneMic').classList.remove('voiced')
  $('wideMic').style.removeProperty('--level')
  updateMicButtons()
}
function updateMicButtons() {
  $('phoneMic').ariaPressed = String(!!mic)
  $('phoneMic').disabled = micPending
  $('micCaption').textContent = mic
    ? 'Microfono acceso'
    : micPending
      ? 'Consenti accesso…'
      : 'Tocca per attivare'
  $('phoneMic').ariaLabel = mic ? 'Spegni microfono' : 'Attiva microfono'
  $('wideMic').ariaPressed = String(!!mic)
  $('wideMic').ariaLabel = $('wideMic').title = $('phoneMic').ariaLabel
  $('wideMic').disabled = micPending
  document.querySelectorAll('[data-action=toggleMic]:not(#phoneMic, #wideMic)').forEach((node) => {
    node.innerHTML =
      icon('mic') + (mic ? 'Spegni microfono' : micPending ? 'Consenti accesso…' : 'Attiva microfono')
    node.disabled = micPending
  })
  if (dialog.open && $('micEcho')) {
    $('micEcho').disabled = $('micDevice').disabled = micPending
    $('micSource').textContent = mic ? mic.label || 'Microfono attivo' : 'Microfono spento'
    if (mic && typeof mic.echo === 'boolean' && mic.echo !== micOptions.echo)
      $('micSource').textContent += mic.echo
        ? ' · Eco sempre ridotta dal dispositivo'
        : ' · Riduzione eco non disponibile'
    $('micLevel').value = 0
    $('micReading').textContent = mic ? 'In ascolto…' : ''
    if (mic) listInputs()
  }
}
async function toggleMic() {
  if (mic) return stopMic()
  // The home microphone test is separate and ends when its dialog closes.
  if (externalOnly && !$('player').hidden) return
  if (micPending) return
  const token = ++micToken
  micPending = true
  updateMicButtons()
  try {
    const input = await microphone(
      () => {
        if (token === micToken) {
          stopMic()
          notice('Microfono scollegato. Riattivalo per continuare.')
        }
      },
      guestName ? { echo: false } : micOptions,
    )
    if (token !== micToken) {
      input.close()
      return
    }
    mic = input
    if (!guestName && !$('player').hidden && !singers.has('host')) round.join('host', hostName || 'Host')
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
// Android Chromium may switch to communication mode when input effects are enabled.
const android = navigator.userAgentData?.platform === 'Android' || /Android/i.test(navigator.userAgent)
const micOptions = { echo: !android, deviceId: '' }
const micControls = `
  <div class="signal">
    <small id="micSource"></small>
    <progress id="micLevel" value="0" max="1" aria-label="Livello del microfono"></progress>
    <div id="micReading" class="reading"></div>
  </div>
  ${button('toggleMic', 'Attiva microfono', 'mic', 'primary')}
  <label hidden>Ingresso audio<select id="micDevice"></select></label>
  <label class="toggle"><input id="micEcho" type="checkbox"><span></span>Riduci eco della base</label>
  <small>La riduzione eco limita il rientro della base ma su Android può attivare l’audio da chiamata. Se la disattivi tieni il volume moderato. Ogni modifica riavvia il microfono.</small>`

async function listInputs() {
  const select = $('micDevice')
  if (!navigator.mediaDevices?.enumerateDevices) return
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    if (select !== $('micDevice')) return
    const inputs = devices.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default')
    select.replaceChildren(new Option('Automatico', ''))
    inputs.forEach((d, i) => select.add(new Option(d.label || 'Microfono ' + (i + 1), d.deviceId)))
    select.value = micOptions.deviceId
    if (select.selectedIndex < 0) select.value = ''
    select.parentElement.hidden = inputs.length < 2 && !micOptions.deviceId
  } catch {
    // The browser may allow recording but hide the device list.
  }
}
function bindMicControls() {
  $('micEcho').checked = micOptions.echo
  function apply() {
    micOptions.echo = $('micEcho').checked
    micOptions.deviceId = $('micDevice').value || ''
    if (mic) {
      stopMic()
      toggleMic()
    }
  }
  $('micDevice').onchange = $('micEcho').onchange = apply
  updateMicButtons()
  if (!mic) listInputs()
}
function testMic() {
  modal(
    'Prova microfono',
    '<p>Canta una nota tenuta. La barra indica il livello del suono, anche se la nota è incerta.</p>' +
      micControls +
      '<small>Chiudendo la prova il microfono si spegne. Le scelte restano attive fino a quando ricarichi la pagina.</small>',
  )
  bindMicControls()
}
dialog.addEventListener('close', () => {
  if (dialog.open) return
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
    guided: guidedMode(),
    free: !guidedMode() && !windows.length,
    rows: finished ? round.results() : [],
  })
}
function receive(msg) {
  if (msg.type === 'live') return live.receive(msg)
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
    if ((msg.finished && !finished) || (!msg.title && guestTrack)) stopMic()
    if (guestPlayingBefore !== guestPlaying) keepScreen()
    guestTrack = msg.title
    finished = !!msg.finished
    $('phoneScores').hidden = !finished
    $('phoneMic').hidden = finished
    if (finished)
      $('phoneScores').innerHTML =
        '<h2>Risultati</h2>' +
        summary(
          msg.rows.filter((s) => s && typeof s.name === 'string').slice(0, 13),
          msg.guided,
          msg.free === true,
        )
    return
  }
  if (msg.type === 'hello' && !singers.has(msg.id)) {
    round.join(msg.id, msg.name, msg.token)
    roomLabels()
    sendState()
  }
  if (msg.type === 'left') {
    live.remove(msg.id)
    round.leave(msg.id)
    roomLabels()
  }
  if (msg.type === 'mic' && round.setMic(msg.id, msg.enabled === true)) {
    if (!msg.enabled) live.remove(msg.id)
    roomLabels()
  }
  if (msg.type === 'pitch') round.read(msg.id, msg.hz, performance.now())
}
function roomLabels() {
  live.render()
  const names = [...singers]
    .filter(([id]) => id !== 'host')
    .map(([, s]) => s.name + (s.active ? ' (microfono acceso)' : ' (microfono spento)'))
  $('roomTitle').textContent = roomCode ? 'Stanza ' + roomCode : 'Crea stanza'
  $('roomNote').textContent = roomCode
    ? names.length + ' collegati · Mostra QR'
    : 'Collega i telefoni con il QR'
  $('liveRoom').innerHTML = icon('qr') + (roomCode || 'Stanza')
  $('liveRoom').ariaLabel = $('liveRoom').title = roomCode ? 'Stanza ' + roomCode : 'Stanza'
  $('joinBtn').innerHTML = roomCode ? icon('qr') + 'Stanza' : icon('enter') + 'Unisciti'
  if ($('members')) $('members').textContent = names.join(' · ') || 'In attesa dei cantanti…'
}
// Only an explicit host action may interrupt an existing singer. Never open
// a local stream automatically when a phone disconnects or the room closes.
function setExternalOnly(enabled) {
  externalOnly = enabled
  if (enabled && (mic || micPending)) stopMic()
  $('wideMic').hidden = enabled
  document.querySelector('.players [data-action=toggleMic]').hidden = enabled
  if ($('roomAudio')) {
    $('roomAudio').textContent = enabled
      ? 'La base suona qui. Attiva il microfono sul telefono collegato.'
      : mic || micPending
        ? 'Il microfono dell’host è attivo. Attiva l’opzione per spegnerlo e lasciare la base su questo dispositivo.'
        : 'Puoi attivare anche il microfono dell’host dal player.'
  }
  liveKey = ''
  displayLive()
}
function leave() {
  live.clear()
  room?.close()
  room = roomCode = undefined
  setExternalOnly(false)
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
  live.clear()
  room?.close()
  modal(
    'Connessione',
    '<p id="connecting" role="status">' + (code ? 'Accesso alla stanza…' : 'Apertura della stanza…') + '</p>',
  )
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
        $('phoneMic').hidden = false
        $('phoneScores').hidden = true
        $('phoneScores').replaceChildren()
        room.send({ type: 'hello', name, token: guestToken })
      } else {
        setExternalOnly(!mic && !micPending)
        invite()
      }
      roomLabels()
    },
    receive,
    (message) => {
      leave()
      if (code && !message.startsWith('Stanza chiusa dall’host')) {
        join(code)
        $('name').value = name
        notice(message)
      } else if (!code && !message.startsWith('Stanza chiusa')) {
        modal(
          'Connessione interrotta',
          '<p>' + escape(message) + '</p>' + button('room', 'Riprova', 'restart', 'primary'),
        )
      } else notice(message)
    },
    (message) => {
      if (!roomCode && $('connecting')) $('connecting').textContent = message
      else notice(message)
    },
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
      '<div id="livePanel"></div>' +
      '<div><label class="toggle"><input id="externalOnly" type="checkbox"><span></span>Solo microfoni esterni</label>' +
      '<small id="roomAudio"></small></div>' +
      (local || link.protocol !== 'https:'
        ? '<small class="notice">Per altri dispositivi usa un indirizzo HTTPS raggiungibile. Configura PUBLIC_URL o apri l’app dal dominio pubblico.</small>'
        : '') +
      '<button class="primary" data-icon="copy" id="copy">Copia invito</button>' +
      button('leave', 'Chiudi stanza', 'exit'),
  )
  roomLabels()
  $('externalOnly').checked = externalOnly
  $('externalOnly').onchange = (e) => setExternalOnly(e.target.checked)
  setExternalOnly(externalOnly)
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
      '<small>Tocca il microfono per cantare. Il telefono invia le note. La voce si trasmette solo se accetti Microfono Live. Testo e punteggi live sono sullo schermo host.</small><button class="primary">Entra</button></form>',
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
    const level = Math.max(0, Math.min(1, 1 + Math.log10(mic.level) / 3.5))
    if (wide) $('wideMic').style.setProperty('--level', Math.round(level * 360) + 'deg')
    if (dialog.open && $('micLevel')) {
      $('micLevel').value = level
      $('micReading').textContent = hz
        ? note(hz) + ' · ' + Math.round(hz) + ' Hz'
        : mic.level < voiceGate
          ? 'Segnale debole'
          : 'Nota incerta'
    }
    react(hz ? 1 : 0)
    if (guestName) $('phoneMic').classList.toggle('voiced', !!hz)
  }
  if (guestName) {
    if (mic && guestPlaying) room.send({ type: 'pitch', hz })
    return
  }
  if (mic) round.read('host', hz, performance.now())
  if (player) {
    if (track.seed && !player.playing()) {
      idleSince ??= Date.now()
      if (Date.now() - idleSince >= 30 * 60 * 1000) {
        home()
        notice('Base liberata dopo 30 minuti di inattività.')
        return
      }
    } else idleSince = undefined
    tick(true)
    if (++elapsedTicks % 2 === 0) {
      const rows = round.live(performance.now(), !finished && player.playing())
      displayLive(rows)
      if (!wide)
        $('scores').innerHTML = rows
          .map(
            (s) =>
              '<span style="--singer:' +
              s.color +
              '">' +
              escape(s.name) +
              ' · ' +
              (guidedMode() || windows.length ? (s.points ?? '—') + '/100' : '♪') +
              (s.feedback ? ' · ' + escape(s.feedback) : '') +
              (s.combo >= 2 ? ' · Combo ×' + s.combo : '') +
              '</span>',
          )
          .join('')
      // Text and playback changes are sent immediately. Refresh idle screens once per second.
      if (elapsedTicks % 10 === 0 && !finished) sendState()
    }
  }
}, 100)
window.addEventListener('pagehide', () => {
  live.clear()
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
