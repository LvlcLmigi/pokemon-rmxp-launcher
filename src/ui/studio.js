'use strict'
// The pages where the room and the avatar are made to order.

const chips = (act, all, cur) => `<div class="chips">${Object.entries(all).map(([k, v]) => `<button data-act="${act}" data-v="${k}" data-key="${act}${k}" aria-pressed="${k === cur}">${esc(v.name || v)}</button>`).join('')}</div>`
const paint = (set, key, name, value) => `<label>${name}<input type="color" data-${set}="${key}" data-key="${set}${key}" value="${value}"></label>`
const roomNow = () => ({ paper: '', lights: 'none', fill: 'mixed', view: 'hills', rug: 'diamond', ...S.settings.room })
const meNow = () => ({ ...Room.PERSON, ...S.settings.avatar })
const decorate = patch => { S.settings.room = { ...S.settings.room, ...patch }; return call('settings', { room: S.settings.room }) }
const wearing = patch => { S.settings.avatar = { ...S.settings.avatar, ...patch }; return call('settings', { avatar: S.settings.avatar }) }

function roomPage() {
  if (!threeD) return '<main class="paper"><div class="crumb"><button data-act="back" data-key="back">Done</button></div><h1>Your room</h1><p class="sub">The room is only shown when 3D graphics are available.</p></main>'
  const s = S.settings, r = roomNow(), T = Room.themeOf(s.wall, s.room)
  return `<main class="paper" data-scroll="room"><div class="crumb"><button data-act="back" data-key="back">Done</button><button data-act="roomReset" data-key="rr">Start over</button></div><h1>Your room</h1><p class="sub">Changes are kept as you make them.</p>
  <h2>Time of day</h2>${chips('roomClock', Room.CLOCKS, s.clock)}
  ${s.clock === 'fast' ? `<label style="margin-top:.9rem">A whole day takes<select data-set="dayMinutes" id="set-dayMinutes" data-key="dayMinutes">${[2, 5, 12, 24, 60].map(n => `<option value="${n}" ${n === s.dayMinutes ? 'selected' : ''}>${n} minutes</option>`).join('')}</select></label>` : ''}
  <h2>Outside the window</h2>${chips('roomView', Room.VIEWS, r.view)}
  <h2>Ready-made rooms</h2><div class="walls">${Object.entries(WALLS).map(([k, v]) => `<button data-wall="${k}" data-act="wall" data-key="w${k}" aria-pressed="${s.wall === k}" aria-label="${v}"><span>${v}</span></button>`).join('')}</div>
  <h2>Colors</h2><div class="colors">${paint('room', 'wall', 'Walls', T.wall)}${paint('room', 'line', 'Wallpaper pattern', T.line)}${paint('room', 'trim', 'Panels and frames', T.trim)}${paint('room', 'curtain', 'Curtains', T.curtain)}${paint('room', 'wood', 'Bookcase', T.wood)}${paint('room', 'floor', 'Floor', T.floor[0])}</div>
  <h2>Wallpaper</h2>${chips('roomPaper', Room.PAPERS, T.kind)}
  <h2>Rug</h2>${chips('roomRug', Room.RUGS, r.rug)}<div class="colors" style="margin-top:.9rem">${T.rug.map((c, i) => paint('room', `rug${i}`, ['Rug', 'Border', 'Pattern'][i], c)).join('')}</div>
  <h2>String lights</h2>${chips('roomLights', Room.LIGHTS, r.lights)}
  <h2>In the empty places on the shelf</h2>${chips('roomFill', Room.FILLS, r.fill)}
  <h2>Your avatar</h2><div class="bar"><button data-act="avatar" data-key="av">Change your avatar</button></div></main>`
}

function avatarPage() {
  const a = meNow(), L = Room.LOOKS, pick = k => chips('meSet' + k, L[k], a[k]), c = (k, n) => paint('me', k, n, a[k])
  return `<main class="paper" data-scroll="me"><div class="crumb"><button data-act="back" data-key="back">Done</button><button data-act="meRandom" data-key="mr">Surprise me</button><button data-act="meReset" data-key="mx">Start over</button></div><h1>Your avatar</h1>
  <label class="check" style="margin-top:.9rem"><input type="checkbox" data-mebox="on" data-key="meon" ${a.on ? 'checked' : ''}><span>Stand in the room, next to the bookcase</span></label>
  <h2>Skin and eyes</h2><div class="chips tones">${['#f6d3b3', '#eebd94', '#d99a6c', '#b97a4c', '#8f5a35', '#6f4329', '#4d2c1b'].map(t => `<button data-act="meSkin" data-v="${t}" data-key="t${t}" aria-label="Skin tone" aria-pressed="${t === a.skin}" style="background:${t}"></button>`).join('')}</div><div class="colors" style="margin-top:.9rem">${c('skin', 'Any skin color')}${c('eyes', 'Eyes')}</div>
  <h2>Face</h2>${pick('mood')}<h3>Glasses</h3>${pick('glasses')}<h3>Beard</h3>${pick('beard')}
  <h2>Hair</h2>${pick('hair')}<div class="colors" style="margin-top:.9rem">${c('hairColor', 'Hair color')}</div>
  <h2>On your head</h2>${pick('hat')}<div class="colors" style="margin-top:.9rem">${c('hatColor', 'Color')}</div>
  <h2>Clothes</h2>${pick('top')}<h3>Below</h3>${a.top === 'dress' ? '<p class="sub">A dress covers this.</p>' : pick('legs')}<div class="colors" style="margin-top:.9rem">${c('topColor', 'Top')}${c('underColor', 'Shirt and stripes')}${c('legColor', 'Below')}${c('shoeColor', 'Shoes')}</div>
  <h2>Bag</h2>${pick('bag')}<div class="colors" style="margin-top:.9rem">${c('bagColor', 'Color')}</div>
  <h2>In your hands</h2>${pick('hold')}
  <h2>Size</h2><div class="two"><label>Height<input type="range" min="82" max="112" data-me="tall" data-key="metall" value="${a.tall}"></label><label>Width<input type="range" min="82" max="130" data-me="broad" data-key="mebroad" value="${a.broad}"></label></div></main>`
}

let shownMe = '', meTimer
function showMe(cfg = S.settings.avatar) {
  if (!threeD) return
  const k = JSON.stringify(cfg)
  if (k !== shownMe) { shownMe = k; Room.mirror(cfg, panel.offsetWidth / innerWidth) }
}
const hideMe = () => { shownMe = ''; if (threeD) Room.mirror(null) }
const readMe = t => (t.type === 'range' ? Number(t.value) : t.value)
let roomTimer
addEventListener('input', e => {
  const d = e.target.dataset
  if (d.me) { clearTimeout(meTimer); meTimer = setTimeout(() => showMe({ ...S.settings.avatar, [d.me]: readMe(e.target) }), 80) }
  if (d.room) { clearTimeout(roomTimer); roomTimer = setTimeout(() => { S.settings.room = { ...S.settings.room, [d.room]: e.target.value }; furnish() }, 160) }
})
addEventListener('change', e => {
  const d = e.target.dataset
  if (d.me) { clearTimeout(meTimer); wearing({ [d.me]: readMe(e.target) }).catch(() => {}) }
  if (d.mebox) wearing({ [d.mebox]: e.target.checked }).catch(() => {})
  if (d.room) { clearTimeout(roomTimer); decorate({ [d.room]: e.target.value }).catch(() => {}) }
})

const roomActs = {
  room() { scrolls.room = 0; go('room'); Room.haze(0); Room.aside(1); $('[data-key=back]')?.focus({ preventScroll: true }) },
  avatar() { V.back = V.page === 'room' ? 'room' : ''; scrolls.me = 0; Room.aside(0); go('avatar'); Room.haze(1) },
  roomClock: d => call('settings', { clock: d.v }), roomView: d => decorate({ view: d.v }), roomPaper: d => decorate({ paper: d.v }), roomRug: d => decorate({ rug: d.v }), roomLights: d => decorate({ lights: d.v }), roomFill: d => decorate({ fill: d.v }),
  async roomReset() { if (await ask('Start over?', 'The room goes back to how it came. Your avatar stays as it is.', 'Start over')) await call('settings', { room: {}, wall: 'lagoon', clock: 'auto' }) },
  async meReset() { if (await ask('Start over?', 'Your avatar goes back to how it came.', 'Start over')) await call('settings', { avatar: {} }) },
  meSkin: d => wearing({ skin: d.v }),
  meRandom() {
    const L = Room.LOOKS, any = l => l[Math.floor(Math.random() * l.length)], o = {}, C = ['#d8402f', '#2f66b5', '#3f8a50', '#e8b92e', '#8a4ad0', '#c2396b', '#26272d', '#f3efe6', '#1fa6a8', '#e07a3a']
    for (const k in L) o[k] = any(Object.keys(L[k])); if (Math.random() < 0.6) o.beard = 'none'; if (Math.random() < 0.4) o.hat = 'none'
    for (const k of ['hatColor', 'topColor', 'underColor', 'legColor', 'shoeColor', 'bagColor']) o[k] = any(C)
    o.skin = any(['#f6d3b3', '#eebd94', '#d99a6c', '#b97a4c', '#8f5a35', '#6f4329', '#4d2c1b']); o.hairColor = any(['#1d1512', '#3a2418', '#7a4526', '#d9a441', '#a83a1c', '#8a8d96', '#e58fb0', '#4f86d9']); o.eyes = any(['#3b2a20', '#2f6b3a', '#2f5f9a', '#6b4a8a'])
    return wearing(o)
  }
}
for (const k of ['mood', 'glasses', 'beard', 'hair', 'hat', 'top', 'legs', 'bag', 'hold']) roomActs['meSet' + k] = d => wearing({ [k]: d.v })
