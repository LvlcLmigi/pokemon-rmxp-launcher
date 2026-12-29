// The room, its camera, and everything that moves. The page around it only sees `Room`.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { THEMES, themeOf, LIGHTS, FILLS, BOX, CASE, shelfY, setRows, materials, bookcase, room, filler } from './furniture.js'
import { front, back, strip, plate, sticker, texture, PAPERS, RUGS } from './paint.js'
import { at as dayAt, hourOf, view as windowView, VIEWS, CLOCKS } from './light.js'
import { makeSol } from './sol.js'
import { handheld, cartridge, labelSize, opened, SHAPES, PATTERNS, PLAIN, PADS, STICKS, FACES } from './handheld.js'

const FOV = 32, TAN = Math.tan(FOV * Math.PI / 360), HOLD = 5.2
const ease = { out: t => 1 - (1 - t) ** 3, io: t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2), back: t => 1 + 2.1 * (t - 1) ** 3 + 1.1 * (t - 1) ** 2, line: t => t, in: t => t * t }
const shade = (t, l) => new THREE.Color().setHSL((t.h % 360) / 360, t.s / 100, l / 100, THREE.SRGBColorSpace)
const V = (x, y, z) => new THREE.Vector3(x, y, z)

let R, cam, scene, hands, rig, quad, target, M, sun, lamps = [], env, wrap, onMove
let calm = false, theme = '', dirty = 3, shadows = true, paused = false, quality = 'high'
let games = [], cases = 1, look = 0, want = 0, lean = { x: 0, y: 0, tx: 0, ty: 0 }, dolly = 0, blur = 0, dim = 0
let layout = null, fonts = { head: 'sans-serif', body: 'sans-serif' }
const boxes = new Map(), tweens = new Set(), pictures = new Map()
let held = null, focused = null, device = null, demo = null, view = { w: 1, h: 1 }, panel = 0.42, skip = false

// ---- moving things ----------------------------------------------------------

function tween(ms, fn, curve = 'io') {
  if (calm) { fn(1); poke(); return Promise.resolve() }
  return new Promise(done => { tweens.add({ ms, fn, curve: ease[curve], t: 0, done }); poke() })
}
let shifted = true // whether the boxes may have moved on the page
const poke = (n = 2) => { dirty = Math.max(dirty, n); shifted = true }
const move = (o, to, ms, curve) => { // position, quaternion and scale together
  const p = o.position.clone(), q = o.quaternion.clone(), s = o.scale.x, tq = to.q || (to.r ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...to.r)) : q.clone())
  return tween(ms, t => { if (to.p) o.position.lerpVectors(p, to.p, t); o.quaternion.slerpQuaternions(q, tq, t); if (to.s != null) o.scale.setScalar(s + (to.s - s) * t) }, curve)
}

// ---- pictures ---------------------------------------------------------------

function picture(url) {
  if (!url) return Promise.resolve(null)
  if (!pictures.has(url)) pictures.set(url, new Promise(done => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => done(i); i.onerror = () => done(null); i.src = url }))
  return pictures.get(url)
}
const paintKey = b => JSON.stringify([b.title, b.band, b.developer, b.art, b.cover, b.tone, b.synopsis?.slice(0, 600), b.shots?.slice(0, 3), fonts])

function dress(e) { // paints a box; pictures arrive a moment later
  const b = e.game, key = paintKey(b)
  if (e.key === key) return
  e.key = key
  const old = e.mats
  Promise.all([picture(b.art), picture(b.cover)]).then(([art, cover]) => {
    if (e.key !== key) return
    const coat = c => new THREE.MeshPhysicalMaterial({ map: texture(c), roughness: 0.36, clearcoat: 0.3, clearcoatRoughness: 0.35, envMapIntensity: 0.6 })
    const side = coat(strip(b, fonts.head, 128, 600, true)), long = coat(strip(b, fonts.head, 840, 128)), under = new THREE.MeshStandardMaterial({ color: shade(b.tone, 22), roughness: 0.6 })
    e.mats = [side, side, long, under, coat(front(b, art, cover, fonts.head)), under]
    e.mesh.material = e.mats
    e.plate.material.map?.dispose(); e.plate.material.map = texture(plate(b.title, fonts.head)); e.plate.material.needsUpdate = true
    e.back = null
    if (old) for (const m of new Set(old)) { m.map?.dispose(); m.dispose() }
    if (held?.entry === e) { refit(); finishBack(e) } // the box in your hands gets its back again as well
    shadows = true; poke()
  })
}
async function finishBack(e) { // the back is only printed once a box is picked up
  if (e.back || !e.mats) return
  const key = e.key, shots = (await Promise.all((e.game.shots || []).slice(0, 3).map(picture))).filter(Boolean)
  if (e.key !== key || e.back) return
  e.back = new THREE.MeshPhysicalMaterial({ map: texture(back(e.game, shots, fonts.head, fonts.body)), roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.5, envMapIntensity: 0.4 })
  e.mats[5] = e.back; if (held?.entry === e) refit(); poke()
}

// ---- building the room --------------------------------------------------------

const boxGeo = new RoundedBoxGeometry(BOX.w, BOX.h, BOX.d, 3, 0.022), plateGeo = new THREE.PlaneGeometry(1.02, 0.112)
let stage = null, builtFor = ''
function clear(o) { o.traverse(x => { if (x.geometry && x.geometry !== boxGeo && x.geometry !== plateGeo) x.geometry.dispose(); if (x.isInstancedMesh) x.dispose() }) }

function build(next, own) {
  const T = themeOf(next, own), look = JSON.stringify(T), key = `${look}|${cases}|${layout.key}`
  if (builtFor === key) return
  builtFor = key
  if (theme !== look) {
    if (M) for (const m of Object.values(M)) { m.map?.dispose(); m.dispose() }
    M = materials(T); theme = look; day.shown = ''; day.T = T
  }
  if (stage) { scene.remove(stage); clear(stage) }
  stage = new THREE.Group(); stage.add(room(T, M, cases))
  for (const l of lamps) scene.remove(l); lamps = []
  for (let c = 0; c < cases; c++) {
    const b = bookcase(M, c, T); b.position.x = c * CASE.gap; stage.add(b)
    for (const f of layout.fill.filter(f => f.case === c)) { const o = new THREE.Group(); o.add(filler(M, f.seed, T.fill)); o.scale.setScalar(f.s); o.position.set(c * CASE.gap + f.x, shelfY(f.row), -CASE.depth / 2 + 0.02); stage.add(o) }
  }
  for (let c = 0; c <= cases; c++) if (c % 2 || c === cases) { const l = new THREE.PointLight('#ffb765', 50, 17, 1.75); l.position.set((c - 0.5) * CASE.gap + (c % 2 ? 0.75 : -0.1), 5.2, 0.75); scene.add(l); lamps.push(l) }
  scene.add(stage); shadows = true; poke(); daylight(true)
}

// ---- the time of day ------------------------------------------------------------

const day = { clock: 'auto', minutes: 24, shown: '', seen: 0, high: 12, T: null, now: null }
function daylight(force) {
  if (!M || !day.T) return
  const D = day.now = dayAt(day.hour ?? hourOf(day.clock, day.minutes)), T = day.T, key = `${Math.round(D.hour * 30)}|${T.view}`
  if (!force && key === day.key) return
  day.key = key
  sun.color.copy(D.sun); sun.intensity = D.power * (T.night ? 0.62 : 0.94); day.high = D.high; sun.position.y = D.high
  scene.userData.hemi.intensity = D.hemi * (T.night ? 0.8 : 0.95); scene.environmentIntensity = D.fill * (T.night ? 0.85 : 0.95)
  scene.background = new THREE.Color(T.wall).multiplyScalar(0.12 + 0.2 * (1 - D.dark))
  for (const l of lamps) l.intensity = 14 + 62 * D.lamp
  solLight()
  M.shade.emissiveIntensity = 0.12 + 1.45 * D.lamp; M.bulb.color.setScalar(0.62 + 0.7 * D.lamp)
  const pic = `${Math.floor(D.hour * 5)}|${T.view}`
  if (day.shown !== pic) { day.shown = pic; M.sky.map?.dispose(); M.sky.map = texture(windowView(D, T.view)); M.sky.needsUpdate = true }
  shadows = true; dirty = Math.max(dirty, 2)
}

const place = p => V(p.case * CASE.gap + p.x, shelfY(p.row), 0)

// How many boxes a shelf holds. Boxes are as tall as their shelf allows; a shelf
// that has to take more than its share shrinks its own boxes, down to TIGHT.
const TIGHT = 0.72, AIR = 0.2, ROOM = CASE.width - 0.62
function shelves(rows) {
  const s = ((CASE.height - CASE.base - 0.3) / rows - 0.34) / BOX.h, w = BOX.w * s
  return { rows, s, easy: Math.floor(ROOM / (w + AIR)), most: Math.floor(ROOM / (w * TIGHT + AIR)) }
}
const PLANS = [3, 4, 5, 6].map(shelves), MOST = PLANS.at(-1).rows * PLANS.at(-1).most

function arrange(n) {
  cases = Math.max(1, Math.ceil(n / MOST))
  const per = Math.ceil(n / cases), P = PLANS.find(p => per <= p.rows * p.most)
  setRows(P.rows)
  const at = [], fill = []
  for (let c = 0; c < cases; c++) {
    const here = Math.max(0, Math.min(per, n - c * per)), spare = (row, k) => fill.push({ case: c, row, x: (k - (P.easy - 1) / 2) * ROOM / P.easy, s: Math.min(CASE.pitch / 1.92, ROOM / P.easy / 2.3), seed: c * 97 + row * P.easy + k + 1 })
    if (here <= 12 && P.rows === 3) { // few games are spread out, with books between them
      const rows = here <= 2 ? [1] : here <= 5 ? [0, 1] : [0, 1, 2], each = Math.ceil(here / rows.length), used = new Set()
      let left = here
      rows.forEach((r, j) => {
        const m = Math.min(4, each, left), spots = [[], [[1], [2], [1]][j], [[1, 2], [0, 2], [1, 3]][j], [[0, 1, 2], [1, 2, 3], [0, 2, 3]][j], [0, 1, 2, 3]][m]
        for (const k of spots) { at.push({ case: c, row: r, x: (k - 1.5) * ROOM / 4, s: P.s }); used.add(r * 4 + k) }
        left -= m
      })
      for (let i = 0; i < 12; i++) if (!used.has(i)) spare(Math.floor(i / 4), i % 4)
      continue
    }
    const counts = Array.from({ length: P.rows }, (_, r) => Math.max(0, Math.min(P.easy, here - r * P.easy)))
    let extra = here - P.rows * P.easy
    for (let r = P.rows - 1; r >= 0 && extra > 0; r--) { const more = Math.min(extra, P.most - P.easy); counts[r] += more; extra -= more }
    counts.forEach((m, row) => {
      const cells = Math.max(m, P.easy), step = ROOM / cells, s = Math.min(P.s, (step - AIR) / BOX.w)
      for (let k = 0; k < m; k++) at.push({ case: c, row, x: (k - (cells - 1) / 2) * step, s })
      for (let k = m; k < cells; k++) spare(row, k)
    })
  }
  return { at, fill, key: `${P.rows}|${fill.map(f => `${f.case}.${f.row}.${f.x.toFixed(2)}`)}` }
}

function setGames(list, opts) {
  games = list; fonts = opts.fonts; onMove = opts.onMove
  layout = arrange(list.length); Object.assign(day, { clock: opts.clock || 'auto', minutes: opts.minutes || 24 }); build(opts.wall, opts.room); daylight()
  const ids = new Set(list.map(g => g.id))
  for (const [id, e] of boxes) if (!ids.has(id)) { scene.remove(e.group); if (e.mats) for (const m of new Set(e.mats)) { m.map?.dispose(); m.dispose() } boxes.delete(id) }
  list.forEach((g, i) => {
    let e = boxes.get(g.id)
    if (!e) {
      e = { id: g.id, group: new THREE.Group(), lift: 0 }
      e.mesh = new THREE.Mesh(boxGeo, new THREE.MeshStandardMaterial({ color: '#444' })); e.mesh.castShadow = e.mesh.receiveShadow = true
      e.plate = new THREE.Mesh(plateGeo, new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.25 }))
      e.group.add(e.mesh, e.plate); scene.add(e.group); boxes.set(g.id, e)
    }
    const at = place(layout.at[i]); let h = 0; for (const c of g.id) h = (h * 31 + c.charCodeAt(0)) >>> 0
    const S = e.size = layout.at[i].s; e.index = i; e.case = layout.at[i].case; e.group.position.copy(at)
    e.turn = ((h % 100) / 100 - 0.5) * 0.09; e.home = V(0, BOX.h * S / 2 + 0.002, -0.42)
    e.plate.position.set(0, -0.055, 0.0465); e.plate.scale.setScalar(Math.min(1.15, S)); e.mesh.scale.setScalar(S)
    if (held?.entry !== e) { e.mesh.position.copy(e.home); e.mesh.rotation.set(0, e.turn, 0) }
    e.game = g; e.mesh.userData.id = g.id
    e.mesh.visible = held?.entry !== e
    e.gone = g.missing
  })
  want = Math.min(want, cases - 1); wake(); poke(3)
}
function wake() { for (const e of boxes.values()) if (Math.abs(e.case - want) <= 1) dress(e) }

// ---- the camera ----------------------------------------------------------------

// `aside` slides everything clear of an open menu.
let aside = 0
const far = () => { const a = view.w / view.h, h = 9.75 / 2 / TAN, w = (CASE.width + 0.5 + stand * (1 - aside) * BESIDE) / 2 / TAN / a; return Math.max(h, w) * (1 + aside * 0.34) }
// ---- Sol, beside the bookcase ----
// `stand` makes room at the right, `close` brings the camera over for the page where the look is changed.
const BESIDE = 3.1, TALL = 3.6, SPOT = { x: 8.65, z: 1.5, turn: -0.2 }
let sol = null, solLook = null, solKey = '', solCase = 0, solWait = 0, solTick = 0, solDrew = false, cost = 16, making = null, stand = 0, close = 0, face = 0, turned = 0, panelShare = 0.4
const solHere = () => V(solCase * CASE.gap + SPOT.x, 0, SPOT.z)
function setSol(l) { // null takes Sol out of the room
  const key = JSON.stringify(l); if (key === solKey) return making || Promise.resolve(); solKey = key; solLook = l
  if (l) making ||= makeSol().then(s => { sol = s; sol.root.scale.setScalar(TALL); scene.add(sol.root); solCase = want; sol.root.position.copy(solHere()) }).catch(e => { console.warn('Sol could not be shown', e) })
  const show = Boolean(l), was = stand
  return Promise.resolve(making).then(() => {
    if (!sol) return
    sol.root.visible = Boolean(solLook)
    if (solLook) { sol.wear(solLook); solLight(); sol.move(16, calm) }
    if (show !== Boolean(solLook)) return
    shadows = true; poke(3); return tween(was === Number(show) ? 1 : 600, t => { stand = was + (Number(show) - was) * t; shadows = true })
  })
}
function solLight() { if (!sol || !day.now) return; const D = day.now, c = new THREE.Color(1, 0.96, 0.9).lerp(new THREE.Color(1, 0.86, 0.7), D.lamp); sol.light(c.multiplyScalar(0.8 + 0.16 * (1 - D.dark))) }
function moveSol(ms) {
  if (!sol?.root.visible || device || paused) return
  if (solCase !== want && Math.abs(look - want) < 0.35) { solCase = want; if (!calm) sol.walkIn(1.1) } // comes along to the next bookcase
  sol.root.position.copy(solHere()); sol.root.rotation.y = Math.PI + SPOT.turn * (1 - close) + turned * close
  if (calm) return
  if (solDrew) { cost += (ms - cost) * 0.2; solDrew = false } // how long a frame takes here
  if (held || demo || (blur > 0.5 && close < 0.5)) { solTick = 0; return }
  // Use every available frame in the editor, with a lower idle rate on the shelf.
  const interval = document.hasFocus() ? (close || sol.busy ? 15 : quality === 'light' ? 32 : 22) : 100
  solTick += ms
  if (solTick < interval) return
  const e = !close && boxes.get(focused)
  if (e) { const d = e.group.position.clone().sub(sol.root.position); sol.lookAt(Math.atan2(d.x, Math.max(0.5, d.z + 4)) * 1.1 - SPOT.turn, (e.group.position.y + 0.7 - 5.2) * 0.11) } else sol.lookAt(null)
  sol.move(Math.min(solTick, 150), false); solTick = 0; solDrew = true; dirty = Math.max(dirty, 1)
  if (++solWait >= (sol.busy ? 2 : 6) && (quality !== 'light' || close && cost < 32)) { solWait = 0; shadows = true }
}
function solRect() { // where Sol is on the page
  if (!sol?.root.visible || !stand) return null
  const p = solHere(), out = [[-1, 0], [1, 1]].map(([x, y]) => V(p.x + x * 1.05, y * 1.66 * TALL * sol.height, p.z).project(cam)), [a, b] = out.map(v => [(v.x + 1) / 2 * view.w, (1 - v.y) / 2 * view.h])
  return [a[0], b[1], b[0] - a[0], a[1] - b[1]]
}
function aim() {
  const d = far() * (1 + dolly * 0.38)
  const mid = look * CASE.gap + stand * (1 - aside) * BESIDE / 2 + aside * d * TAN * view.w / view.h * 0.16
  cam.position.set(mid + lean.x * 0.75, 4.8 + lean.y * 0.4 + dolly * 0.5, d)
  cam.lookAt(mid + lean.x * 0.18, 4.5 - dolly * 0.25, -0.5)
  if (close && sol) { // Sol in the space the menu leaves free, or only the face
    const p = solHere(), a = view.w / view.h, free = 1 - panelShare
    const extra = sol.overhead * (1 - face) * .23
    const h = (1.92 - 1.2 * face + extra) * TALL * sol.height
    const D = Math.max(h, (1.05 - .4 * face) * TALL / (a * free)) / 2 / TAN
    const y = (.84 + .58 * face + extra / 2) * TALL * sol.height
    const x = p.x + D * TAN * a * panelShare
    const q = cam.quaternion.clone(), from = cam.position.clone(); cam.position.set(x, y + 0.25, p.z + D); cam.lookAt(x, y, p.z)
    const to = cam.quaternion.clone(); cam.position.lerpVectors(from, cam.position.clone(), close); cam.quaternion.slerpQuaternions(q, to, close)
  }
  cam.updateMatrixWorld(); rig.position.copy(cam.position); rig.quaternion.copy(cam.quaternion); rig.updateMatrixWorld()
  const x = look * CASE.gap
  if (Math.abs(sun.target.position.x - x) > 0.01) { sun.position.set(x - 6.5, day.high, 13); sun.target.position.set(x, 4, -0.5); sun.target.updateMatrixWorld(); shadows = true }
}
function rects() { // where each box is on the page, for the buttons over them
  const out = [], v = V(), W = view.w, H = view.h
  for (const e of boxes.values()) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
    for (const sx of [-1, 1]) for (const sy of [0, 1]) { v.set(e.group.position.x + sx * BOX.w * e.size / 2, e.group.position.y + sy * BOX.h * e.size, -0.25).project(cam); const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    out.push([e.id, x0, y0, x1 - x0, y1 - y0])
  }
  return out
}
function goCase(n) { n = Math.max(0, Math.min(cases - 1, n)); if (n === want) return false; want = n; wake(); poke(); return true }
function focus(id, follow) { if (focused === id) return; focused = id; const e = boxes.get(id); if (follow && e && e.case !== want) goCase(e.case); poke() }

// ---- the box in your hands -------------------------------------------------------

const REST = { x: 0.1, y: 0.46, z: 1 }, pose = { ...REST }, vel = { x: 0, y: 0 }
let goal = null, dragging = false, touched = 0
const clamp = v => Math.max(-1.25, Math.min(1.25, v))
const spot = () => { // the middle of the space the menu leaves free
  const h = 2 * HOLD * TAN, w = h * view.w / view.h, free = w * (1 - panel)
  return { p: V(-w / 2 + free / 2, 0.1, -HOLD), s: Math.min(free * 0.72 / BOX.w, h * 0.5 / BOX.h, 1.15) }
}
function refit() { if (!held) return; held.mesh.material = held.entry.mats || held.mesh.material }

async function take(id) {
  const e = boxes.get(id)
  if (!e) return
  if (held) drop()
  look = calm ? want = e.case : look; want = e.case
  focused = null
  aim()
  const mesh = new THREE.Mesh(boxGeo, e.mesh.material), g = new THREE.Group(); g.add(mesh)
  const m = new THREE.Matrix4().multiplyMatrices(rig.matrixWorld.clone().invert(), e.mesh.matrixWorld)
  m.decompose(g.position, g.quaternion, g.scale)
  rig.add(g); e.mesh.visible = false; shadows = true
  held = { entry: e, group: g, mesh, free: false }; Object.assign(pose, REST); goal = null; vel.x = vel.y = 0
  finishBack(e)
  const to = spot(), mine = held
  tween(700, t => { blur = Math.max(blur, t); dim = Math.max(dim, t * 0.62) }, 'out')
  await move(g, { p: g.position.clone().add(V(0, 0.15, 1.6)), s: g.scale.x }, 210, 'out')
  if (held !== mine) return
  await move(g, { p: to.p, s: to.s, r: [pose.x, pose.y + Math.PI * 2 * 0, 0] }, 640, 'out')
  if (held === mine) { mine.free = true; touched = performance.now() }
}
function drop() { if (!held) return; rig.remove(held.group); held.entry.mesh.visible = true; held = null; shadows = true; poke() }
async function putBack() {
  const h = held
  if (!h) return
  h.free = false; want = h.entry.case; aim(); h.entry.mesh.updateWorldMatrix(true, false)
  const m = new THREE.Matrix4().multiplyMatrices(rig.matrixWorld.clone().invert(), h.entry.mesh.matrixWorld), p = V(), q = new THREE.Quaternion(), s = V(); m.decompose(p, q, s)
  tween(460, t => { blur = 1 - t; dim = 0.62 * (1 - t) }, 'io')
  await move(h.group, { p: p.clone().add(V(0, 0.12, 1.1)), q, s: s.x }, 380, 'io')
  if (held !== h) return
  await move(h.group, { p, q, s: s.x }, 170, 'out')
  if (held === h) drop()
}

// ---- launching ---------------------------------------------------------------------

let ac
function sound(kind) {
  if (!Room.sounds) return
  ac ||= new AudioContext()
  const t = ac.currentTime, out = ac.createGain(); out.gain.value = 0.16; out.connect(ac.destination)
  const tone = (f, at, len, type = 'sine', v = 1, to) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t + at); if (to) o.frequency.exponentialRampToValueAtTime(to, t + at + len); g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(v, t + at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + at + len); o.connect(g).connect(out); o.start(t + at); o.stop(t + at + len + 0.02) }
  const noise = (at, len, f, v) => { const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2; const q = ac.createBiquadFilter(), g = ac.createGain(); q.type = 'bandpass'; q.frequency.value = f; g.gain.value = v; n.buffer = b; n.connect(q).connect(g).connect(out); n.start(t + at) }
  if (kind === 'card') noise(0, 0.22, 1400, 1.6)
  if (kind === 'slide') noise(0, 0.3, 2600, 0.7)
  if (kind === 'click') { noise(0, 0.05, 3200, 3); tone(190, 0, 0.09, 'square', 0.5, 80) }
  if (kind === 'boot') { tone(1046.5, 0, 0.12, 'triangle', 0.9); tone(1568, 0.1, 0.85, 'triangle', 0.9); tone(2093, 0.1, 0.6, 'sine', 0.35) }
  if (kind === 'badge') { tone(784, 0, 0.16, 'triangle', 0.7); tone(988, 0.11, 0.16, 'triangle', 0.7); tone(1319, 0.22, 0.6, 'triangle', 0.9); tone(2637, 0.24, 0.5, 'sine', 0.25) }
  if (kind === 'off') tone(420, 0, 0.22, 'triangle', 0.7, 90)
}

// Where the handheld sits when it faces you. `px` and `py` are the wanted screen size in page pixels.
const BAR = 60 // the page keeps a row of buttons at the bottom
function facing(px, py, mode) {
  const D = 4.4, unit = view.h / (2 * D * TAN), { screen: c, body } = device, s = Math.min(px / c.w / unit, py / c.h / unit)
  const whole = mode === 'far' && body.h * s * unit <= view.h - BAR // show all of it if it fits, otherwise centre the screen
  const up = (whole ? BAR / 2 : Math.min(BAR / 2, Math.max(0, (view.h - py) / 2))) / unit
  return { p: V(whole ? 0 : -c.x * s, up + (whole ? 0 : -c.y * s), -D - c.z * s), r: [0, 0, 0], s }
}
function sizes(mode, fixed) { // fixed: a game window that cannot be resized, in page pixels
  if (fixed) return [Math.min(fixed.w, view.w), Math.min(fixed.h, view.h)]
  const w = view.w, h = view.h, { screen: c, body } = device
  const k = mode === 'close' ? Math.min((w - 24) / c.w, (h - BAR - 8) / c.h) : Math.min(w * 0.97 / body.w, (h - BAR) * 0.96 / body.h)
  return [k * c.w, k * c.h]
}
function screenRect() {
  const flat = a => { const v = [[-1, 1], [1, -1]].map(([x, y]) => V(a.x + x * a.w / 2, a.y + y * a.h / 2, a.z).applyMatrix4(device.group.matrixWorld).project(cam)), x = (v[0].x + 1) / 2 * view.w, y = (1 - v[0].y) / 2 * view.h; return { x, y, w: (v[1].x + 1) / 2 * view.w - x, h: (1 - v[1].y) / 2 * view.h - y } }
  return { ...flat(device.screen), holes: device.holes.map(flat) }
}

// Opens the box, moves the cartridge across and faces the screen. `onInsert` starts the game.
// Held out below the box, ready for the cartridge. Tall ones sit lower and further off.
const low = tilt => { const over = Math.max(0, device.body.h - 1.8); return { p: V(0, -0.42 - over * 0.42, -4.8 - over * 0.55), r: [tilt, 0, 0], s: 1 } }
async function play(onInsert, look = {}) { // look: skin, shape, aspect, both, cart, and addresses for art and logo
  const h = held
  if (!h) return
  h.free = false; skip = false; panel = 0
  const mid = V(0, -0.25, -HOLD), hull = opened(h.entry.mats || Array(6).fill(h.mesh.material)), g = h.group
  await move(g, { p: mid, r: [0.36, -0.32, 0], s: 1 }, 620, 'io')
  g.remove(h.mesh); g.add(hull.group)
  sound('card'); await tween(420, t => hull.open(t), 'back')
  const b = h.entry.game, [art, cover, own, logo] = await Promise.all([b.art, b.cover, look.art, look.logo].map(picture))
  const cart = cartridge(look.cart, sticker(b, art, cover, fonts.head, ...labelSize(look.cart)), shade({ h: b.tone.h, s: Math.min(40, b.tone.s) }, 42)); cart.position.set(0, -0.08, 0); cart.scale.setScalar(0.98)
  g.add(cart); sound('slide')
  await move(cart, { p: V(0, 1.42, 0), r: [0, 0, 0] }, 560, 'out')
  rig.attach(cart); device = handheld(fonts.head, look.skin, { ...look, art: own, logo }); device.cart = cart; device.hull = hull
  const d = device.group; d.position.set(0.2, -3.6, -4.9); d.rotation.set(0.9, -0.5, 0.35); rig.add(d)
  await Promise.all([
    move(g, { p: V(-4.6, -0.6, -HOLD - 0.6), r: [0.2, -1.2, 0.25] }, 640, 'in'),
    move(cart, { p: V(0, 1.02, -4.75), r: [0.42, Math.PI * 2 - 0.001, 0], s: 0.95 }, 760, 'io'),
    move(d, low(0.52), 820, 'out')
  ])
  // Down into the slot
  d.attach(cart); const tall = cart.userData.h / 2, slot = V(0, device.slot - tall * 0.45, -0.05)
  await move(cart, { p: slot.clone().add(V(0, tall * 1.2, 0)), r: [0, 0, 0], s: 0.95 }, 220, 'io')
  const started = Promise.resolve().then(onInsert)
  started.catch(() => {})
  await move(cart, { p: slot, s: 0.95 }, 230, 'in')
  sound('click')
  await move(d, { p: d.position.clone().add(V(0, -0.06, 0)) }, 70, 'out'); await started
  const f = facing(...sizes('far'), 'far')
  g.visible = false
  await Promise.all([move(d, f, 620, 'io'), tween(500, t => { dim = 0.62 + 0.2 * t }, 'io')])
  sound('boot')
  await tween(1500, t => device?.show('boot', t, b.title), 'line')
  device?.show('wait', 0, 'Starting')
  return true
}
async function setView(mode, fixed, slow = true) {
  if (!device) return null
  const f = facing(...sizes(mode, fixed), fixed ? 'far' : mode); device.mode = mode; device.fixed = fixed
  if (slow) await move(device.group, f, 360, 'io'); else { device.group.position.copy(f.p); device.group.rotation.set(0, 0, 0); device.group.scale.setScalar(f.s) }
  aim(); draw(); return screenRect()
}
async function eject() { // everything in reverse, a little quicker
  const h = held, dv = device
  if (!h || !dv) return
  paused = false; dv.show('off'); sound('off'); skip = false
  const d = dv.group, cart = dv.cart, g = h.group
  await move(d, low(0.5), 420, 'io')
  await move(cart, { p: V(0, dv.slot + 0.75, -0.05) }, 240, 'out'); rig.attach(cart); g.visible = true
  g.position.set(-4, -0.4, -HOLD); g.rotation.set(0.36, -0.9, 0)
  await Promise.all([move(d, { p: V(0.3, -3.8, -4.9), r: [0.9, 0.4, -0.3] }, 420, 'in'), move(g, { p: V(0, -0.25, -HOLD), r: [0.36, -0.32, 0], s: 1 }, 460, 'out'), move(cart, { p: V(0, 1.3, -HOLD - 0.2), r: [0.36, -0.32, 0], s: 0.98 }, 460, 'io')])
  g.attach(cart); await move(cart, { p: V(0, -0.08, 0), r: [0, 0, 0] }, 300, 'in')
  sound('card'); await tween(240, t => dv.hull.open(1 - t), 'io')
  g.remove(cart, dv.hull.group); g.add(h.mesh); rig.remove(d); dv.dispose(); device = null
  Object.assign(pose, REST); dim = 0.62
}
async function settle(share) { panel = share; if (!held) return; const s = spot(), h = held; h.free = false; await move(h.group, { p: s.p, s: s.s, r: [pose.x, pose.y, 0] }, 380, 'out'); if (held === h && !device) { h.free = true; touched = performance.now() } }

// The handheld by itself, for the page where its skin is made.
async function showcase(look, share) {
  const n = showcase.turn = (showcase.turn || 0) + 1, old = demo
  if (!look) { if (old) { rig.remove(old.group); old.dispose(); demo = null; poke() } return }
  const [art, logo] = await Promise.all([look.art, look.logo].map(picture))
  if (n !== showcase.turn) return
  if (demo) { rig.remove(demo.group); demo.dispose() } else Object.assign(pose, { x: 0.12, y: -0.32, z: 1 })
  demo = handheld(fonts.head, look.skin, { ...look, art, logo }); demo.show(look.on ? 'boot' : 'off', 0.9, look.text || '')
  panel = share ?? panel; const h = 2 * HOLD * TAN, w = h * view.w / view.h, free = w * (1 - panel)
  demo.fit = Math.min(free * 0.84 / demo.body.w, h * 0.8 / demo.body.h); demo.group.position.set(-w / 2 + free / 2, 0, -HOLD); rig.add(demo.group); poke(3)
}


// ---- drawing -------------------------------------------------------------------------

function draw() {
  if (shadows) { R.shadowMap.needsUpdate = true; shadows = false }
  R.setRenderTarget(target); R.clear(); R.render(scene, cam); R.setRenderTarget(null)
  quad.material.uniforms.blur.value = blur; quad.material.uniforms.dim.value = dim
  R.autoClear = false; R.clear(); R.render(quad, quadCam)
  if (held || demo) R.render(hands, cam)
}
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
let last = 0
const ticks = ms => (day.seen += ms) > (day.clock === 'fast' ? 220 : 15000) && !(day.seen = 0)
function step(ms) {
  for (const t of [...tweens]) { t.t = skip ? 1 : Math.min(1, t.t + ms / t.ms); t.fn(t.t >= 1 ? 1 : t.curve(t.t)); poke(); if (t.t >= 1) { tweens.delete(t); t.done() } }
  const k = calm ? 1 : 1 - Math.exp(-ms / 170)
  if (Math.abs(want - look) > 0.0005) { look += (want - look) * k; poke() } else look = want
  for (const a of ['x', 'y']) { const d = lean['t' + a] - lean[a]; if (Math.abs(d) > 0.002) { lean[a] += d * (calm ? 1 : 1 - Math.exp(-ms / 260)); if (!device) poke() } }
  for (const e of boxes.values()) { // the box under the pointer leans out to meet you
    const to = focused === e.id && !held ? 1 : 0, d = to - e.lift
    if (Math.abs(d) < 0.002) { if (e.lift !== to) { e.lift = to; shadows = true; poke() } continue }
    e.lift += d * (calm ? 1 : 1 - Math.exp(-ms / 75)); const l = e.lift
    e.mesh.position.set(e.home.x, e.home.y + l * 0.1, e.home.z + l * 0.95); e.mesh.rotation.set(l * 0.05, e.turn + l * 0.3, 0); shadows = true; poke()
  }
  if (held?.free) {
    const now = performance.now(), f = ms / 16.7
    if (goal) { let left = 0; for (const a of ['x', 'y', 'z']) { const d = goal[a] - pose[a]; pose[a] += d * (calm ? 1 : Math.min(1, 0.14 * f)); left += Math.abs(d) } if (left < 0.002) goal = null; touched = now; poke() } else if (!dragging && Math.abs(vel.x) + Math.abs(vel.y) > 0.0006) { pose.y += vel.y * f; pose.x = clamp(pose.x + vel.x * f); vel.x *= 0.94 ** f; vel.y *= 0.94 ** f; touched = now; poke() }
    const s = calm || dragging || !document.hasFocus() ? 0 : Math.min(1, Math.max(0, (now - touched - 1800) / 1500))
    if (s) poke()
    held.group.rotation.set(pose.x + s * Math.sin(now / 1900) * 0.035, pose.y + s * Math.sin(now / 2700) * 0.12, 0); held.group.scale.setScalar(spot().s * pose.z)
  }
  if (ticks(ms)) daylight()
  moveSol(ms)
  if (demo) { if (goal) { let left = 0; for (const a of ['x', 'y', 'z']) { const d = goal[a] - pose[a]; pose[a] += d * (calm ? 1 : 0.16); left += Math.abs(d) } if (left < 0.002) goal = null; poke() } demo.group.rotation.set(pose.x, pose.y, 0); demo.group.scale.setScalar(demo.fit * pose.z) }
  aim()
}
function loop(now) {
  requestAnimationFrame(loop)
  const ms = Math.min(250, now - last); last = now
  if (paused || document.hidden) { last = now; return }
  step(ms)
  if (dirty > 0) { dirty--; draw(); if (!device && shifted) { shifted = false; onMove?.(rects()) } }
}

function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight
  if (!w || !h) return
  view = { w, h }
  const dpr = Math.min(devicePixelRatio, quality === 'light' ? 1 : 2) * (quality === 'light' ? 0.85 : 1)
  R.setPixelRatio(dpr); R.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix()
  target.setSize(Math.round(w * dpr), Math.round(h * dpr))
  if (held?.free) { const s = spot(); held.group.position.copy(s.p) }
  aim(); poke(3)
}

export function init(canvasEl, opts = {}) {
  quality = opts.quality || 'high'
  try { R = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true, powerPreference: 'high-performance' }) } catch { return false }
  wrap = canvasEl.parentElement
  R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 1
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false
  scene = new THREE.Scene(); hands = new THREE.Scene(); cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80); rig = new THREE.Group(); hands.add(rig)
  const pm = new THREE.PMREMGenerator(R); env = pm.fromScene(new RoomEnvironment(), 0.03).texture; pm.dispose()
  scene.environment = env; hands.environment = env; hands.environmentIntensity = 0.62
  const hemi = new THREE.HemisphereLight('#fff6e6', '#6b4c33', 0.8); scene.add(hemi); scene.userData.hemi = hemi
  sun = new THREE.DirectionalLight('#fff0d6', 2.5); sun.castShadow = true; const q = quality === 'light' ? 1024 : 2048; sun.shadow.mapSize.set(q, q); Object.assign(sun.shadow.camera, { left: -10.6, right: 10.6, top: 7.4, bottom: -7.4, near: 2, far: 32 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.022; sun.shadow.radius = 9; sun.shadow.blurSamples = 16; sun.position.set(-6.5, 11.5, 11.01); sun.target.position.x = 1e3; scene.add(sun, sun.target)
  const kit = new THREE.Group(), a = new THREE.DirectionalLight('#fff4e2', 2.2), b = new THREE.DirectionalLight('#9fc4ff', 0.7); a.position.set(-3, 4, 3); b.position.set(4, -1, 1); for (const l of [a, b]) { kit.add(l, l.target); l.target.position.set(0, 0, -5) } rig.add(kit)
  target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality === 'light' ? 2 : 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { map: { value: target.texture }, blur: { value: 0 }, dim: { value: 0 } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D map; uniform float blur, dim; varying vec2 v;
      void main(){
        vec3 c = vec3(0.); float n = 0.;
        if (blur < .01) c = texture2D(map, v).rgb;
        else { vec2 px = blur * vec2(.0055, .0055 * float(textureSize(map, 0).x) / float(textureSize(map, 0).y));
          for (int i = 0; i < 20; i++) { float a = float(i) * 2.39996, r = sqrt(float(i) / 20.); c += textureLod(map, v + vec2(cos(a), sin(a)) * r * px, blur * 2.4).rgb; n += 1.; } c /= n; }
        vec2 d = v - .5; c *= 1. - dot(d, d) * .62; c *= 1. - dim;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }))
  addEventListener('resize', resize)
  canvasEl.addEventListener('webglcontextlost', e => { e.preventDefault(); opts.onLost?.() })
  requestAnimationFrame(loop)
  return true
}

function enter() { resize(); if (calm) return; dolly = 1; tween(1500, t => { dolly = 1 - t }, 'io') }

export const Room = {
  init, setGames, resize, enter, focus, goCase, take, putBack, drop, play, setView, eject, settle, showcase, THEMES, themeOf, LIGHTS, FILLS, PAPERS, RUGS, VIEWS, CLOCKS, SHAPES, PATTERNS, PLAIN, PADS, STICKS, FACES, rects, screenRect, sounds: true,
  get cases() { return cases }, get at() { return want }, get busy() { return tweens.size > 0 }, get device() { return !!device },
  caseOf: id => boxes.get(id)?.case ?? 0,
  setCalm(v) { calm = v; if (v) poke() }, isCalm: () => calm,
  hurry() { skip = true; setTimeout(() => { skip = false }, 60) },
  leanTo(x, y) { if (calm) return; lean.tx = x; lean.ty = y; poke() },
  screen(kind, text) { device?.show(kind, 0, text); poke(); if (paused) draw() },
  press(k, on) { if (!device) return; device.press(k, on); if (paused) draw() },
  pause(v) { paused = v; poke(3) },
  spin(dx, dy) { goal = null; pose.y += dx; pose.x = clamp(pose.x + dy); touched = performance.now(); poke() },
  throw(dx, dy) { vel.y = dx; vel.x = dy; poke() },
  hold(v) { dragging = v; if (v) { vel.x = vel.y = 0; goal = null } poke() },
  flip() { goal = { x: REST.x, y: (Math.round((pose.y - REST.y) / Math.PI) + 1) * Math.PI + REST.y, z: pose.z }; vel.x = vel.y = 0; poke() },
  straight() { const t = Math.PI * 2; pose.y = ((pose.y + Math.PI) % t + t) % t - Math.PI; goal = { ...REST }; vel.x = vel.y = 0; poke() },
  haze(v) { const a = blur, b = dim; tween(450, t => { blur = a + (v - a) * t; dim = b + (v * 0.62 - b) * t }) },
  aside(v) { const a = aside; return tween(520, t => { aside = a + (v - a) * t; shadows = true }) },
  hour(h) { day.hour = h; daylight() }, // for tests, and to try an hour out
  chime() { sound('badge'); sol?.play('cheer') },
  sol: setSol, solRect, get solReady() { return Boolean(sol) },
  solPreview(name) { if (!calm && sol) { sol.play(name); poke() } },
  greet() { if (!calm && sol && !sol.busy) sol.play('wave') },
  solClose(v, share) { if (share) panelShare = share; if (v) turned = 0; const a = close; return tween(720, t => { close = a + (v - a) * t; if (!v && t === 1) face = turned = 0; shadows = true }) },
  solFace(v) { const a = face; return tween(520, t => { face = a + (v - a) * t }) },
  solTurn(d) { turned += d; shadows = true; poke() },
  relax() { blur = dim = 0; panel = 0; poke() },
  zoom(k) { goal = null; pose.z = Math.max(0.6, Math.min(1.6, pose.z * k)); touched = performance.now(); poke() },
  shot() { step(0); draw(); return R.domElement.toDataURL('image/png') }, // for tests
  tick(ms) { for (let t = 0; t < ms; t += 16) step(16) }
}
window.Room = Room
