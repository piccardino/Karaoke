const paths = {
  expand: 'M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5',
  shrink: 'M3 8h5V3m8 0v5h5M3 16h5v5m8 0v-5h5',
  external: 'M14 4h6v6M20 4 10 14M10 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5',
  home: 'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  list: 'M3 5h14M3 11h10M3 17h6m9 0V9l4 1m-4 7a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0',
  heart: 'M20 5c-2-2-6-2-8 1C10 3 6 3 4 5c-3 3-2 7 0 9l8 7 8-7c2-2 3-6 0-9Z',
  enter: 'M14 3h5q2 0 2 2v14q0 2-2 2h-5M3 12h12m-5-5 5 5-5 5',
  exit: 'M10 3H5Q3 3 3 5v14q0 2 2 2h5m0-9h11m-5-5 5 5-5 5',
  settings:
    'M9.6 3 10 2h4l.8 2.5 2 .9 2.4-1.1 2.2 3.8-1.9 1.8v4.2l1.9 1.8-2.2 3.8-2.4-1.1-2 .9L14 22h-4l-.8-2.5-2-.9-2.4 1.1-2.2-3.8 1.9-1.8V9.9L2.6 8.1l2.2-3.8 2.4 1.1 2-.9Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h2v3h-2v4m7-7v2m-3 5v-2h3v2M6.5 6.5h.01m11 0h.01m-11 11h.01',
  folder:
    'M2 17V6q0-2 2-2h5l2 3h9q2 0 2 2v9q0 2-2 2H4q-2 0-2-3ZM14 15v-5l3 1M14 15a2 1.5 0 1 1-4 0 2 1.5 0 1 1 4 0',
  mic: 'M9 5a3 3 0 1 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 1 0 14 0v-1m-7 8v4m-3 0h6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  back: 'M20 12H4m6-6-6 6 6 6',
  close: 'M6 6l12 12M6 18 18 6',
  lyrics: 'M4 5h16M4 10h10M4 15h16M4 20h8',
  sliders: 'M3 7h3m4 0h11M3 17h11m4 0h3M6 5h4v4H6zm8 10h4v4h-4z',
  play: 'M6 3v18l15-9Z',
  pause: 'M8 5v14M16 5v14',
  stop: 'M5 5h14v14H5Z',
  restart: 'M4 10a8.5 8.5 0 1 1 0 5M4 4v6h6',
  volume: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
  flag: 'M5 22V3q4-2 8 0t8 0v11q-4 2-8 0t-8 0',
  plus: 'M4 12h16M12 4v16',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  check: 'M4 12l5 5L20 6',
}
export function icon(name) {
  if (name === 'youtube')
    return '<svg viewBox="0 0 28 20"><rect width="28" height="20" rx="6" fill="#ff374d" stroke="none"/><path d="M11 5.5v9l8-4.5Z" fill="white" stroke="none"/></svg>'
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[name] + '"/></svg>'
}
export function icons(element = document) {
  for (const node of element.querySelectorAll('[data-icon]')) {
    node.insertAdjacentHTML('afterbegin', icon(node.dataset.icon))
    node.removeAttribute('data-icon')
  }
}
