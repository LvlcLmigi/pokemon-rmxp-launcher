'use strict'
// The pages where the room is made to order.

const chips = (act, all, cur) => `<div class="chips">${Object.entries(all).map(([k, v]) => `<button data-act="${act}" data-v="${k}" data-key="${act}${k}" aria-pressed="${k === cur}">${esc(v.name || v)}</button>`).join('')}</div>`
const paint = (set, key, name, value) => `<label>${name}<input type="color" data-${set}="${key}" data-key="${set}${key}" value="${value}"></label>`
const roomNow = () => ({ paper: '', lights: 'none', fill: 'mixed', view: 'hills', rug: 'diamond', ...S.settings.room })
const decorate = patch => { S.settings.room = { ...S.settings.room, ...patch }; return call('settings', { room: S.settings.room }) }

function roomPage() {
  if (!threeD) return `<main class="paper"><div class="crumb"><button data-act="back" data-key="back">Done</button></div><h1>Your room</h1><p class="sub">The room is only shown when 3D graphics are available.</p>${solLink()}</main>`
  const s = S.settings, r = roomNow(), T = Room.themeOf(s.wall, s.room)
  return `<main class="paper" data-scroll="room"><div class="crumb"><button data-act="back" data-key="back">Done</button><button data-act="roomReset" data-key="rr">Start over</button></div><h1>Your room</h1><p class="sub">Changes are kept as you make them.</p>${solLink()}
  <h2>Time of day</h2>${chips('roomClock', Room.CLOCKS, s.clock)}
  ${s.clock === 'fast' ? `<label style="margin-top:.9rem">A whole day takes<select data-set="dayMinutes" id="set-dayMinutes" data-key="dayMinutes">${[2, 5, 12, 24, 60].map(n => `<option value="${n}" ${n === s.dayMinutes ? 'selected' : ''}>${n} minutes</option>`).join('')}</select></label>` : ''}
  <h2>Outside the window</h2>${chips('roomView', Room.VIEWS, r.view)}
  <h2>Ready-made rooms</h2><div class="walls">${Object.entries(WALLS).map(([k, v]) => `<button data-wall="${k}" data-act="wall" data-key="w${k}" aria-pressed="${s.wall === k}" aria-label="${v}"><span>${v}</span></button>`).join('')}</div>
  <h2>Colors</h2><div class="colors">${paint('room', 'wall', 'Walls', T.wall)}${paint('room', 'line', 'Wallpaper pattern', T.line)}${paint('room', 'trim', 'Panels and frames', T.trim)}${paint('room', 'curtain', 'Curtains', T.curtain)}${paint('room', 'wood', 'Bookcase', T.wood)}${paint('room', 'floor', 'Floor', T.floor[0])}</div>
  <h2>Wallpaper</h2>${chips('roomPaper', Room.PAPERS, T.kind)}
  <h2>Rug</h2>${chips('roomRug', Room.RUGS, r.rug)}<div class="colors" style="margin-top:.9rem">${T.rug.map((c, i) => paint('room', `rug${i}`, ['Rug', 'Border', 'Pattern'][i], c)).join('')}</div>
  <h2>String lights</h2>${chips('roomLights', Room.LIGHTS, r.lights)}
  <h2>In the empty places on the shelf</h2>${chips('roomFill', Room.FILLS, r.fill)}</main>`
}

let roomTimer
addEventListener('input', e => {
  const d = e.target.dataset
  if (d.room) { clearTimeout(roomTimer); roomTimer = setTimeout(() => { S.settings.room = { ...S.settings.room, [d.room]: e.target.value }; furnish() }, 160) }
})
addEventListener('change', e => {
  const d = e.target.dataset
  if (d.room) { clearTimeout(roomTimer); decorate({ [d.room]: e.target.value }).catch(() => {}) }
})

const roomActs = {
  room() { scrolls.room = 0; go('room'); Room.haze(0); Room.aside(1); $('[data-key=back]')?.focus({ preventScroll: true }) },
  roomClock: d => call('settings', { clock: d.v }), roomView: d => decorate({ view: d.v }), roomPaper: d => decorate({ paper: d.v }), roomRug: d => decorate({ rug: d.v }), roomLights: d => decorate({ lights: d.v }), roomFill: d => decorate({ fill: d.v }),
  async roomReset() { if (await ask('Start over?', 'The room goes back to how it came.', 'Start over')) await call('settings', { room: {}, wall: 'lagoon', clock: 'auto' }) }
}
