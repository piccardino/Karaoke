import { LiveLink, reasons } from './live-link.js'
import { LIMIT_MS } from './live-dsp.js'

const $ = (id) => document.getElementById(id)
const text = (tag, value) => {
  const item = document.createElement(tag)
  item.textContent = value
  return item
}
function button(label, click, style = 'outline') {
  const item = text('button', label)
  item.className = style
  item.onclick = click
  return item
}
const labels = {
  invite: 'Attendo conferma sul telefono…',
  connecting: 'Connessione diretta…',
  testing: 'Tre segnali di prova. Fai silenzio…',
  active: 'Voce in diretta',
}
const latency = (ms) => (Number.isInteger(ms) && ms > 0 && ms < 1000 ? ' · ' + ms + ' ms' : '')

export function liveControls({ room, stream, guest, singers, ready, playing, notice }) {
  const sessions = new Map(),
    messages = new Map()
  const supported = () =>
    window.isSecureContext &&
    window.RTCPeerConnection &&
    window.AudioContext &&
    window.AudioWorkletNode &&
    room()?.live
  const testing = () => [...sessions.values()].some((s) => s.phase !== 'active')
  const valid = (s) => sessions.get(s.id) === s
  function send(s, payload) {
    try {
      room()?.send({ type: 'live', target: s.id, token: s.token, ...payload })
    } catch {
      if (valid(s)) stop(s, 'network', undefined, true)
    }
  }
  function stop(s, reason = 'stop', ms, remote = false) {
    if (!valid(s)) return
    sessions.delete(s.id)
    clearTimeout(s.timer)
    if (!remote) send(s, { action: 'stop', reason, ms })
    s.link?.close()
    const result =
      (typeof reason === 'string' && Object.prototype.hasOwnProperty.call(reasons, reason)
        ? reasons[reason]
        : reasons.stop) + latency(ms)
    messages.set(s.id, result)
    if (reason !== 'stop' && (guest() || !$('livePanel'))) notice(result)
    render()
  }
  function cancelTests() {
    for (const s of [...sessions.values()]) if (s.phase !== 'active') stop(s)
  }
  function clear(reason) {
    for (const s of [...sessions.values()]) stop(s, reason)
    messages.clear()
  }
  function remove(id) {
    if (sessions.has(id)) stop(sessions.get(id))
    messages.delete(id)
  }
  function create(id, token) {
    const s = { id, token, phase: 'invite', volume: 20 }
    sessions.set(id, s)
    s.timer = setTimeout(() => stop(s, 'timeout'), 30000)
    return s
  }
  function phase(s, name, ms) {
    if (!valid(s)) return
    s.phase = name
    s.ms = ms
    if (name === 'active') {
      clearTimeout(s.timer)
      if (!guest()) send(s, { action: 'pass', ms })
    }
    render()
  }
  async function begin(s, input) {
    if (!valid(s) || document.hidden) return stop(s, 'changed')
    const phone = !!guest()
    if (phone && !input?.active) return stop(s)
    clearTimeout(s.timer)
    s.timer = setTimeout(() => stop(s, 'timeout'), phone ? 15000 : 35000)
    s.link = new LiveLink({
      stream: input,
      signal: (payload) => {
        if (valid(s)) send(s, payload)
      },
      report: (name, ms) => phase(s, name, ms),
      stop: (reason, ms) => stop(s, reason, ms),
    })
    if (phone) phase(s, 'connecting')
    try {
      await s.link.prepare()
      if (!valid(s)) return
      if (phone) await s.link.negotiate()
      else send(s, { action: 'invite' })
    } catch {
      stop(s, 'unsupported')
    }
  }
  function request(id) {
    if (!supported() || !ready() || playing() || testing() || !singers.get(id)?.active || sessions.has(id))
      return
    const token = crypto.getRandomValues(new Uint32Array(4)).join('-')
    const s = create(id, token)
    render()
    begin(s)
  }
  function receive(msg) {
    if (guest() && msg.action === 'invite' && !supported()) {
      if (room()?.live) send({ id: 'host', token: msg.token }, { action: 'stop', reason: 'unsupported' })
      return
    }
    if (!supported() || typeof msg.token !== 'string' || !/^[0-9-]{7,48}$/.test(msg.token)) return
    const phone = !!guest()
    const id = phone ? 'host' : msg.id
    const s = sessions.get(id)
    if (phone && msg.action === 'invite' && !s && stream()?.active && !document.hidden) {
      create(id, msg.token)
      render()
      return
    }
    if (!s || s.token !== msg.token) return
    if (msg.action === 'stop') return stop(s, msg.reason, msg.ms, true)
    if (!s.link || (!msg.sdp && msg.action !== 'pass')) return
    if (!phone && msg.action === 'offer' && s.phase === 'invite') {
      clearTimeout(s.timer)
      s.timer = setTimeout(() => stop(s, 'timeout'), 15000)
      phase(s, 'connecting')
      s.link.negotiate(msg.sdp)
    } else if (phone && msg.action === 'answer' && s.phase === 'connecting') {
      s.link.negotiate(msg.sdp)
    } else if (phone && msg.action === 'pass' && s.phase === 'testing') phase(s, 'active', msg.ms)
  }

  function render() {
    const panel = $('livePanel'),
      prompt = $('phoneLive')
    const busy = testing()
    for (const s of sessions.values()) {
      if (s.phase === 'active' && !guest()) s.link.volume(busy ? 0 : s.volume / 100)
    }
    $('liveRoom').classList.toggle('onAir', !guest() && sessions.size > 0)
    const phone = guest() && sessions.get('host')
    prompt.hidden = !phone
    prompt.replaceChildren()
    if (phone) {
      const row = text('div', '')
      row.className = 'row'
      const invite = phone.phase === 'invite'
      prompt.append(
        text('strong', invite ? 'Microfono Live' : labels[phone.phase] + latency(phone.ms)),
        text(
          'small',
          invite
            ? 'Invii la voce all’host per la prova. Se passa, si sentirà dalle casse anche in pausa.'
            : 'Stai inviando audio all’host.',
        ),
      )
      if (invite) row.append(button('Accetta e prova', () => begin(phone, stream()), 'primary'))
      row.append(button(invite ? 'Rifiuta' : 'Ferma Live', () => stop(phone)))
      prompt.append(row)
    }
    if (!panel) return
    panel.replaceChildren(text('strong', 'Microfono Live · Beta'))
    if (!supported() || !ready()) {
      panel.append(
        text(
          'small',
          !supported()
            ? 'Live non disponibile su questo browser o tipo di stanza.'
            : 'Apri un brano, poi torna in Stanza prima di cantare.',
        ),
      )
      return
    }
    panel.append(
      text(
        'small',
        playing()
          ? 'Metti in pausa la base per provare un microfono.'
          : 'Volume TV basso. Tre brevi segnali misurano il ritorno. Live solo entro ' + LIMIT_MS + ' ms.',
      ),
    )
    let count = 0
    for (const [id, singer] of singers) {
      if (id === 'host' || !singer.active) continue
      count++
      const s = sessions.get(id)
      const row = text('div', '')
      row.className = 'row spread'
      const label = text('div', '')
      label.append(
        text('b', singer.name),
        text('small', s ? labels[s.phase] + latency(s.ms) : messages.get(id) || 'Solo punteggio'),
      )
      const action = s ? button('Ferma Live', () => stop(s)) : button('Prova', () => request(id))
      action.disabled = !s && (busy || playing())
      row.append(label, action)
      panel.append(row)
      if (s?.phase === 'active') {
        const input = document.createElement('input')
        input.type = 'range'
        input.value = s.volume
        const caption = text('span', 'Volume voce · ' + s.volume + '%')
        input.oninput = () => {
          s.volume = +input.value
          caption.textContent = 'Volume voce · ' + s.volume + '%'
          s.link.volume(testing() ? 0 : s.volume / 100)
        }
        const field = text('label', '')
        field.append(caption, input)
        panel.append(field)
      }
    }
    if (!count) panel.append(text('small', 'Accendi il microfono sul telefono per iniziare.'))
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clear('changed')
  })
  navigator.mediaDevices?.addEventListener?.('devicechange', () => clear('changed'))
  window.addEventListener('offline', () => clear('network'))
  return { receive, clear, remove, render, cancelTests }
}
