'use strict'
// Playing on the handheld: seating a game's window or a ROM on its screen, the
// controls round it, full screen, and the page where the handheld gets its skin.

const system = g => (g?.system ? S.systems[g.system] : null)
const ASPECT = { gb: 10 / 9, gbc: 10 / 9, gba: 3 / 2 }
function lookFor(g) { // what the handheld is like for this game
  const p = S.settings.player, sys = system(g), both = !!g && ['nds', '3ds'].includes(g.system)
  return { skin: p, shape: (sys && S.settings.matchShape && sys.shape) || p.shape || 'classic', aspect: ASPECT[g?.system] || 4 / 3, both, cart: sys?.cart || 'rpg', art: p.art && media(p.art), logo: p.logo && media(p.logo) }
}

let seat = null
const isRom = g => !!g?.system && !system(g).app
async function playInside(capture) {
  const g = game(), id = V.id
  if (seat) return
  const look = lookFor(g), mine = seat = { id, look, state: 'opening', wide: await call('isFullscreen'), plain: !threeD || S.settings.playIn === 'window' }
  V.view = mine.plain && S.settings.view === 'far' ? 'close' : S.settings.view; go('playing')
  const hurry = () => Room.hurry()
  playEl.addEventListener('pointerdown', hurry)
  let started = false
  const start = async () => {
    if (isRom(g)) { await plugIn(mine, g, capture); started = true; return }
    const r = await call('launch', id, !!capture, true); started = true; mine.inside = r.inside
  }
  try {
    if (mine.plain) await start(); else await Room.play(start, look)
    if (seat !== mine) return
    mine.ready = true
    if (!isRom(g) && !mine.inside && !mine.gone) mine.found ||= { kind: 'none' }
    if (mine.gone) await cartOut(); else if (mine.found) await sit(); else drawSeat()
  } catch (e) { if (!started || mine.gone) await cartOut(); console.warn(e.message) } finally { playEl.removeEventListener('pointerdown', hurry) }
}

// Where the game goes when nothing of the handheld is shown. `room` is kept free at the right for buttons.
function openRect(room = 0) {
  const { fixed } = seat.found || {}, W = innerWidth, H = innerHeight
  if (fixed) return { x: Math.round((W - fixed.w) / 2), y: Math.round((H - fixed.h) / 2), w: fixed.w, h: fixed.h }
  const a = seat.look.both ? (seat.frame ? 512 / 192 : 2 / 3) : seat.look.aspect, w = Math.min(W - room, H * a), h = w / a
  return { x: Math.round(Math.min((W - w) / 2, W - room - w)), y: Math.round((H - h) / 2), w: Math.round(w), h: Math.round(h) }
}
const isFull = () => V.view === 'full'
async function settleScreen(slow) { // moves the handheld, if it shows, and says where the game goes
  if (isFull() || seat.plain) return openRect(seat.frame ? 0 : 104)
  return Room.setView(V.view, seat.found?.fixed, slow)
}
function put(r) {
  const f = seat.frame
  if (!f) return call('seatPlace', seat.id, r)
  const cut = r.holes?.length === 2 ? `path("${r.holes.map(h => `M${h.x - r.x} ${h.y - r.y}h${h.w}v${h.h}h${-h.w}z`).join('')}")` : 'none'
  f.style.cssText = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;clip-path:${cut}`
  if (seat.look.both) { const two = r.holes?.length === 2; say({ t: 'options', options: two || r.holes ? { melonds_screen_layout: 'Top/Bottom', melonds_screen_gap: two ? Math.round((r.holes[1].y - r.holes[0].y - r.holes[0].h) / r.holes[0].h * 192) : 0 } : { melonds_screen_layout: 'Left/Right', melonds_screen_gap: 0 } }) }
}
async function sit() { // the game has a window, or its ROM is running, so put it on the screen
  const f = seat.found, turn = seat.turn = (seat.turn || 0) + 1 // a newer call takes over from an older one
  Room.pause(false)
  if (f.kind === 'window' || f.kind === 'rom') {
    if (!seat.plain) Room.screen('wait', '')
    if (isFull()) await call('fullscreen', true)
    theatre()
    const r = await settleScreen()
    if (seat?.turn !== turn || seat.leaving) return
    await put(r); seat.state = 'on'; Room.pause(true)
    if (seat.frame) { seat.frame.classList.add('on'); grabKeys() }
  } else {
    seat.state = 'own'; theatre()
    if (!seat.plain) Room.screen('wait', f.kind === 'full' ? 'Playing in full screen' : 'Playing in its own window')
    setTimeout(() => { if (seat?.state === 'own') Room.pause(true) }, 300)
  }
  drawSeat()
}
const theatre = () => app.classList.toggle('theatre', !!seat && !seat.leaving && seat.state !== 'own' && (isFull() || seat.plain))
async function seatAgain(slow = true) {
  if (!seat?.ready || (!seat.plain && !Room.device)) return
  const turn = seat.turn = (seat.turn || 0) + 1
  Room.pause(false); theatre(); drawSeat()
  const r = await settleScreen(slow)
  if (seat?.turn === turn && !seat.leaving && seat.state === 'on') { await put(r); Room.pause(true); drawSeat(); grabKeys() }
}
async function setPlayView(view) {
  if (!seat?.ready || view === V.view) return
  const was = V.view; V.view = view
  if (view !== 'full' || seat.found?.kind !== 'none') call('settings', { view }).catch(() => {})
  if (view === 'full') await call('fullscreen', true); else if (was === 'full' && !seat.wide) await call('fullscreen', false)
  await seatAgain()
}
const smaller = () => (seat.plain ? 'close' : 'far')

function drawSeat() {
  const on = seat?.state === 'on', own = seat?.state === 'own', rom = !!seat?.frame
  if (!seat?.ready || seat.leaving) return setHTML(playEl.firstElementChild, '')
  // A game's own window covers its screen completely, so its buttons stay in the space beside it.
  const r = on && !rom && (isFull() || seat.plain ? openRect(104) : Room.screenRect()), gap = r ? innerWidth - r.x - r.w : 999
  const tight = r && r.y < 90 && gap < 420
  const b = (act, label, more = '') => `<button data-act="${act}" data-key="${act}" ${more}>${label}</button>`
  setHTML(playEl.firstElementChild, `<div class="keys glass ${S.settings.fadeButtons && on ? 'fades' : ''} ${tight ? 'side' : ''}" ${tight ? `style="width:${Math.max(84, gap - 16)}px"` : ''}>${
    rom && on ? `${b('romKeep', 'Quick save')}${b('romBack', 'Quick load', seat.kept ? '' : 'disabled')}${b('romFast', 'Speed up', `aria-pressed="${!!seat.fast}"`)}${b('romKeys', 'Set buttons')}<label class="vol">Sound<input type="range" min="0" max="100" step="5" data-vol value="${S.settings.volume}"></label>` : ''}${
    on && !seat.found.fixed && !seat.plain && !isFull() ? b('viewClose', V.view === 'far' ? 'Bigger screen' : 'Whole handheld') : ''}${
    on ? b('viewFull', isFull() ? 'Leave full screen' : 'Full screen') : ''}${b('takeCart', own ? 'Back to the shelf' : 'Take the cartridge out')}</div>`)
}
// Hands the keyboard back to the game after a button was used, so the buttons can fade again.
function grabKeys() { if (dlg.open || !seat) return; if (playEl.contains(document.activeElement)) document.activeElement.blur(); if (seat.frame) { seat.frame.focus(); say({ t: 'focus' }) } else if (seat.state === 'on') call('seatFocus', seat.id).catch(() => {}) }

async function takeCart() {
  if (!seat?.ready) return
  const id = seat.id, rom = seat.frame
  if (!rom && (seat.state === 'own' || !game()?.running)) { await call('seatLeave', id); return cartOut() }
  if (rom) say({ t: 'pause', on: true }); else await call('seatFocus', id, true)
  if (await ask('Take the cartridge out?', rom ? 'Saves made in the game are kept. Anything after your last save is lost.' : 'This closes the game. Anything you have not saved in it is lost.', rom ? 'Take it out' : 'Close the game')) {
    if (rom) return cartOut()
    await call('seatClose', id)
    setTimeout(async () => { if (seat?.id !== id) return; seat.state = 'own'; await call('seatLeave', id); toast('The game is asking you something in its own window'); cartOut() }, 9000)
  } else if (seat) { if (rom) { say({ t: 'pause', on: false }); grabKeys() } else await call('seatFocus', id) }
}
async function cartOut() {
  if (!seat || seat.leaving) return
  const mine = seat
  mine.leaving = true; drawSeat()
  if (dlg.open) dlg.close('')
  if (mine.frame) await unplug(mine)
  if (isFull() && !mine.wide) await call('fullscreen', false).catch(() => {})
  theatre(); Room.pause(false)
  if (!mine.plain) await Room.eject()
  seat = null; go('game'); await share(); app.querySelector('.play')?.focus({ preventScroll: true })
}

// ---- ROMs: the emulator runs in a frame of its own, and only messages pass between ------

const FRAME = 'emu://play'
const say = (m, move) => seat?.frame?.contentWindow?.postMessage(m, FRAME, move || [])
async function plugIn(mine, g, capture) {
  const info = await call('romStart', g.id), f = document.createElement('iframe')
  mine.kept = info.state; mine.capture = !!capture; mine.stored = Promise.resolve()
  f.className = 'rom'; f.allow = 'gamepad; autoplay; screen-wake-lock'; f.title = g.title; f.style.cssText = 'left:0;top:0;width:640px;height:480px'; f.src = `${FRAME}/index.html`
  mine.info = { t: 'start', core: info.core, system: info.system, rom: info.rom, saves: info.saves, volume: S.settings.volume / 100, options: g.system === 'nds' ? { melonds_touch_mode: 'Touch', melonds_screen_gap: 0 } : {} }
  mine.frame = f; playEl.append(f)
  mine.late = setTimeout(() => { if (seat === mine && !mine.found) { toast('The game did not start. The ROM file may be damaged', true); if (mine.ready) cartOut(); else mine.gone = true } }, 60000)
}
async function unplug(mine) {
  clearTimeout(mine.late)
  await new Promise(done => { mine.stopped = done; say({ t: 'stop' }); setTimeout(done, 2500) })
  await mine.stored
  mine.frame.remove(); await call('romStop', mine.id).catch(() => {})
}
addEventListener('message', e => {
  const mine = seat, m = e.data
  if (!mine?.frame || e.source !== mine.frame.contentWindow || e.origin !== FRAME || !m) return
  if (m.t === 'ready' && mine.info) { say(mine.info); mine.info = null }
  if (m.t === 'started') {
    clearTimeout(mine.late); mine.found = { kind: 'rom' }; if (mine.ready && !mine.leaving) sit()
    const g = S.games.find(x => x.id === mine.id), first = !g.art && !g.cover
    if (mine.capture || first) for (const s of mine.capture ? [5, 10, 16, 24, 34] : [6, 14, 24]) setTimeout(() => { if (seat === mine && !mine.leaving) say({ t: 'shot', why: first ? 'first' : 'more' }) }, s * 1000)
  }
  if (m.t === 'failed') { toast(`The game could not be started${m.why ? ` (${String(m.why).slice(0, 80)})` : ''}`, true); if (mine.ready) cartOut(); else mine.gone = true }
  if (m.t === 'save') mine.stored = mine.stored.then(() => call('romSave', mine.id, m.files.map(f => ({ ext: String(f.ext), data: new Uint8Array(f.data) })))).catch(() => {})
  if (m.t === 'stopped') mine.stopped?.()
  if (m.t === 'shot') call('romShot', mine.id, new Uint8Array(m.data), m.why === 'first').catch(() => {})
  if (m.t === 'state') call('romKeep', mine.id, new Uint8Array(m.data)).then(() => { mine.kept = true; toast('Quick save made'); drawSeat() }, () => {})
  if (m.t === 'nostate') toast('This game can\'t be quick saved right now', true)
  if (m.t === 'press' && !mine.plain && !isFull()) Room.press(String(m.k), !!m.on)
  if (m.t === 'key') { if (m.key === 'F11') act.viewFull(); else if (isFull()) setPlayView(smaller()); else takeCart() }
})
let volTimer
addEventListener('input', e => { if (!('vol' in e.target.dataset)) return; const v = Number(e.target.value); say({ t: 'volume', v: v / 100 }); clearTimeout(volTimer); volTimer = setTimeout(() => call('settings', { volume: v }).then(grabKeys, () => {}), 500) })

const playActs = {
  async viewClose() { await setPlayView(V.view === 'far' ? 'close' : 'far') },
  viewFull: () => setPlayView(isFull() ? smaller() : 'full'), takeCart,
  romKeep() { say({ t: 'state' }); grabKeys() },
  async romBack() { const d = await call('romKept', seat.id); if (d) { say({ t: 'load', data: d }); toast('Quick save loaded') } grabKeys() },
  romFast() { seat.fast = !seat.fast; say({ t: 'fast', on: seat.fast }); drawSeat(); grabKeys() },
  romKeys() { say({ t: 'keys' }); grabKeys() }
}

// ---- the skin page -------------------------------------------------------------------

const PRESETS = {
  Grape: {}, Cherry: { shell: '#c4303a', second: '#e0555c', key: '#26272d', a: '#f3e9d8', b: '#f3e9d8', ink: '#ffd9d6' },
  Lagoon: { shell: '#12848c', second: '#1fa6a8', a: '#f2b134', b: '#f2b134', ink: '#c8f0ee' }, Sunshine: { shell: '#f2c230', second: '#d99a12', trim: '#26221a', a: '#c4303a', b: '#2f66b5', ink: '#fff1c2', pattern: 'bolts' },
  Cream: { shell: '#cfcabd', second: '#b9b3a2', trim: '#5d5f6e', key: '#26272d', a: '#9c2456', b: '#9c2456', ink: '#e4e4f0', finish: 'matte' }, Silver: { shell: '#c3c8d2', second: '#8e95a3', trim: '#1b1c20', key: '#e6e8ee', a: '#e6e8ee', b: '#e6e8ee', ink: '#d5d8e0', finish: 'metal' },
  Snow: { shell: '#f0f1f5', second: '#cdd2df', trim: '#202126', key: '#d5d8e0', a: '#d8402f', b: '#2f66b5', ink: '#c6cad6', pattern: 'balls' }, 'Clear violet': { shell: '#9b6bd8', second: '#7a49c0', finish: 'clear', a: '#5b2f9e', b: '#5b2f9e' },
  'Clear ice': { shell: '#8ed4ee', second: '#5fb4d6', finish: 'clear', key: '#e8f4fa', a: '#2d7fae', b: '#2d7fae', ink: '#dff4fc' }, Galaxy: { shell: '#141432', second: '#8a4ad0', pattern: 'galaxy', a: '#f06ac0', b: '#58c8f0', ink: '#d9c9ff' },
  Forest: { shell: '#3f6b3a', second: '#2b4a2a', pattern: 'camo', a: '#d9a13b', b: '#d9a13b', ink: '#dcebd0', finish: 'matte' }, Bubblegum: { shell: '#f49ac1', second: '#ffc9de', pattern: 'dots', trim: '#5a2440', key: '#fff3f8', a: '#e0447f', b: '#7b6fd6', ink: '#ffe3ee', button: 'heart' }
}
const PART = { shell: 'Shell', second: 'Pattern color', trim: 'Screen frame', key: 'D-pad and keys', a: 'A button', b: 'B button', ink: 'Name on it', led: 'Light' }
const PATTERN = { none: 'Plain', stripes: 'Stripes', dots: 'Dots', checks: 'Checks', waves: 'Waves', bolts: 'Bolts', balls: 'Poké Balls', camo: 'Camo', leaves: 'Leaves', galaxy: 'Galaxy', fade: 'Fade', split: 'Two-tone' }
const FINISHES = { gloss: 'Glossy', matte: 'Matte', metal: 'Metal', clear: 'See-through' }, KNOBS = { round: 'Round', square: 'Square', diamond: 'Diamond', star: 'Star', heart: 'Heart', hexagon: 'Hexagon' }
let shownSkin = '', skinTimer
const skin = () => ({ ...Room.PLAIN, ...S.settings.player })
function showSkin(p = S.settings.player) {
  if (!threeD) return
  const look = { ...lookFor(null), skin: p, shape: p.shape || 'classic', art: p.art && media(p.art), logo: p.logo && media(p.logo), on: true, text: 'Ready to play' }, k = JSON.stringify(look)
  if (k !== shownSkin) { shownSkin = k; Room.showcase(look, panel.offsetWidth / innerWidth) }
}
const hideSkin = () => { shownSkin = ''; if (threeD) Room.showcase(null) }
function skinPage() {
  const p = skin(), pick = (act, all, cur, cls = '') => `<div class="chips ${cls}">${Object.entries(all).map(([k, v]) => `<button data-act="${act}" data-v="${k}" data-key="${act}${k}" aria-pressed="${k === cur}">${esc(v.name || v)}</button>`).join('')}</div>`
  const dot = o => `<i style="background:${o.shell || Room.PLAIN.shell}"></i><i style="background:${o.second || Room.PLAIN.second}"></i><i style="background:${o.a || Room.PLAIN.a}"></i>`
  return `<main class="paper" data-scroll="skin"><div class="crumb"><button data-act="back" data-key="back">Done</button><button data-act="skinReset" data-key="skr">Start over</button></div><h1>Your handheld</h1>
  <p class="sub">${threeD ? 'Drag it to look around. Changes are kept as you make them.' : 'The handheld is only shown when 3D graphics are available.'}</p>
  <h2>Shape</h2>${pick('skinShape', Room.SHAPES, p.shape)}
  <label class="check" style="margin-top:.8rem"><input type="checkbox" data-set="matchShape" id="set-matchShape" data-key="matchShape" ${S.settings.matchShape ? 'checked' : ''}><span>For ROMs, use the shape that fits their system (your colors stay)</span></label>
  <h2>Ready-made skins</h2><div class="chips swatches">${Object.entries(PRESETS).map(([k, o]) => `<button data-act="skinPreset" data-v="${k}" data-key="pre${k}">${dot(o)}${k}</button>`).join('')}</div>
  <h2>Colors</h2><div class="colors">${Object.entries(PART).map(([k, v]) => `<label>${v}<input type="color" data-skin="${k}" data-key="c${k}" value="${p[k]}"></label>`).join('')}</div>
  <h2>Pattern</h2>${pick('skinPattern', PATTERN, p.pattern)}
  <h2>Finish</h2>${pick('skinFinish', FINISHES, p.finish)}
  <h2>Your own picture</h2><p class="sub">It covers the whole shell, over the pattern. Pictures with see-through parts let the shell show.</p><div class="bar"><button data-act="skinArt" data-key="ska">${p.art ? 'Change the picture' : 'Choose a picture'}</button>${p.art ? '<button data-act="skinNoArt" data-key="skn">Take it off</button>' : ''}</div>
  <h2>Name or logo</h2><label>Name on the handheld<input id="sk-name" data-skin="name" data-key="skname" maxlength="28" value="${esc(p.name)}" ${p.logo ? 'disabled' : ''}></label><div class="bar"><button data-act="skinLogo" data-key="skl">${p.logo ? 'Change the logo' : 'Use a logo picture'}</button>${p.logo ? '<button data-act="skinNoLogo" data-key="sknl">Go back to the name</button>' : ''}</div>
  <h2>Buttons</h2>${pick('skinButton', KNOBS, p.button)}<div class="two" style="margin-top:.9rem"><label>On the A button<input data-skin="la" id="sk-la" data-key="skla" maxlength="3" value="${esc(p.la)}"></label><label>On the B button<input data-skin="lb" id="sk-lb" data-key="sklb" maxlength="3" value="${esc(p.lb)}"></label></div>
  <h2>Your skins</h2>${S.settings.skins.length ? `<div class="chips swatches">${S.settings.skins.map((o, i) => `<span><button data-act="skinUse" data-i="${i}" data-key="su${i}">${dot(o)}${esc(o.label || `Skin ${i + 1}`)}</button><button data-act="skinDrop" data-i="${i}" data-key="sd${i}" aria-label="Delete this skin">×</button></span>`).join('')}</div>` : '<p class="sub">Keep the look you have now, and switch between skins later.</p>'}<div class="bar"><button data-act="skinKeep" data-key="skk">Save this skin</button></div></main>`
}
// Kept here at once too, so a second change right after builds on the first.
const wear = patch => { S.settings.player = { ...S.settings.player, ...patch }; return call('settings', { player: S.settings.player }) }
addEventListener('input', e => { const k = e.target.dataset.skin; if (!k) return; const v = e.target.value; clearTimeout(skinTimer); skinTimer = setTimeout(() => showSkin({ ...S.settings.player, [k]: v }), 90) })
addEventListener('change', e => { const k = e.target.dataset.skin; if (k) { clearTimeout(skinTimer); wear({ [k]: e.target.value }).catch(() => {}) } })
const skinActs = {
  skins() { scrolls.skin = 0; V.from = V.page; go('skin'); Room.haze(1) },
  skinShape: d => wear({ shape: d.v }), skinPattern: d => wear({ pattern: d.v }), skinFinish: d => wear({ finish: d.v }), skinButton: d => wear({ button: d.v }),
  skinPreset(d) { const { shape, name, logo, art, la, lb } = skin(); return call('settings', { player: { shape, name, logo, art, la, lb, ...PRESETS[d.v] } }) },
  async skinReset() { if (await ask('Start over?', 'Your handheld goes back to how it came. Skins you saved are kept.', 'Start over')) await call('settings', { player: {} }) },
  async skinArt() { const p = await call('pickSkinPicture', 'shell'); if (p) await wear({ art: p }) }, skinNoArt: () => wear({ art: '' }),
  async skinLogo() { const p = await call('pickSkinPicture', 'logo'); if (p) await wear({ logo: p }) }, skinNoLogo: () => wear({ logo: '' }),
  async skinKeep() {
    const r = await show(`<h2>Save this skin</h2><label>Name<input name="label" id="sk-label" maxlength="28" required autofocus value="${esc(`Skin ${S.settings.skins.length + 1}`)}"></label><div class="end"><button value="" formnovalidate>Cancel</button><button class="red" value="ok">Save</button></div>`)
    if (r) { await call('settings', { skins: [...S.settings.skins, { ...S.settings.player, label: r.form.get('label') }] }); toast('Skin saved') }
  },
  skinUse: d => { const { label, ...p } = S.settings.skins[d.i]; return call('settings', { player: p }) },
  skinDrop: d => call('settings', { skins: S.settings.skins.filter((_, i) => i !== Number(d.i)) })
}

// ---- finding a game's page --------------------------------------------------------------

const siteOf = u => new URL(u).hostname.replace(/^www\./, '')
// Settles every "Is this your game?". Returns how many were found, and which were not.
async function askWhich(unsure) {
  let found = 0; const missed = []
  for (const [n, q] of unsure.entries()) {
    const r = await show(`<h2>Is this your game?</h2><p>The closest matches for <b>${esc(q.title)}</b>${unsure.length > 1 ? ` (${n + 1} of ${unsure.length})` : ''}:</p><div class="which">${q.close.map((c, i) => `<button value="${i}">${esc(c.t)}<small>${esc(siteOf(c.u))}</small></button>`).join('')}</div><div class="end">${unsure.length - n > 1 ? '<button value="stop">Skip the rest</button>' : ''}<button value="none">None of these</button></div>`)
    if (r?.choice === 'stop') { missed.push(...unsure.slice(n).map(x => x.id)); break }
    const c = r && q.close[r.choice]
    if (c && await call('lookupPick', q.id, c.u).catch(() => false)) found++; else missed.push(q.id)
  }
  return { found, missed }
}
async function lookUp(ids) {
  const r = await call('lookup', ids), more = await askWhich(r.unsure)
  return { found: r.found + more.found, missed: [...r.missed, ...more.missed], failed: r.failed }
}
async function lookUpNew(before) { // straight after games were added
  if (!S.settings.onlineLookup) return
  const ids = S.games.filter(g => !before.has(g.id)).map(g => g.id)
  if (!ids.length) return
  const r = await lookUp(ids)
  if (r.found) toast(`Found the page${r.found > 1 ? 's' : ''} for ${r.found === 1 && ids.length === 1 ? 'your game' : `${r.found} of ${plural(ids.length, 'game')}`}`)
}
