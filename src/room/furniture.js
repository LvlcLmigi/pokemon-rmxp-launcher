// The room itself: walls, floor, window, bookcases, and the things on them.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { texture, wood, planks, paper, rug, canvas, rng } from './paint.js'

export const THEMES = {
  lagoon: { wall: '#1f5f66', line: '#79bdb2', kind: 'sprig', wood: '#8a5429', dark: '#371a08', floor: ['#8f6138', '#3a2110'], rug: ['#a83a2c', '#f0d9a8', '#2b5f63'], curtain: '#e8ddc4', trim: '#efe6d2' },
  berry: { wall: '#7a3450', line: '#e8a9b9', kind: 'sprig', wood: '#8a5230', dark: '#36180b', floor: ['#7a4a2c', '#2c160b'], rug: ['#3c4f6e', '#f0d9b8', '#c9764f'], curtain: '#f1dccb', trim: '#f2e4da' },
  sky: { wall: '#6fa3c9', line: '#ffffff', kind: 'stripe', wood: '#d9c3a0', dark: '#8d6d43', floor: ['#c39a69', '#6d4823'], rug: ['#e6b64c', '#ffffff', '#4a7fa8'], curtain: '#ffffff', trim: '#ffffff' },
  plaster: { wall: '#d8c7a8', line: '#a8875a', kind: 'stripe', wood: '#7a4a29', dark: '#2f170a', floor: ['#94683f', '#3f2411'], rug: ['#56704f', '#f2e6c8', '#b2543a'], curtain: '#f6ecd6', trim: '#fbf3e0' },
  night: { wall: '#2b3353', line: '#7f8bc4', kind: 'sprig', wood: '#5f4a56', dark: '#1f1520', floor: ['#4a3a40', '#171016'], rug: ['#6b4a86', '#d8c9ee', '#3b4a86'], curtain: '#4d5a92', trim: '#9aa3c9', night: true }
}
// The player's own colors go over a ready-made room.
const darker = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString()
export function themeOf(name, own = {}) {
  const T = { ...(THEMES[name] || THEMES.lagoon) }
  for (const k of ['wall', 'line', 'curtain', 'trim']) if (own[k]) T[k] = own[k]
  if (own.paper) T.kind = own.paper
  if (own.wood) Object.assign(T, { wood: own.wood, dark: darker(own.wood, 0.16) })
  if (own.floor) T.floor = [own.floor, darker(own.floor, 0.16)]
  T.rug = T.rug.map((c, i) => own['rug' + i] || c); T.rugKind = own.rug || 'diamond'
  T.lights = own.lights || 'none'; T.fill = own.fill || 'mixed'; T.view = own.view || 'hills'
  return T
}
export const LIGHTS = { none: 'None', warm: 'Warm', color: 'Colorful' }, FILLS = { mixed: 'A bit of everything', books: 'Books', toys: 'Toys and trophies', plants: 'Plants', none: 'Nothing' }

export const BOX = { w: 2.02, h: 1.445, d: 0.36 }
// The bookcase never changes size. It gets more shelves as the library grows.
export const CASE = { rows: 3, width: 14.2, height: 8.2, base: 0.42, depth: 1.15, side: 0.16, gap: 19.1, pitch: 0 }
export const setRows = n => { CASE.rows = n; CASE.pitch = (CASE.height - CASE.base - 0.3) / n }
setRows(3)
export const shelfY = r => CASE.base + (CASE.rows - 1 - r) * CASE.pitch + 0.1 // row 0 is the top one

const std = (o) => new THREE.MeshStandardMaterial(o)
const mesh = (geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; return m }
const box = (w, h, d, mat, x, y, z, cast) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, cast)
const round = (w, h, d, r, mat, x, y, z) => mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z)

// Maps grain onto a board by its real size, along its longest side.
function board(w, h, d, mat, x, y, z, seed = 0) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  const dims = [w, h, d], long = dims.indexOf(Math.max(...dims))
  for (let i = 0; i < p.count; i++) {
    const c = [p.getX(i), p.getY(i), p.getZ(i)], face = [n.getX(i), n.getY(i), n.getZ(i)].findIndex(v => Math.abs(v) > 0.5)
    const axes = [0, 1, 2].filter(a => a !== face), a = axes.includes(long) ? long : axes[0], b = axes.find(q => q !== a)
    uv.setXY(i, c[a] / 7 + seed * 0.37, c[b] / 1.7 + seed * 0.61)
  }
  return mesh(g, mat, x, y, z)
}

export function materials(T) {
  const wt = texture(wood(T.wood, T.dark, 4), { repeat: [1, 1] })
  const m = {
    wood: std({ map: wt, bumpMap: wt, bumpScale: 0.6, roughness: 0.52, metalness: 0 }),
    inner: std({ map: wt, color: '#a79a90', roughness: 0.75 }),
    wall: std({ map: texture(paper(T.wall, T.line, T.kind), { repeat: [1, 1] }), roughness: 0.95 }),
    trim: std({ color: T.trim, roughness: 0.55 }),
    floor: std({ map: texture(planks(T.floor[0], T.floor[1], 9), { repeat: [7, 2.4] }), roughness: 0.42 }),
    rug: std({ map: texture(rug(...T.rug, T.rugKind)), roughness: 1 }),
    brass: std({ color: '#c99a45', roughness: 0.28, metalness: 0.95 }),
    dark: std({ color: '#22252a', roughness: 0.45 }), white: std({ color: '#f3efe6', roughness: 0.5 }), red: std({ color: '#c93a2c', roughness: 0.32 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.06, transparent: true, opacity: 0.16 }),
    leaf: std({ color: '#3f8a50', roughness: 0.6, side: THREE.DoubleSide }), leaf2: std({ color: '#5aa35d', roughness: 0.6, side: THREE.DoubleSide }),
    clay: std({ color: '#b9653f', roughness: 0.85 }), soil: std({ color: '#3b2a1e', roughness: 1 }), curtain: std({ color: T.curtain, roughness: 0.95, side: THREE.DoubleSide }),
    book: std({ color: '#ffffff', roughness: 0.72 }), page: std({ color: '#efe5cb', roughness: 0.95 }), gilt: std({ color: '#e0bd6a', roughness: 0.35, metalness: 0.7 }),
    shade: new THREE.MeshStandardMaterial({ color: '#ffe4b0', emissive: '#ffb75c', emissiveIntensity: 1, roughness: 0.9, side: THREE.DoubleSide })
  }
  // Soft darkness where shelf boards meet the back.
  const ao = canvas(512, 128, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(0,0,0,.72)'); l.addColorStop(0.35, 'rgba(0,0,0,.24)'); l.addColorStop(0.85, 'rgba(0,0,0,.1)'); l.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = l; g.fillRect(0, 0, w, h); const s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(0,0,0,.6)'); s.addColorStop(0.09, 'rgba(0,0,0,.12)'); s.addColorStop(0.5, 'rgba(0,0,0,0)'); s.addColorStop(0.91, 'rgba(0,0,0,.12)'); s.addColorStop(1, 'rgba(0,0,0,.6)'); g.fillStyle = s; g.fillRect(0, 0, w, h) })
  m.ao = new THREE.MeshBasicMaterial({ map: texture(ao, { color: false }), transparent: true, depthWrite: false })
  const under = canvas(256, 64, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(0,0,0,.7)'); l.addColorStop(0.55, 'rgba(0,0,0,.34)'); l.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h) })
  m.under = new THREE.MeshBasicMaterial({ map: texture(under, { color: false }), transparent: true, depthWrite: false })
  m.sky = new THREE.MeshBasicMaterial({ toneMapped: false }); m.bulb = new THREE.MeshBasicMaterial({ toneMapped: false })
  return m
}

// ---- small things that fill the empty places -----------------------------------

const COVERS = ['#8d3b2f', '#2f5d62', '#c08a3e', '#3e4a6e', '#5c7a4b', '#7b4f6d', '#d8c9a7', '#40352e', '#a85b3a', '#27506b']
function books(M, r, room = 1.86) {
  const g = new THREE.Group(), list = []
  let x = -room / 2
  while (x < room / 2 - 0.3) { const w = 0.09 + r() * 0.13; list.push({ x: x + w / 2, w, h: 0.92 + r() * 0.42, d: 0.62 + r() * 0.14 }); x += w + 0.006 }
  const body = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.05), M.book, list.length), band = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.gilt, list.length * 2)
  const o = new THREE.Object3D(), c = new THREE.Color()
  list.forEach((b, i) => {
    const lean = i === list.length - 1 ? -0.13 : 0, z = 0.02 + r() * 0.05
    o.rotation.set(0, 0, lean); o.position.set(b.x + (lean ? 0.07 : 0), b.h / 2 + (lean ? 0.01 : 0), z); o.scale.set(b.w, b.h, b.d); o.updateMatrix(); body.setMatrixAt(i, o.matrix)
    body.setColorAt(i, c.set(COVERS[Math.floor(r() * COVERS.length)]).offsetHSL(0, 0, (r() - 0.5) * 0.08))
    for (const [j, f] of [[0, 0.3], [1, 0.36]]) { o.position.set(b.x + (lean ? 0.07 + 0.13 * b.h * f * 1 : 0), b.h * (0.5 + f), z); o.scale.set(b.w * 1.02, r() < 0.7 ? 0.018 : 0.0001, b.d * 1.006); o.updateMatrix(); band.setMatrixAt(i * 2 + j, o.matrix) }
  })
  body.castShadow = body.receiveShadow = true
  g.add(body, band); return g
}
function stack(M, r) {
  const g = new THREE.Group(); let y = 0
  for (let i = 0, n = 3 + Math.floor(r() * 3); i < n; i++) {
    const h = 0.1 + r() * 0.09, w = 1.15 + r() * 0.3, d = 0.72, m = M.book.clone(); m.color.set(COVERS[Math.floor(r() * COVERS.length)])
    const b = new THREE.Group(); b.add(round(w, h, d, 0.02, m, 0, 0, 0), box(w * 0.985, h * 0.72, d, M.page, 0.012, 0, 0.012)); b.position.y = y + h / 2; b.rotation.y = (r() - 0.5) * 0.22; g.add(b); y += h
  }
  const top = [ball, cube, mug][Math.floor(r() * 3)](M); top.position.set((r() - 0.5) * 0.3, y, 0.05); g.add(top); return g
}
function ball(M) { // a red and white capsule on a little ring
  const g = new THREE.Group(), R = 0.27, y = R + 0.05
  g.add(mesh(new THREE.TorusGeometry(0.16, 0.035, 10, 30).rotateX(Math.PI / 2), M.brass, 0, 0.035, 0))
  const b = new THREE.Group(); b.position.y = y; b.rotation.set(0.1, -0.35, 0.06)
  b.add(mesh(new THREE.SphereGeometry(R, 36, 18, 0, 7, 0, Math.PI / 2), M.red), mesh(new THREE.SphereGeometry(R, 36, 18, 0, 7, Math.PI / 2, Math.PI / 2), M.white), mesh(new THREE.CylinderGeometry(R * 1.012, R * 1.012, 0.045, 40), M.dark))
  b.add(mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 24).rotateX(Math.PI / 2), M.dark, 0, 0, R - 0.01), mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 24).rotateX(Math.PI / 2), M.white, 0, 0, R + 0.012))
  g.add(b); return g
}
function cube(M) { const g = new THREE.Group(); const cols = ['#d5423a', '#e9b949', '#3f7fb5', '#5aa35d']; for (let i = 0; i < 27; i++) { const m = M.book.clone(); m.color.set(cols[(i * 7 + (i >> 1)) % 4]); g.add(round(0.125, 0.125, 0.125, 0.018, m, (i % 3 - 1) * 0.13, 0.07 + (Math.floor(i / 3) % 3) * 0.13, (Math.floor(i / 9) - 1) * 0.13)) } g.rotation.y = 0.5; return g }
function mug(M) { const g = new THREE.Group(), p = [[0, 0], [0.15, 0], [0.165, 0.03], [0.165, 0.3], [0.15, 0.3], [0.145, 0.05], [0, 0.04]].map(a => new THREE.Vector2(...a)); const m = M.white.clone(); m.color.set('#4a90a4'); m.side = THREE.DoubleSide; g.add(mesh(new THREE.LatheGeometry(p, 32), m), mesh(new THREE.TorusGeometry(0.085, 0.022, 10, 24), m, 0.19, 0.16, 0)); return g }
export function plant(M, r, k = 1) {
  const g = new THREE.Group(), p = [[0, 0], [0.2, 0], [0.27, 0.36], [0.31, 0.36], [0.31, 0.44], [0.25, 0.44], [0.24, 0.38], [0, 0.38]].map(a => new THREE.Vector2(...a))
  g.add(mesh(new THREE.LatheGeometry(p, 30), M.clay), mesh(new THREE.CircleGeometry(0.245, 24).rotateX(-Math.PI / 2), M.soil, 0, 0.385, 0))
  const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.bezierCurveTo(0.15, 0.16, 0.13, 0.46, 0, 0.68); shape.bezierCurveTo(-0.13, 0.46, -0.15, 0.16, 0, 0)
  const leaf = new THREE.ShapeGeometry(shape, 10), q = leaf.attributes.position
  for (let i = 0; i < q.count; i++) q.setZ(i, Math.sin(q.getY(i) * 2.3) * 0.2 - Math.abs(q.getX(i)) * 0.5)
  leaf.computeVertexNormals()
  for (let i = 0; i < 19; i++) { const l = mesh(leaf, i % 3 ? M.leaf : M.leaf2, 0, 0.38, 0), a = i * 2.4, t = 0.15 + (i % 5) * 0.17; l.rotation.set(0, a, 0); l.rotateX(t); l.scale.setScalar(0.72 + r() * 0.5); g.add(l) }
  g.scale.setScalar(k); return g
}
function trophy(M) { const g = new THREE.Group(), p = [[0, 0.2], [0.05, 0.2], [0.05, 0.36], [0.22, 0.5], [0.27, 0.9], [0.24, 0.9], [0.18, 0.54], [0, 0.48]].map(a => new THREE.Vector2(...a)); const m = M.brass.clone(); m.side = THREE.DoubleSide; g.add(round(0.42, 0.2, 0.34, 0.03, M.dark, 0, 0.1, 0), mesh(new THREE.LatheGeometry(p, 36), m)); for (const s of [-1, 1]) g.add(mesh(new THREE.TorusGeometry(0.11, 0.022, 10, 26), M.brass, s * 0.29, 0.72, 0)); return g }
function globe(M) {
  const c = canvas(512, 256, (g, w, h) => { g.fillStyle = '#3c84a8'; g.fillRect(0, 0, w, h); const r = rng(21); g.fillStyle = '#d6c58c'; for (let i = 0; i < 9; i++) { let x = r() * w, y = 40 + r() * 170; for (let j = 0; j < 26; j++) { g.beginPath(); g.arc(x, y, 8 + r() * 15, 0, 7); g.fill(); x += (r() - 0.5) * 32; y += (r() - 0.5) * 24 } } })
  const g = new THREE.Group(), b = mesh(new THREE.SphereGeometry(0.4, 40, 26), std({ map: texture(c), roughness: 0.4 }), 0, 0.66, 0); b.rotation.set(0, 1, 0.4)
  g.add(b, mesh(new THREE.TorusGeometry(0.455, 0.02, 10, 50, Math.PI * 1.15).rotateZ(-Math.PI * 0.62), M.brass, 0, 0.66, 0), mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 14), M.brass, 0, 0.14, 0), mesh(new THREE.CylinderGeometry(0.23, 0.27, 0.07, 32), M.wood, 0, 0.035, 0)); return g
}
function frame(M, r) {
  const c = canvas(300, 220, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#f1b979'); l.addColorStop(1, '#f7e2b4'); g.fillStyle = l; g.fillRect(0, 0, w, h); g.fillStyle = '#fff4d0'; g.beginPath(); g.arc(212, 78, 27, 0, 7); g.fill(); for (const [y, f] of [[140, '#8d7f9d'], [166, '#5f5a7e'], [192, '#3a3a57']]) { g.fillStyle = f; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 10) g.lineTo(x, y + Math.sin(x / 32 + y) * 17); g.lineTo(w, h); g.fill() } })
  const g = new THREE.Group(); g.add(round(1.2, 0.92, 0.07, 0.02, M.wood, 0, 0, 0), box(1.04, 0.76, 0.02, M.white, 0, 0, 0.035), mesh(new THREE.PlaneGeometry(0.86, 0.6), std({ map: texture(c), roughness: 0.5 }), 0, 0, 0.048)); g.position.y = 0.45; g.rotation.x = -0.16; const o = new THREE.Group(); o.add(g); o.rotation.y = (r() - 0.5) * 0.4; return o
}
function console64(M) { // a squat old console with two leads' worth of ports
  const g = new THREE.Group(), body = std({ color: '#4b4e57', roughness: 0.55 })
  g.add(round(1.34, 0.2, 0.86, 0.07, body, 0, 0.12, 0), round(1.0, 0.12, 0.56, 0.05, body, 0, 0.26, -0.06), box(0.62, 0.02, 0.12, M.dark, 0, 0.325, -0.04))
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 24).rotateX(Math.PI / 2), M.dark, -0.42 + i * 0.28, 0.12, 0.43))
  g.add(round(0.14, 0.05, 0.1, 0.02, M.red, -0.42, 0.24, 0.24), round(0.14, 0.05, 0.1, 0.02, M.white, 0.42, 0.24, 0.24), round(0.42, 0.4, 0.12, 0.03, std({ color: '#7a7d86', roughness: 0.6 }), 0, 0.5, -0.04)); return g
}
function plush(M, r) { // a round creature of our own, in any color
  const g = new THREE.Group(), body = std({ color: ['#e58fb0', '#7fb8e6', '#f2c14e', '#8ccf9a', '#b79be0'][Math.floor(r() * 5)], roughness: 0.95 }), pale = std({ color: '#fff3e2', roughness: 0.95 }), b = (q, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = mesh(new THREE.SphereGeometry(q, 28, 18), m, x, y, z); o.scale.set(sx, sy, sz); g.add(o); return o }
  b(0.42, body, 0, 0.38, 0, 1.08, 0.94, 0.95); b(0.27, pale, 0, 0.32, 0.2, 1, 0.95, 0.85); for (const s of [-1, 1]) { b(0.13, body, s * 0.3, 0.05, 0.24, 1, 0.7, 1.25); b(0.11, body, s * 0.45, 0.4, 0.12, 0.7, 1.2, 0.8); const e = b(0.13, body, s * 0.25, 0.8, -0.02, 0.8, 1.6, 0.6); e.rotation.z = s * -0.3; b(0.042, M.dark, s * 0.145, 0.54, 0.365) }
  b(0.028, M.dark, 0, 0.475, 0.405, 1.3, 0.8, 1); return g
}
const large = f => (M, r) => { const g = new THREE.Group(), o = f(M, r); o.scale.setScalar(2); g.add(o); return g }
const SETS = { books: null, toys: null, plants: null, none: null }
const FILL = [books, stack, books, plant, frame, books, console64, books, plush, trophy, books, stack]
SETS.books = [books, stack, books, books]; SETS.toys = [plush, console64, large(ball), trophy, large(cube), globe, plush]; SETS.plants = [(M, r) => plant(M, r, 1.15), (M, r) => { const g = new THREE.Group(); for (const x of [-0.5, 0.05, 0.55]) { const p = plant(M, r, 0.62 + r() * 0.3); p.position.set(x, 0, r() * 0.2); g.add(p) } return g }]
export function filler(M, seed, kind) { if (kind === 'none') return new THREE.Group(); const r = rng(seed * 7919 + 13), all = SETS[kind] || FILL, f = all[(seed * 5 + (seed >> 2)) % all.length]; const g = f(M, r); g.position.x += (r() - 0.5) * 0.12; return g }

// ---- a bookcase ------------------------------------------------------------------

export function bookcase(M, seed, T) {
  const g = new THREE.Group(), { width: W, height: H, depth: D, side: S } = CASE, z = -D / 2
  for (const s of [-1, 1]) g.add(board(S, H, D, M.wood, s * (W / 2 - S / 2), H / 2, z, s + 2), board(S + 0.08, H, 0.07, M.wood, s * (W / 2 - S / 2), H / 2, 0.02, s + 5))
  g.add(board(W - S * 2, H, 0.06, M.inner, 0, H / 2, -D + 0.03, 3))
  for (let r = 0; r <= CASE.rows; r++) { const y = CASE.base + r * CASE.pitch + 0.04; g.add(board(W - S * 2, 0.12, D - 0.06, M.wood, 0, y, z + 0.02, r + 7), board(W - S * 2, 0.16, 0.05, M.wood, 0, y - 0.01, 0.015, r + 11)) }
  for (let r = 0; r < CASE.rows; r++) g.add(Object.assign(mesh(new THREE.PlaneGeometry(W - S * 2, CASE.pitch - 0.12), M.ao, 0, shelfY(r) + CASE.pitch / 2 - 0.06, -D + 0.07, false), { renderOrder: 1 }))
  for (let r = 0; r < CASE.rows; r++) g.add(Object.assign(mesh(new THREE.PlaneGeometry(W - S * 2, D - 0.12).rotateX(-Math.PI / 2), M.under, 0, shelfY(r) + 0.003, z, false), { renderOrder: 1 }))
  g.add(Object.assign(mesh(new THREE.PlaneGeometry(W + 0.5, 0.9).rotateX(-Math.PI / 2), M.under, 0, 0.02, 0.42, false), { renderOrder: 1 }))
  // cornice and plinth
  g.add(board(W + 0.34, 0.16, D + 0.26, M.wood, 0, H + 0.04, z + 0.05, 14), board(W + 0.18, 0.12, D + 0.14, M.wood, 0, H - 0.09, z + 0.04, 15), board(W + 0.12, 0.34, D + 0.1, M.wood, 0, 0.17, z + 0.04, 16))
  if (T.lights !== 'none') { // a string of lights along the front
    const n = 34, bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.062, 14, 10), M.bulb, n), o = new THREE.Object3D(), c = new THREE.Color(), pts = []
    const line = x => { const u = ((x + W / 2) / W * 6) % 1; return H - 0.02 - Math.sin(u * Math.PI) * 0.3 }
    for (let i = 0; i <= 120; i++) { const x = -W / 2 + i * W / 120; pts.push(new THREE.Vector3(x, line(x), 0.17)) }
    for (let i = 0; i < n; i++) { const x = -W / 2 + (i + 0.5) * W / n; o.position.set(x, line(x) - 0.075, 0.19); o.scale.set(1, 1.35, 1); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, c.set(T.lights === 'warm' ? '#ffcf7d' : ['#ff6a5a', '#ffd257', '#6fd58a', '#66b8ff', '#d58bff'][i % 5])) }
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.011, 5), M.dark, 0, 0, 0, false), bulbs)
  }
  // things on top
  const r = rng(seed * 31 + 7), top = H + 0.12
  const p = plant(M, r, 1.35); p.position.set(-W / 2 + 0.9, top, -0.5); g.add(p)
  const gl = globe(M); gl.scale.setScalar(1.15); gl.position.set(W / 2 - 1.1, top, -0.5); gl.rotation.y = -0.4; g.add(gl)
  const st = stack(M, r); st.position.set(W / 2 - 2.6, top, -0.52); g.add(st)
  return g
}

// ---- the room ----------------------------------------------------------------------

export function room(T, M, cases) {
  const g = new THREE.Group(), left = -CASE.gap * 0.95, right = (cases - 1) * CASE.gap + CASE.gap * 0.95, len = right - left, cx = (left + right) / 2, H = 10.6, back = -CASE.depth - 0.34
  M.wall.map.repeat.set(len / 1.7, (H - 2.3) / 1.7); M.floor.map.repeat.set(len / 9, 1.9)
  g.add(mesh(new THREE.PlaneGeometry(len, H - 2.3), M.wall, cx, 2.3 + (H - 2.3) / 2, back, false))
  const fl = mesh(new THREE.PlaneGeometry(len, 16).rotateX(-Math.PI / 2), M.floor, cx, 0, back + 8, false); g.add(fl)
  g.add(box(len, 0.4, 0.3, M.trim, cx, H - 0.1, back + 0.12, false), box(len, 0.12, 0.42, M.trim, cx, H - 0.36, back + 0.16, false))
  // panelling
  g.add(box(len, 2.3, 0.05, M.trim, cx, 1.15, back, false), box(len, 0.13, 0.16, M.trim, cx, 2.33, back + 0.06), box(len, 0.36, 0.13, M.trim, cx, 0.18, back + 0.05))
  for (let x = left + 0.9; x < right; x += 1.7) g.add(box(1.34, 0.045, 0.06, M.trim, x, 2.02, back + 0.05), box(1.34, 0.045, 0.06, M.trim, x, 0.6, back + 0.05), box(0.045, 1.42, 0.06, M.trim, x - 0.67, 1.31, back + 0.05), box(0.045, 1.42, 0.06, M.trim, x + 0.67, 1.31, back + 0.05))
  if (T.rugKind !== 'none') for (let c = 0; c < cases; c++) { const r = mesh(new THREE.PlaneGeometry(13.4, 4.1).rotateX(-Math.PI / 2), M.rug, c * CASE.gap, 0.012, 3.1, false); g.add(r) }
  for (let c = 0; c <= cases; c++) {
    const x = (c - 0.5) * CASE.gap
    if (c % 2 === 0) window_(g, M, x + (c ? 0 : 0.45), back); else corner(g, M, x, back, c)
    if (c === cases && c % 2 === 0) lamp(g, M, x - 0.1, 0.4)
  }
  return g
}
function window_(g, M, x, back) {
  const w = 2.2, h = 4, y = 5.7
  g.add(mesh(new THREE.PlaneGeometry(w, h), M.sky, x, y, back + 0.015, false))
  for (const [a, b, c, d] of [[w + 0.36, 0.18, 0, h / 2 + 0.09], [w + 0.6, 0.2, 0, -h / 2 - 0.1], [0.18, h, -w / 2 - 0.09, 0], [0.18, h, w / 2 + 0.09, 0]]) g.add(box(a, b, 0.24, M.trim, x + c, y + d, back + 0.1))
  g.add(box(0.07, h, 0.08, M.trim, x, y, back + 0.06), box(w, 0.07, 0.08, M.trim, x, y + 0.5, back + 0.06), box(w + 0.7, 0.08, 0.42, M.trim, x, y - h / 2 - 0.2, back + 0.2))
  for (const s of [-1, 1]) {
    const c = new THREE.PlaneGeometry(1, h + 1.25, 46, 6), p = c.attributes.position
    for (let i = 0; i < p.count; i++) { const v = p.getY(i) / (h + 1.25), tie = 1 - 0.34 * Math.exp(-((v + 0.17) ** 2) * 40); p.setZ(i, Math.sin(p.getX(i) * 34) * 0.075); p.setX(i, (p.getX(i) + s * 0.5) * tie - s * 0.5) }
    c.computeVertexNormals(); g.add(mesh(c, M.curtain, x + s * (w / 2 + 0.42), y - 0.18, back + 0.36))
  }
  g.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, w + 2.3, 16).rotateZ(Math.PI / 2), M.brass, x, y + h / 2 + 0.5, back + 0.36)); for (const s of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.1, 20, 14), M.brass, x + s * (w / 2 + 1.16), y + h / 2 + 0.5, back + 0.36))
  const p = plant(M, rng(5), 0.95); p.position.set(x + 0.55, y - h / 2 - 0.16, back + 0.3); g.add(p)
  const seat = new THREE.Group() // a low chest under the window
  seat.add(board(2.7, 1.0, 0.95, M.wood, 0, 0.55, 0, 2), board(2.86, 0.1, 1.06, M.wood, 0, 1.1, 0, 6), box(0.36, 0.22, 0.04, M.brass, 0, 0.86, 0.49)); seat.position.set(x, 0, back + 0.65); g.add(seat)
  const c = M.book.clone(); c.color.set(M.rug.map ? '#c98f5a' : '#fff'); g.add(round(1.25, 0.28, 0.8, 0.13, c, x - 0.5, 1.29, back + 0.66))
}
function lamp(g, M, x, z) {
  g.add(mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.09, 36), M.brass, x, 0.05, z), mesh(new THREE.CylinderGeometry(0.035, 0.035, 5, 16), M.brass, x, 2.5, z))
  const s = mesh(new THREE.CylinderGeometry(0.46, 0.84, 1.05, 40, 1, true), M.shade, x, 5.3, z, false); s.receiveShadow = false; g.add(s)
}
function corner(g, M, x, back, n) {
  lamp(g, M, x + 0.75, 0.35)
  const p = plant(M, rng(n + 40), 2.6); p.position.set(x - 1.05, 0, back + 0.9); g.add(p)
  for (const [dx, y, k, s] of [[-0.55, 6.5, 1.45, 3], [0.7, 4.75, 1.1, 8], [-0.75, 4.5, 0.85, 5]]) { const f = frame(M, () => 0.5); f.children[0].rotation.x = 0; f.scale.setScalar(k); f.position.set(x + dx, y - 0.45 * k, back + 0.06); g.add(f) }
}
