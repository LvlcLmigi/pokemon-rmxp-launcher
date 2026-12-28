// The parts a player presses: D-pads, sticks and button sets, each in several styles.
// Every maker returns { group, move } where move is the part that tips when it is used.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { canvas, texture } from './paint.js'

export const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
export const std = o => new THREE.MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.35, envMapIntensity: 0.7, ...o })
const disc = (r, h, m, z = 0, r2 = r, n = 44) => mesh(new THREE.CylinderGeometry(r, r2, h, n).rotateX(Math.PI / 2), m, 0, 0, z)
const tone = (c, k) => new THREE.Color(c).multiplyScalar(k)
const bright = c => { const q = new THREE.Color(c); return q.r * 0.35 + q.g * 0.5 + q.b * 0.15 }
const cut = (shape, depth, bevel) => { const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 20 }); g.translate(0, 0, -depth / 2 + bevel); return g }
const poly = pts => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y)); s.closePath(); return s }
const DIRS = [[0, 1, 0], [1, 0, -Math.PI / 2], [0, -1, Math.PI], [-1, 0, Math.PI / 2]]
const arrow = (m, s = 0.022) => new THREE.Mesh(new THREE.ShapeGeometry(poly([[-s, -s * 0.7], [s, -s * 0.7], [0, s]])), m)
const ink = c => new THREE.MeshBasicMaterial({ color: bright(c) > 0.42 ? '#2a2c33' : '#c9ccd6', transparent: true, opacity: 0.75 })

// ---- D-pads: all fit a circle about 0.45 across ------------------------------------------

export const PADS = {
  cross: { name: 'Classic cross' }, plus: { name: 'Super wide cross' }, split: { name: 'Switch' }, wedge: { name: 'PS1' }, wedgeplate: { name: 'PS2' }, plates: { name: 'PS5' }, cube: { name: 'GameCube' }, dish: { name: 'Xbox' }, disc: { name: 'Round disc' }, arrows: { name: 'Arrow keys' }, none: { name: 'None' }
}
const home = (w, h, tip) => poly([[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2 + tip], [0, -h / 2], [-w / 2, -h / 2 + tip]]) // a pad that points at the middle
export function dpad(style, color, deep) {
  const group = new THREE.Group(), move = new THREE.Group(), key = std({ color, roughness: 0.45 }), mark = ink(color); move.position.z = 0.029; group.add(move)
  const cross = (w, l, h) => move.add(mesh(new RoundedBoxGeometry(w, l, h, 3, 0.018), key), mesh(new RoundedBoxGeometry(l, w, h, 3, 0.018), key))
  const four = (r, fn) => { for (const [x, y, a] of DIRS) { const o = new THREE.Group(); o.position.set(x * r, y * r, 0); o.rotation.z = a; fn(o); move.add(o) } }
  if (style === 'split') { four(0.122, o => { const a = arrow(mark, 0.02); a.position.z = 0.0215; o.add(disc(0.066, 0.02, deep, -0.028), disc(0.057, 0.042, key), a) }); return { group, move, r: 0.2 } }
  if (style === 'wedge' || style === 'wedgeplate') {
    group.add(disc(0.226, 0.02, deep))
    if (style === 'wedgeplate') { const p = std({ color: tone(color, 0.62), roughness: 0.6 }); move.add(mesh(new RoundedBoxGeometry(0.17, 0.4, 0.03, 2, 0.012), p, 0, 0, -0.012), mesh(new RoundedBoxGeometry(0.4, 0.17, 0.03, 2, 0.012), p, 0, 0, -0.012)) }
    four(0.122, o => { const a = arrow(mark, 0.02); a.position.set(0, 0.022, style === 'wedge' ? 0.0265 : 0.0335); o.add(mesh(cut(home(0.118, 0.142, 0.052), style === 'wedge' ? 0.052 : 0.066, 0.012), key), a) }); return { group, move, r: 0.226 }
  }
  if (style === 'plates') { // wide, smooth and set apart
    const glass = std({ color, roughness: 0.12, clearcoat: 1 })
    four(0.13, o => { const s = new THREE.Shape(); s.moveTo(-0.075, 0.085); s.quadraticCurveTo(0, 0.112, 0.075, 0.085); s.lineTo(0.07, 0.0); s.quadraticCurveTo(0.06, -0.03, 0, -0.082); s.quadraticCurveTo(-0.06, -0.03, -0.07, 0); s.closePath(); const a = arrow(mark, 0.018); a.position.set(0, 0.045, 0.0265); o.add(mesh(cut(s, 0.05, 0.014), glass), a) }); return { group, move, r: 0.235 }
  }
  if (style === 'cube') { // small and grey in a wide ring
    group.add(disc(0.226, 0.026, std({ color: tone(color, 0.7) })), disc(0.176, 0.03, deep)); cross(0.088, 0.27, 0.07); four(0.095, o => { const a = arrow(mark, 0.022); a.position.z = 0.0362; o.add(a) }); move.add(mesh(new THREE.SphereGeometry(0.036, 18, 10), deep, 0, 0, 0.012)); return { group, move, r: 0.226 }
  }
  if (style === 'dish') { group.add(disc(0.226, 0.02, deep)); const p = [[0, 0.008], [0.14, 0.016], [0.2, 0.034], [0.212, 0.03], [0.212, 0]].map(a => new THREE.Vector2(...a)), m = mesh(new THREE.LatheGeometry(p, 48).rotateX(Math.PI / 2), std({ color: tone(color, 0.8), roughness: 0.2, metalness: 0.35 })); m.position.z = -0.006; move.add(m); cross(0.1, 0.37, 0.058); return { group, move, r: 0.226 } }
  if (style === 'disc') { group.add(disc(0.226, 0.02, deep)); const p = [[0, 0.03], [0.08, 0.026], [0.17, 0.044], [0.198, 0.03], [0.2, 0]].map(a => new THREE.Vector2(...a)); move.add(mesh(new THREE.LatheGeometry(p, 48).rotateX(Math.PI / 2), key)); four(0.142, o => { const a = arrow(mark, 0.024); a.position.z = 0.046; o.add(a) }); return { group, move, r: 0.226 } }
  if (style === 'arrows') { four(0.128, o => { const s = new THREE.Shape(); s.moveTo(0, 0.09); s.quadraticCurveTo(0.012, 0.09, 0.02, 0.078); s.lineTo(0.082, -0.03); s.quadraticCurveTo(0.09, -0.055, 0.062, -0.058); s.lineTo(-0.062, -0.058); s.quadraticCurveTo(-0.09, -0.055, -0.082, -0.03); s.lineTo(-0.02, 0.078); s.quadraticCurveTo(-0.012, 0.09, 0, 0.09); o.add(mesh(cut(s, 0.056, 0.014), key)) }); return { group, move, r: 0.215 } }
  group.add(disc(0.226, 0.02, deep))
  if (style === 'plus') { cross(0.142, 0.4, 0.07); four(0.13, o => { const a = arrow(mark, 0.026); a.position.z = 0.0362; o.add(a) }) } else { cross(0.115, 0.36, 0.08); move.add(mesh(new THREE.SphereGeometry(0.06, 20, 12), deep)) }
  return { group, move, r: 0.226 }
}

// ---- sticks: all fit a circle about 0.36 across -------------------------------------------

export const STICKS = {
  none: { name: 'None' }, switch: { name: 'Switch' }, ps2: { name: 'PS1 and PS2' }, ps5: { name: 'PS5' }, xbox: { name: 'Xbox' }, cube: { name: 'GameCube' }, cstick: { name: 'C-stick' }, n64: { name: 'N64' }, slide: { name: '3DS circle pad' }, nub: { name: 'PSP nub' }, arcade: { name: 'Arcade ball' }
}
const lathe = (pts, m, z = 0, n = 48) => { const o = mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n).rotateX(Math.PI / 2), m); o.position.z = z; return o }
const octagon = (r, m, z) => { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2); const o = new THREE.Path(); for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; o[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86) } o.closePath(); s.holes.push(o); return mesh(new THREE.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: false, curveSegments: 40 }), m, 0, 0, z) }
export function stick(style, color, deep) {
  const group = new THREE.Group(), move = new THREE.Group(), rubber = std({ color, roughness: 0.72, clearcoat: 0.08 }), low = std({ color: tone(color, 0.55), roughness: 0.8, clearcoat: 0 }), post = std({ color: tone(color, 0.7), roughness: 0.5 })
  group.add(move)
  const well = (r = 0.18) => group.add(disc(r, 0.02, deep)), rings = (list, z, m = low) => { for (const r of list) move.add(mesh(new THREE.TorusGeometry(r, 0.0055, 8, 44), m, 0, 0, z)) }
  if (style === 'cstick') { group.add(octagon(0.16, std({ color: tone(color, 0.62) }), 0)); group.add(disc(0.14, 0.014, deep)); move.add(disc(0.028, 0.1, post, 0.05, 0.045), lathe([[0, 0.028], [0.05, 0.024], [0.076, 0.008], [0.076, -0.012], [0, -0.014]], rubber, 0.106)); rings([0.032, 0.054], 0.131); return { group, move, r: 0.16, tip: 0.16 } }
  if (style === 'cube') { group.add(octagon(0.182, std({ color: tone(color, 0.6) }), 0)); group.add(disc(0.16, 0.014, deep)); move.add(disc(0.04, 0.1, post, 0.05, 0.075), lathe([[0, 0.0], [0.1, 0.004], [0.122, 0.018], [0.134, 0.012], [0.134, -0.016], [0, -0.018]], rubber, 0.108)); rings([0.038, 0.064, 0.09], 0.112); return { group, move, r: 0.182, tip: 0.16 } }
  if (style === 'n64') { group.add(octagon(0.182, std({ color: tone(color, 0.8) }), 0)); group.add(disc(0.16, 0.014, deep)); move.add(disc(0.03, 0.15, post, 0.075, 0.05), lathe([[0, 0.006], [0.03, 0.004], [0.036, 0.016], [0.086, 0.01], [0.1, 0.0], [0.098, -0.02], [0, -0.022]], rubber, 0.158)); rings([0.055, 0.074], 0.171); return { group, move, r: 0.182, tip: 0.2 } }
  if (style === 'slide') { well(0.19); move.add(lathe([[0, 0.0], [0.09, 0.004], [0.12, 0.018], [0.135, 0.014], [0.138, -0.01], [0, -0.012]], rubber, 0.034)); rings([0.108], 0.052); return { group, move, r: 0.19, tip: 0.05, slide: true } }
  if (style === 'nub') { group.add(disc(0.13, 0.016, deep)); move.add(lathe([[0, 0.014], [0.07, 0.01], [0.094, 0], [0.094, -0.014], [0, -0.014]], rubber, 0.026)); for (let i = 0; i < 19; i++) { const q = i ? (i < 7 ? 0.028 : 0.056) : 0, a = i < 7 ? i * Math.PI / 3 : i * Math.PI / 6; move.add(mesh(new THREE.SphereGeometry(0.0065, 8, 6), low, Math.cos(a) * q, Math.sin(a) * q, 0.039)) } return { group, move, r: 0.13, tip: 0.04, slide: true } }
  if (style === 'arcade') { group.add(disc(0.14, 0.02, deep), disc(0.1, 0.03, std({ color: '#1c1d22', roughness: 0.4 }), 0.01)); move.add(disc(0.02, 0.2, std({ color: '#c9ccd3', metalness: 0.95, roughness: 0.2 }), 0.1), mesh(new THREE.SphereGeometry(0.085, 32, 20), std({ color, roughness: 0.12, clearcoat: 1 }), 0, 0, 0.235)); return { group, move, r: 0.15, tip: 0.3 } }
  well()
  if (style === 'ps2') { move.add(disc(0.05, 0.08, post, 0.04, 0.09), lathe([[0, 0.034], [0.05, 0.031], [0.1, 0.018], [0.122, 0], [0.122, -0.018], [0, -0.02]], rubber, 0.092)); for (let i = 0; i < 30; i++) { const a = i * Math.PI / 15; move.add(mesh(new THREE.BoxGeometry(0.006, 0.008, 0.026), low, Math.cos(a) * 0.122, Math.sin(a) * 0.122, 0.086)) } return { group, move, r: 0.18, tip: 0.13 } }
  if (style === 'ps5') { const grip = std({ color: tone(color, 1.5), roughness: 0.9, clearcoat: 0 }); move.add(disc(0.048, 0.08, post, 0.04, 0.1), lathe([[0, 0.004], [0.06, 0.007], [0.09, 0.02], [0.112, 0.024], [0.126, 0.012], [0.126, -0.016], [0, -0.018]], rubber, 0.094), mesh(new THREE.TorusGeometry(0.114, 0.0105, 10, 60), grip, 0, 0, 0.112)); return { group, move, r: 0.18, tip: 0.12 } }
  if (style === 'xbox') { move.add(disc(0.05, 0.08, post, 0.04, 0.09), lathe([[0, 0.003], [0.055, 0.006], [0.085, 0.02], [0.112, 0.022], [0.124, 0.01], [0.124, -0.016], [0, -0.018]], rubber, 0.094)); for (let i = 0; i < 40; i++) { const a = i * Math.PI / 20; move.add(mesh(new THREE.BoxGeometry(0.014, 0.0055, 0.007), low, Math.cos(a) * 0.111, Math.sin(a) * 0.111, 0.1165).rotateZ(a)) } return { group, move, r: 0.18, tip: 0.12 } }
  move.add(disc(0.055, 0.08, post, 0.04, 0.075), lathe([[0, 0.002], [0.07, 0.005], [0.09, 0.015], [0.108, 0.014], [0.114, 0.004], [0.114, -0.014], [0, -0.016]], rubber, 0.09)) // switch
  for (const [x, y] of DIRS) move.add(mesh(new THREE.SphereGeometry(0.0085, 8, 6), low, x * 0.099, y * 0.099, 0.104))
  return { group, move, r: 0.18, tip: 0.11 }
}

// ---- the button sets -------------------------------------------------------------------
// Where each button sits (x, y, size) when a button is 0.176 across, for each number of buttons.

export const SETS = {
  1: { a: [0, 0, 1.3] }, 2: { a: [0.095, 0.09, 1], b: [-0.095, -0.09, 1] }, 3: { a: [0.17, 0.09, 1], b: [-0.015, 0.02, 1], c: [-0.17, -0.09, 1] },
  4: { x: [0, 0.165, 0.92], a: [0.165, 0, 0.92], b: [0, -0.165, 0.92], y: [-0.165, 0, 0.92] },
  6: { x: [-0.2, 0.05, 0.86], y: [-0.02, 0.105, 0.86], z: [0.16, 0.16, 0.86], a: [-0.16, -0.14, 0.92], b: [0.02, -0.085, 0.92], c: [0.2, -0.03, 0.92] }
}
export const FACES = { diamond: { name: 'Diamond' }, cube: { name: 'GameCube' }, n64: { name: 'N64' }, row: { name: 'In a row' } }
const OTHER = {
  cube: { a: [0, 0, 1.45], b: [-0.2, -0.13, 0.86], x: [0.215, 0.035, 0.86, 'bean', -1.4], y: [-0.03, 0.215, 0.86, 'bean', 0.12], c: [0.21, 0.23, 0.7], z: [-0.21, 0.18, 0.7] },
  n64: { a: [-0.05, -0.17, 1.05], b: [-0.2, -0.02, 1.05], x: [0.12, 0.2, 0.66], y: [0.0, 0.1, 0.66], c: [0.24, 0.1, 0.66], z: [0.12, 0, 0.66] },
  row: null
}
export function setOf(count, face) {
  const n = SETS[count] ? Number(count) : 2, keys = Object.keys(SETS[n])
  if (face === 'row' && n > 1) return Object.fromEntries(keys.map((k, i) => { const cols = n > 3 ? n / 2 : n, r = n > 3 ? (i < cols ? 0 : 1) : 0; return [k, [(i % cols - (cols - 1) / 2) * 0.19, n > 3 ? 0.095 - r * 0.19 : 0, 0.95]] }))
  const o = OTHER[face]
  return o && n > 1 ? Object.fromEntries(keys.map(k => [k, o[k]])) : SETS[n]
}
export const spanOf = set => { let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const [x, y, k] of Object.values(set)) { const r = 0.106 * k; x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r) } return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 } }

// What is printed on a button. The four symbols are drawn, so they look the same with every font.
export function label(word, color, font) {
  return texture(canvas(96, 96, g => {
    const light = bright(color) > 0.5; g.fillStyle = g.strokeStyle = light ? '#1c1d22d0' : '#ffffffd8'; g.lineWidth = 7; g.lineJoin = 'round'; g.lineCap = 'round'
    g.beginPath()
    if (word === '△') { g.moveTo(48, 24); g.lineTo(74, 68); g.lineTo(22, 68); g.closePath(); return g.stroke() }
    if (word === '○') { g.arc(48, 48, 24, 0, 7); return g.stroke() }
    if (word === '□') { g.rect(27, 27, 42, 42); return g.stroke() }
    if (word === '✕') { g.moveTo(28, 28); g.lineTo(68, 68); g.moveTo(68, 28); g.lineTo(28, 68); return g.stroke() }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${[...word].length > 1 ? 40 : 66}px ${font}`; g.fillText(word, 48, 52, 88)
  }))
}
export const bean = () => { // a kidney: a piece of a ring with round ends, its middle at 0, 0
  const s = new THREE.Shape(), R = 1.05, t = 0.33, a = 0.62, end = q => [Math.cos(q) * R, Math.sin(q) * R - R], p = Math.PI / 2
  s.absarc(0, -R, R + t, p - a, p + a, false); s.absarc(...end(p + a), t, p + a, p + a + Math.PI, false); s.absarc(0, -R, R - t, p + a, p - a, true); s.absarc(...end(p - a), t, p - a - Math.PI, p - a, false); s.closePath(); return s
}

// Puts the parts of one side under or beside each other in the space there is.
// zone: { x, y, w, h }. parts: [{ w, h }]. Returns { x, y, s } for each.
export function stackUp(zone, parts) {
  const tall = zone.h >= zone.w, gap = 0.07, len = parts.reduce((n, p) => n + (tall ? p.h : p.w), 0), wide = Math.max(...parts.map(p => (tall ? p.w : p.h)))
  const s = Math.min(1.2, (tall ? zone.w : zone.h) / wide, ((tall ? zone.h : zone.w) - gap * (parts.length - 1)) / len), free = (tall ? zone.h : zone.w) - len * s, step = free / (parts.length + 1)
  let at = (tall ? zone.h : -zone.w) / 2
  return parts.map(p => {
    if (tall) { const y = at - step - p.h * s / 2; at -= step + p.h * s; return { x: zone.x, y: zone.y + y, s } }
    const x = at + step + p.w * s / 2; at += step + p.w * s; return { x: zone.x + x, y: zone.y, s }
  })
}
