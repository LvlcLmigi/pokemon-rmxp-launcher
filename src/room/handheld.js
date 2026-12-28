// The handhelds, in every shape and skin, the cartridges and discs, and a box that can be opened.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { BOX } from './furniture.js'
import { canvas, texture, rng } from './paint.js'
import { mesh, std, dpad, stick, setOf, spanOf, label, bean, stackUp, PADS, STICKS, FACES } from './controls.js'
export { PADS, STICKS, FACES }

const Z = 0.1735 // how far the screen stands out from the middle of the body
const rounded = (w, h, r, cx = 0, cy = 0) => { // r: one radius, or one for each corner from the top left, clockwise
  const [a, b, c, d] = Array.isArray(r) ? r : [r, r, r, r], s = new THREE.Shape(), x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2
  s.moveTo(x0 + d, y0); s.lineTo(x1 - c, y0); s.absarc(x1 - c, y0 + c, c, -Math.PI / 2, 0); s.lineTo(x1, y1 - b); s.absarc(x1 - b, y1 - b, b, 0, Math.PI / 2)
  s.lineTo(x0 + a, y1); s.absarc(x0 + a, y1 - a, a, Math.PI / 2, Math.PI); s.lineTo(x0, y0 + d); s.absarc(x0 + d, y0 + d, d, Math.PI, Math.PI * 1.5); return s
}
const slab = (shape, depth, bevel) => { const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 28 }); g.translate(0, 0, -depth / 2 + bevel); const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getY(i)); return g }
const fitIn = (w, h, aspect) => (w / h > aspect ? [h * aspect, h] : [w, w / aspect])
const dark = (c, k) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString()

// ---- what is printed on the shell --------------------------------------------------

export const PATTERNS = {
  none: null,
  stripes(g, w, h, u) { g.save(); g.translate(w / 2, h / 2); g.rotate(-0.6); for (let x = -w * 1.5; x < w * 1.5; x += u * 1.7) g.fillRect(x, -w * 2, u * 0.75, w * 4); g.restore() },
  dots(g, w, h, u) { for (let r = 0, y = 0; y < h + u; y += u * 0.95, r++) for (let x = r % 2 ? u * 0.55 : 0; x < w + u; x += u * 1.1) { g.beginPath(); g.arc(x, y, u * 0.27, 0, 7); g.fill() } },
  checks(g, w, h, u) { for (let r = 0; r * u < h; r++) for (let c = r % 2; c * u < w; c += 2) g.fillRect(c * u, r * u, u, u) },
  waves(g, w, h, u) { g.lineWidth = u * 0.3; for (let y = 0; y < h + u; y += u * 1.05) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / u * 1.7) * u * 0.3); g.stroke() } },
  bolts(g, w, h, u) { for (let r = 0, y = 0; y < h + u * 2; y += u * 1.9, r++) for (let x = r % 2 ? u : 0; x < w + u; x += u * 2) { g.beginPath(); for (const [a, b] of [[0.1, -0.7], [-0.42, 0.12], [-0.05, 0.12], [-0.22, 0.75], [0.42, -0.14], [0.06, -0.14], [0.36, -0.7]]) g.lineTo(x + a * u, y + b * u); g.fill() } },
  balls(g, w, h, u) { g.lineWidth = u * 0.13; for (let r = 0, y = 0; y < h + u; y += u * 1.5, r++) for (let x = r % 2 ? u * 0.95 : 0; x < w + u; x += u * 1.9) { g.beginPath(); g.arc(x, y, u * 0.5, 0, 7); g.stroke(); g.beginPath(); g.moveTo(x - u * 0.5, y); g.lineTo(x - u * 0.18, y); g.moveTo(x + u * 0.18, y); g.lineTo(x + u * 0.5, y); g.stroke(); g.beginPath(); g.arc(x, y, u * 0.17, 0, 7); g.stroke() } },
  camo(g, w, h, u) { const r = rng(41); for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h; g.globalAlpha = i % 3 ? 0.9 : 0.45; g.beginPath(); for (let k = 0; k < 6; k++) g.ellipse(x + (r() - 0.5) * u * 1.7, y + (r() - 0.5) * u, u * (0.3 + r() * 0.5), u * (0.2 + r() * 0.35), r() * 3, 0, 7); g.fill() } },
  leaves(g, w, h, u) { const r = rng(12); for (let i = 0; i < 80; i++) { g.save(); g.translate(r() * w, r() * h); g.rotate(r() * 7); g.beginPath(); g.ellipse(0, 0, u * 0.5, u * 0.18, 0, 0, 7); g.fill(); g.restore() } },
  galaxy(g, w, h, u) { const r = rng(77), c = g.fillStyle; for (let i = 0; i < 9; i++) { const x = r() * w, y = r() * h, q = u * (2 + r() * 3), l = g.createRadialGradient(x, y, 0, x, y, q); l.addColorStop(0, c + '90'); l.addColorStop(1, c + '00'); g.fillStyle = l; g.fillRect(0, 0, w, h) } for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; const q = r() ** 5 * 6 + 1.1; g.beginPath(); g.arc(r() * w, r() * h, q, 0, 7); g.fill() } },
  fade(g, w, h) { const l = g.createLinearGradient(0, 0, w * 0.35, h), c = g.fillStyle; l.addColorStop(0.1, c + '00'); l.addColorStop(0.95, c); g.fillStyle = l; g.fillRect(0, 0, w, h) },
  split(g, w, h) { g.beginPath(); g.moveTo(w * 0.56, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w * 0.44, h); g.fill() }
}
function wrap(skin, w, h, picture) { // one sheet that covers the whole front
  const W = w > h ? 1536 : Math.round(1536 * w / h), H = Math.round(W * h / w)
  return canvas(W, H, g => {
    g.fillStyle = skin.shell; g.fillRect(0, 0, W, H)
    g.fillStyle = g.strokeStyle = skin.second; g.save(); PATTERNS[skin.pattern]?.(g, W, H, Math.max(W, H) / 22); g.restore()
    if (picture) { const k = Math.max(W / picture.width, H / picture.height), a = picture.width * k, b = picture.height * k; g.imageSmoothingEnabled = picture.width > 400; g.drawImage(picture, (W - a) / 2, (H - b) / 2, a, b) }
  })
}
const FINISH = { gloss: {}, matte: { roughness: 0.85, clearcoat: 0 }, metal: { metalness: 0.78, roughness: 0.3, envMapIntensity: 1.5 }, clear: { transparent: true, opacity: 0.5, roughness: 0.12, clearcoat: 1, depthWrite: false } }

// The outline of a button, about 1 across.
const POINTS = (n, r0, r1, turn = Math.PI / 2) => { const s = new THREE.Shape(); for (let i = 0; i < n * 2; i++) { const a = turn + i * Math.PI / n, r = i % 2 ? r1 : r0; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r) } s.closePath(); return s }
const BUTTONS = {
  round: () => { const s = new THREE.Shape(); s.absarc(0, 0, 0.5, 0, Math.PI * 2); return s },
  square: () => rounded(0.9, 0.9, 0.2),
  diamond: () => { const s = new THREE.Shape(); s.moveTo(0, 0.58); s.lineTo(0.58, 0); s.lineTo(0, -0.58); s.lineTo(-0.58, 0); s.closePath(); return s },
  star: () => POINTS(5, 0.62, 0.33),
  hexagon: () => POINTS(3, 0.55, 0.55),
  heart: () => { const s = new THREE.Shape(); s.moveTo(0, -0.52); s.bezierCurveTo(-0.95, 0.12, -0.42, 0.78, 0, 0.3); s.bezierCurveTo(0.42, 0.78, 0.95, 0.12, 0, -0.52); return s }
}

// ---- the shapes --------------------------------------------------------------------
// Each says where its body, lens and screen are, and where the controls go. Units are the room's.

const wing = (W, H) => { // the launcher's own: a slab that swells where the hands go
  const s = new THREE.Shape()
  s.moveTo(-W / 2 + 0.5, H / 2); s.lineTo(W / 2 - 0.5, H / 2); s.bezierCurveTo(W / 2 - 0.12, H / 2, W / 2, H / 2 - 0.2, W / 2, 0.14); s.bezierCurveTo(W / 2 + 0.02, -H / 2 + 0.22, W / 2 - 0.2, -H / 2 - 0.02, W / 2 - 0.55, -H / 2)
  s.bezierCurveTo(0.7, -H / 2 + 0.05, -0.7, -H / 2 + 0.05, -W / 2 + 0.55, -H / 2); s.bezierCurveTo(-W / 2 + 0.2, -H / 2 - 0.02, -W / 2 - 0.02, -H / 2 + 0.22, -W / 2, 0.14); s.bezierCurveTo(-W / 2, H / 2 - 0.2, -W / 2 + 0.12, H / 2, -W / 2 + 0.5, H / 2); return s
}
const advance = (W, H) => { // wide, with shoulders that arch over the screen
  const s = new THREE.Shape(), w = W / 2, h = H / 2
  s.moveTo(-w + 0.62, h - 0.1); s.bezierCurveTo(-0.9, h + 0.03, 0.9, h + 0.03, w - 0.62, h - 0.1); s.bezierCurveTo(w - 0.2, h - 0.14, w, h - 0.42, w, 0.05); s.bezierCurveTo(w, -h + 0.4, w - 0.12, -h + 0.02, w - 0.62, -h)
  s.bezierCurveTo(1, -h - 0.02, 0.9, -h + 0.1, 0.55, -h + 0.1); s.lineTo(-0.55, -h + 0.1); s.bezierCurveTo(-0.9, -h + 0.1, -1, -h - 0.02, -w + 0.62, -h); s.bezierCurveTo(-w + 0.12, -h + 0.02, -w, -h + 0.4, -w, 0.05); s.bezierCurveTo(-w, h - 0.42, -w + 0.2, h - 0.14, -w + 0.62, h - 0.1); return s
}
const grips = (W, H) => { // two handles to hold, like a home console's controller
  const s = new THREE.Shape(), w = W / 2, h = H / 2
  s.moveTo(-w + 0.75, h - 0.08); s.bezierCurveTo(-1, h + 0.02, 1, h + 0.02, w - 0.75, h - 0.08); s.bezierCurveTo(w - 0.28, h - 0.1, w - 0.12, h - 0.45, w - 0.06, 0.1); s.bezierCurveTo(w + 0.03, -h + 0.5, w - 0.04, -h, w - 0.36, -h)
  s.bezierCurveTo(w - 0.7, -h, w - 0.82, -h + 0.26, w - 1.02, -h + 0.32); s.bezierCurveTo(0.8, -h + 0.2, -0.8, -h + 0.2, -w + 1.02, -h + 0.32); s.bezierCurveTo(-w + 0.82, -h + 0.26, -w + 0.7, -h, -w + 0.36, -h)
  s.bezierCurveTo(-w + 0.04, -h, -w - 0.03, -h + 0.5, -w + 0.06, 0.1); s.bezierCurveTo(-w + 0.12, h - 0.45, -w + 0.28, h - 0.1, -w + 0.75, h - 0.08); return s
}
export const SHAPES = {
  classic: { name: 'Classic wing', w: 3.12, h: 1.78, body: [wing(3.12, 1.78)], lens: [[0, 0, 2.1, 1.58, 0.13]], screen: [0, 0, 1.84, 1.38], logo: [0, -0.74, 0.86, 0.06], pad: [-1.3, 0.2, 1], ab: { a: [1.39, 0.27], b: [1.2, 0.09] }, pills: [[-1.25, -0.28], [-1.25, -0.42]], grille: [1.18, -0.4, 5], led: [-1.3, 0.6], zones: [[-1.285, 0.02, 0.43, 1.2], [1.285, 0.02, 0.43, 1.2]], low: [[-0.62, -0.735], [0.62, -0.735]], shoulders: [1.08, 0.885, 0.62] },
  advance: { name: 'Advance', w: 3.3, h: 1.86, body: [advance(3.3, 1.86)], lens: [[0, 0.06, 2.02, 1.5, [0.22, 0.22, 0.34, 0.34]]], screen: [0, 0.11, 1.8, 1.24], logo: [0, -0.61, 0.95, 0.075], pad: [-1.34, 0.22, 1], ab: { a: [1.45, 0.29], b: [1.23, 0.14] }, pills: [[-1.24, -0.3], [-1.24, -0.45]], grille: [1.2, -0.42, 6], led: [1.44, 0.58], zones: [[-1.33, -0.06, 0.52, 1.32], [1.33, -0.06, 0.52, 1.32]], low: [[-0.72, -0.61], [0.72, -0.61]], shoulders: [1.0, 0.815, 0.6] },
  flip: { name: 'Advance SP', w: 2.1, h: 3.86, body: [rounded(2.1, 1.86, [0.2, 0.2, 0.08, 0.08], 0, 1), rounded(2.1, 1.86, [0.08, 0.08, 0.2, 0.2], 0, -1)], hinge: [0, 0, 1.96], lens: [[0, 1.06, 1.88, 1.56, 0.1]], screen: [0, 1.12, 1.72, 1.29], logo: [0, 0.37, 0.8, 0.07], pad: [-0.62, -0.72, 1.25], ab: { a: [0.77, -0.6, 1.2], b: [0.46, -0.78, 1.2] }, pills: [[-0.17, -1.42, 1], [0.17, -1.42, 1]], grille: [-0.12, -0.32, 5, 1], led: [0.94, -0.2], zones: [[-0.52, -0.88, 0.86, 1.1], [0.52, -0.88, 0.86, 1.1]], low: [[-0.17, -1.68, 1], [0.17, -1.68, 1]], shoulders: [0.72, 0.02, 0.5, true] },
  dual: { name: 'Dual screen', w: 2.7, h: 3.5, body: [rounded(2.7, 1.66, [0.2, 0.2, 0.08, 0.08], 0, 0.92), rounded(2.7, 1.66, [0.08, 0.08, 0.2, 0.2], 0, -0.92)], hinge: [0, 0, 2.5], lens: [[0, 0.93, 1.78, 1.42, 0.08], [0, -0.93, 1.66, 1.28, 0.06]], screen: [0, 0.93, 1.6, 1.2], second: [0, -0.93, 1.6, 1.2], logo: [-1.115, 0.93, 0.9, 0.09, 1], pad: [-1.09, -0.62, 0.86], ab: { x: [1.09, -0.45, 0.76], a: [1.235, -0.62, 0.76], b: [1.09, -0.79, 0.76], y: [0.945, -0.62, 0.76] }, pills: [[1.09, -1.2, 1], [1.09, -1.36, 1]], grille: [1.02, 0.93, 4, 1], led: [-1.09, -1.36], zones: [[-1.09, -0.92, 0.46, 1.42], [1.09, -0.92, 0.46, 1.42]], low: [[-0.2, -1.665, 1], [0.2, -1.665, 1]], shoulders: [1.06, -0.12, 0.5, true] },
  brick: { name: 'Tall classic', w: 2.06, h: 3.34, body: [rounded(2.06, 3.34, [0.12, 0.12, 0.52, 0.12])], lens: [[0, 0.76, 1.78, 1.46, [0.1, 0.1, 0.34, 0.1]]], screen: [0, 0.8, 1.42, 1.26], logo: [0, -0.115, 1.0, 0.1], pad: [-0.58, -0.62, 1.3], ab: { a: [0.76, -0.5, 1.3], b: [0.4, -0.67, 1.3] }, pills: [[-0.22, -1.25, 2], [0.12, -1.25, 2]], grille: [0.56, -1.3, 6], led: [-0.795, 0.95], zones: [[-0.52, -0.73, 0.88, 0.96], [0.52, -0.73, 0.88, 0.96]], low: [[-0.22, -1.4, 2], [0.12, -1.4, 2]] },
  slab: { name: 'Wide with grips', w: 3.96, h: 1.72, body: [rounded(2.72, 1.72, 0.05), rounded(0.6, 1.72, [0.34, 0.02, 0.02, 0.34], -1.67, 0), rounded(0.6, 1.72, [0.02, 0.34, 0.34, 0.02], 1.67, 0)], rails: true, lens: [[0, 0, 2.62, 1.62, 0.05]], screen: [0, 0.02, 2.5, 1.46], logo: [0, -0.765, 0.7, 0.05], pad: [-1.67, -0.16, 0.92], ab: { x: [1.67, 0.56, 0.72], a: [1.81, 0.42, 0.72], b: [1.67, 0.28, 0.72], y: [1.53, 0.42, 0.72] }, pills: [[-1.56, 0.72, 1], [1.56, 0.72, 1]], led: [-1.67, -0.79], zones: [[-1.67, -0.06, 0.5, 1.4], [1.67, -0.06, 0.5, 1.4]], sticks: 'switch', order: 'stagger', low: [[-1.56, 0.72, 1], [1.56, 0.72, 1]], shoulders: [1.67, 0.86, 0.42] },
  grips: { name: 'Controller with grips', w: 4.2, h: 2.3, body: [grips(4.2, 2.3)], lens: [[0, 0.14, 2.12, 1.62, 0.16]], screen: [0, 0.16, 1.92, 1.44], logo: [0, -0.78, 0.8, 0.07], pad: [-1.52, 0.42, 1.2], ab: { x: [1.52, 0.6, 1], a: [1.7, 0.42, 1], b: [1.52, 0.24, 1], y: [1.34, 0.42, 1] }, pills: [[-1.2, 0.86, 1], [1.2, 0.86, 1]], low: [[-1.2, 0.86, 1], [1.2, 0.86, 1]], zones: [[-1.5, 0.08, 0.74, 1.36], [1.5, 0.08, 0.74, 1.36]], sticks: 'ps5', led: [0, 1.0], shoulders: [1.5, 1.09, 0.6] }
}
export const PLAIN = { shape: 'classic', shell: '#5a4a9c', second: '#7d6cc4', trim: '#14151a', key: '#2a2c33', a: '#c2396b', b: '#c2396b', ink: '#c9c3e6', led: '#ff4a35', pattern: 'none', finish: 'gloss', button: 'round', name: 'Essentials Launcher', la: 'A', lb: 'B', lx: 'X', ly: 'Y', lc: 'C', lz: 'Z', pad: '', stickL: '', stickR: '', order: '', face: '', pills: '', count: '', sides: '', home: false }

// opts: shape, aspect (of the game's picture), both (the game uses two screens), art and logo (loaded pictures)
export function handheld(font, skin = {}, opts = {}) {
  skin = { ...PLAIN, ...skin }
  const S = SHAPES[opts.shape] || SHAPES.classic, g = new THREE.Group(), textures = []
  const tx = c => { const t = texture(c); textures.push(t); return t }
  const sheet = tx(wrap(skin, S.w, S.h, opts.art)); sheet.wrapS = sheet.wrapT = THREE.MirroredRepeatWrapping; sheet.repeat.set(1 / S.w, 1 / S.h); sheet.offset.set(0.5, 0.5)
  const clear = skin.finish === 'clear'
  const shell = std({ map: sheet, ...FINISH[skin.finish] }), deep = std({ color: dark(skin.shell, 0.52), roughness: 0.5 }), black = std({ color: skin.trim, roughness: 0.3, clearcoat: 0.6, envMapIntensity: 0.3 }), col = { a: skin.a, b: skin.b, x: skin.x || skin.b, y: skin.y || skin.a, c: skin.c || skin.a, z: skin.z || skin.b }, hot = Object.fromEntries(Object.entries(col).map(([k, c]) => [k, std({ color: c })])), mid = std({ color: skin.mid || skin.key, roughness: 0.45 }), side = std({ color: skin.side || skin.key, roughness: 0.45 })
  S.body.forEach((b, i) => {
    const grip = S.rails && i
    g.add(mesh(slab(b, 0.32, 0.055), S.rails && !i ? black : shell))
    if (!clear && !grip) { const seam = mesh(slab(b, 0.05, 0.004), deep); seam.scale.set(1.003, 1.004, 1); g.add(seam) }
  })
  if (clear) { // what a clear shell lets you see
    const board = std({ color: '#1f6b4a', roughness: 0.6 }), chip = std({ color: '#17181c' }), gold = std({ color: '#d9b45a', metalness: 0.8 }), r = rng(9)
    for (const b of S.body) { const o = mesh(slab(b, 0.03, 0.004), board, 0, 0, -0.05); o.scale.set(0.93, 0.93, 1); g.add(o) }
    for (let i = 0; i < 26; i++) { const x = (r() - 0.5) * S.w * 0.84, y = (r() - 0.5) * S.h * 0.84; g.add(mesh(new THREE.BoxGeometry(0.08 + r() * 0.2, 0.06 + r() * 0.13, 0.04), i % 4 ? chip : gold, x, y, -0.02)) }
  }
  if (S.hinge) for (const [x, w] of [[-S.hinge[2] / 2 + 0.24, 0.44], [0, S.hinge[2] - 1.02], [S.hinge[2] / 2 - 0.24, 0.44]]) g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, w, 28).rotateZ(Math.PI / 2), clear ? deep : shell, x, S.hinge[1], 0.07))
  for (const [x, y, w, h, r] of S.lens) g.add(mesh(slab(rounded(w, h, r), 0.03, 0.01), black, x, y, 0.158))

  // Screens
  const face = canvas(640, 480, () => {}), tex = tx(face)
  const area = ([x, y, w, h], aspect) => { const [a, b] = fitIn(w, h, aspect || 4 / 3); return { x, y, w: a, h: b, z: Z } }
  const main = area(S.screen, opts.both && !S.second ? 2 / 3 : opts.aspect), two = S.second && area(S.second, opts.both ? 4 / 3 : 4 / 3)
  const pane = (a, map) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(a.w, a.h), new THREE.MeshBasicMaterial({ map, toneMapped: false })); m.position.set(a.x, a.y, Z + 0.0012); g.add(m); return m }
  pane(main, tex)
  const under = two && canvas(640, 480, () => {}), underTex = two && tx(under)
  if (two) pane(two, underTex)
  const all = two && opts.both ? { x: main.x, y: (main.y + two.y) / 2, w: main.w, h: main.y - two.y + main.h, z: Z } : main

  // The name or logo
  const [lx, ly, lw, lh, up] = S.logo, name = tx(canvas(1024, Math.round(1024 * (opts.logo ? Math.max(lh * 1.5, 0.09) : lh) / lw), (c, w, h) => {
    if (opts.logo) { const k = Math.min(w / opts.logo.width, h / opts.logo.height), a = opts.logo.width * k, b = opts.logo.height * k; c.drawImage(opts.logo, (w - a) / 2, (h - b) / 2, a, b); return }
    c.fillStyle = skin.ink; c.textAlign = 'center'; c.textBaseline = 'middle'
    let s = h * 0.82; c.letterSpacing = `${s * 0.16}px`; c.font = `600 ${s}px ${font}`; const m = c.measureText(skin.name).width; if (m > w * 0.98) { s *= w * 0.98 / m; c.letterSpacing = `${s * 0.16}px`; c.font = `600 ${s}px ${font}` } c.fillText(skin.name, w / 2, h / 2 + s * 0.04)
  }))
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(lw, opts.logo ? Math.max(lh * 1.5, 0.09) : lh), new THREE.MeshBasicMaterial({ map: name, transparent: true })); plate.position.set(lx, ly, 0.1756); if (up) plate.rotation.z = Math.PI / 2; g.add(plate)

  // Controls
  // A shape's own places are used until more is asked of a side than was planned for it.
  const btn = {}, moves = {}, usual = Object.keys(S.ab).length, count = skin.count || String(usual), plan = skin.face || 'diamond', four = count === '4' || count === '6'
  const L = skin.stickL || S.sticks || 'none', Q = skin.stickR || S.sticks || 'none', padStyle = PADS[skin.pad] ? skin.pad : 'cross', set = setOf(count, plan), span = spanOf(set), own = L === 'none' && Q === 'none' && count === String(usual) && plan === 'diamond'
  const DP = 0.46, SK = 0.4, order = skin.order || S.order || 'below'
  const lay = (zone, stickOn, stickTop, w, h) => { const main = w ? { w, h, main: true } : null, st = stickOn ? { w: SK, h: SK } : null, parts = (stickTop ? [st, main] : [main, st]).filter(Boolean), at = parts.length ? stackUp({ x: zone[0], y: zone[1], w: zone[2], h: zone[3] }, parts) : []; return { main: at[parts.indexOf(main)], stick: at[parts.indexOf(st)] } }
  const zl = lay(S.zones[0], L !== 'none', order !== 'below', padStyle === 'none' ? 0 : DP, DP), zr = lay(S.zones[1], Q !== 'none', order === 'above', span.w, span.h)
  if (padStyle !== 'none') {
    const [x, y, k] = own ? S.pad : [zl.main.x, zl.main.y, zl.main.s], d = dpad(padStyle, skin.key, deep); d.group.position.set(x, y, 0.156); d.group.scale.set(k, k, 1); g.add(d.group); moves.pad = d.move
  }
  for (const [n, style, at, c] of [['stickL', L, zl.stick, skin.stickA], ['stickR', Q, zr.stick, skin.stickB]]) if (at) { const d = stick(STICKS[style] ? style : 'switch', c || (style === 'cstick' ? '#e8b92e' : skin.key), deep); d.group.position.set(at.x, at.y, 0.157); d.group.scale.set(at.s, at.s, Math.min(1, at.s)); g.add(d.group); moves[n] = d }
  const outline = (BUTTONS[skin.button] || BUTTONS.round)(), kidney = bean()
  for (const [n, spec] of Object.entries(own ? S.ab : set)) {
    const [bx, by, k = 1, form, turn = 0] = own ? spec : [zr.main.x + (spec[0] - span.x) * zr.main.s, zr.main.y + (spec[1] - span.y) * zr.main.s, spec[2] * zr.main.s, spec[3], spec[4]], d = 0.176 * k
    const cap = new THREE.Group(); cap.position.set(bx, by, 0.185); cap.scale.set(d, d, 1)
    if (form === 'bean') { const o = mesh(slab(kidney, 0.075, 0.016), hot[n]); o.rotation.z = turn; cap.add(o) } else { g.add(mesh(new THREE.CylinderGeometry(d * 0.6, d * 0.6, 0.02, 40).rotateX(Math.PI / 2), deep, bx, by, 0.156)); cap.add(mesh(slab(outline, 0.075, 0.016), hot[n])) }
    const word = n === 'x' && !four ? '' : String(skin['l' + n] ?? ''), t = label(word, col[n], font); textures.push(t)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: t, transparent: true })); m.position.set(0, 0, 0.0385); cap.add(m)
    btn[n] = cap; g.add(cap)
  }
  const crowd = !own && !!S.low, spots = crowd ? S.low : S.pills
  const PILL = { round: () => new THREE.CylinderGeometry(0.036, 0.036, 0.05, 26).rotateX(Math.PI / 2), square: () => new RoundedBoxGeometry(0.11, 0.055, 0.045, 3, 0.012), tri: () => new THREE.CylinderGeometry(0.045, 0.045, 0.05, 3).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2) }
  if (skin.pills !== 'none') spots.forEach(([x, y, kind], i) => { const p = mesh(PILL[skin.pills]?.() || new THREE.CapsuleGeometry(kind === 1 ? 0.03 : 0.028, kind === 1 ? 0.05 : 0.12, 6, 14).rotateZ(kind === 2 ? -Math.PI / 2 + 0.42 : kind || crowd ? Math.PI / 2 : Math.PI / 2 - 0.3), mid, x, y, crowd && S.lens.some(([a, b, w, h]) => Math.abs(x - a) < w / 2 && Math.abs(y - b) < h / 2) ? 0.176 : 0.166); btn[i ? 'start' : 'select'] = p; g.add(p) })
  const cramped = !own && (Q !== 'none' || Number(count) > 3)
  if (S.grille && !(cramped && S.grille[0] > 0 && !S.second) ) { const [x, y, n, holes] = S.grille; for (let i = 0; i < n; i++) { if (holes) for (let j = 0; j < 3; j++) g.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 12).rotateX(Math.PI / 2), deep, x + i * 0.06, y + (j - 1) * 0.06, 0.16)); else g.add(mesh(new THREE.CapsuleGeometry(0.011, n > 5 ? 0.26 : 0.2, 4, 10).rotateZ(-0.35), deep, x + i * 0.065, y + i * 0.022, 0.158)) } }
  if (S.shoulders && skin.sides !== '0') { const [x, y, w, back] = S.shoulders; for (const s of [-1, 1]) { const o = mesh(new RoundedBoxGeometry(w, 0.11, 0.2, 3, 0.04), side, s * x, y - 0.005, back ? -0.13 : -0.02); btn[s < 0 ? 'l' : 'r'] = o; g.add(o); if (skin.sides === '4') g.add(mesh(new RoundedBoxGeometry(w * 0.82, 0.19, 0.2, 3, 0.06), side, s * x, y + 0.03, back ? -0.34 : -0.235)) } }
  if (skin.home) { const y = S.logo[4] ? -S.h / 2 + 0.085 : S.logo[1], x = S.logo[4] ? 0 : S.logo[0] + S.logo[2] / 2 + 0.07, glow = new THREE.MeshStandardMaterial({ color: skin.led, emissive: skin.led, emissiveIntensity: 1.1 }); g.add(mesh(new THREE.TorusGeometry(0.036, 0.006, 8, 32), glow, x, y, 0.177), mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.03, 30).rotateX(Math.PI / 2), mid, x, y, 0.172)) }
  const led = new THREE.MeshStandardMaterial({ color: dark(skin.led, 0.2), emissive: skin.led, emissiveIntensity: 0 }); g.add(mesh(new THREE.SphereGeometry(0.026, 18, 12), led, ...S.led, 0.158 + (S.lens.some(([x, y, w, h]) => Math.abs(S.led[0] - x) < w / 2 && Math.abs(S.led[1] - y) < h / 2) ? 0.014 : 0)))
  const slotY = S.h / 2; g.add(mesh(new THREE.BoxGeometry(1.08, 0.025, 0.17), new THREE.MeshBasicMaterial({ color: '#050507' }), 0, slotY + 0.001, -0.05))

  // What the screen shows: off, then a small start-up of our own, then waiting for the game.
  const c = face.getContext('2d')
  const off = (c, w, h) => { const l = c.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#23272b'); l.addColorStop(0.45, '#15181b'); l.addColorStop(1, '#0d0f11'); c.fillStyle = l; c.fillRect(0, 0, w, h) }
  function show(kind, t = 0, text = '') {
    const w = 640, h = 480
    if (kind === 'off') off(c, w, h); else if (kind === 'boot') {
      const k = Math.min(1, t / 0.12); c.fillStyle = `rgb(${20 + 210 * k},${26 + 214 * k},${24 + 190 * k})`; c.fillRect(0, 0, w, h)
      const drop = Math.min(1, t / 0.62), y = -60 + (h / 2 + 60) * drop
      c.textAlign = 'center'; c.textBaseline = 'middle'
      if (opts.logo) { const q = Math.min(400 / opts.logo.width, 170 / opts.logo.height); c.drawImage(opts.logo, w / 2 - opts.logo.width * q / 2, y - opts.logo.height * q / 2 - 24, opts.logo.width * q, opts.logo.height * q) } else { c.font = `600 62px ${font}`; c.fillStyle = drop < 1 ? '#6d6a9c' : '#3b2f86'; c.fillText(skin.name, w / 2, y, 590) }
      if (t > 0.66) { c.globalAlpha = Math.min(1, (t - 0.66) / 0.1); c.font = `500 27px ${font}`; c.fillStyle = '#5a5488'; c.fillText(text, w / 2, h / 2 + 72, 580); c.globalAlpha = 1 }
      if (t > 0.92) { c.fillStyle = `rgba(0,0,0,${Math.min(1, (t - 0.92) / 0.08)})`; c.fillRect(0, 0, w, h) }
    } else { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); if (text) { c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `500 30px ${font}`; c.fillStyle = '#b9c4d6'; text.split('\n').forEach((l, i, a) => c.fillText(l, w / 2, h / 2 + (i - (a.length - 1) / 2) * 42, 590)) } }
    if (kind === 'boot') { c.fillStyle = '#0000000a'; for (let i = 0; i < h; i += 3) c.fillRect(0, i, w, 1) }
    if (two && kind !== 'boot') { // the lower screen rests on the player's own name when a game has no use for it
      const u = under.getContext('2d')
      if (kind === 'off') off(u, w, h); else if (opts.both) { u.fillStyle = '#000'; u.fillRect(0, 0, w, h) } else { u.fillStyle = dark(skin.shell, 0.3); u.fillRect(0, 0, w, h); u.fillStyle = skin.second; u.globalAlpha = 0.16; PATTERNS.balls(Object.assign(u, { strokeStyle: skin.second }), w, h, 74); u.globalAlpha = 1; u.fillStyle = '#ffffffc0'; u.textAlign = 'center'; u.textBaseline = 'middle'; u.font = `600 50px ${font}`; u.fillText(skin.name, w / 2, h / 2, 580) }
      underTex.needsUpdate = true
    }
    led.emissiveIntensity = kind === 'off' ? 0 : 2.4
    tex.needsUpdate = true
  }
  show('off')
  const tilt = { up: [-0.13, 0], down: [0.13, 0], left: [0, -0.13], right: [0, 0.13] }, on = new Set()
  function press(k, down) {
    down ? on.add(k) : on.delete(k)
    let tx = 0, ty = 0; for (const d in tilt) if (on.has(d)) { tx += tilt[d][0]; ty += tilt[d][1] }
    moves.pad?.rotation.set(tx, ty, 0)
    if (moves.stickL && (!moves.pad || opts.analog)) { const m = moves.stickL; if (m.slide) m.move.position.set(ty * 0.35, -tx * 0.35, 0); else m.move.rotation.set(tx * 2.4, ty * 2.4, 0) }
    if (btn[k]) { btn[k].userData.z ??= btn[k].position.z; btn[k].position.z = btn[k].userData.z - (down ? 0.024 : 0) }
  }
  const dispose = () => { textures.forEach(t => t.dispose()); g.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.() }) }
  return { group: g, show, press, dispose, body: { w: S.w, h: S.h }, screen: all, holes: two && opts.both ? [main, two] : [main], slot: slotY }
}

// ---- cartridges and discs ------------------------------------------------------------
// Every kind: its outline, its thickness, and where the label goes (x, y, width, height).

const path2 = pts => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y)); s.closePath(); return s }
const arched = (W, H) => { const s = new THREE.Shape(), w = W / 2, h = H / 2; s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h - 0.3); s.bezierCurveTo(w - 0.02, h - 0.1, w * 0.62, h, w * 0.4, h); s.lineTo(-w * 0.4, h); s.bezierCurveTo(-w * 0.62, h, -w + 0.02, h - 0.1, -w, h - 0.3); s.closePath(); return s }
const CARTS = {
  rpg: { w: 1.02, h: 1.1, d: 0.14, shape: (w, h) => path2([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2 - 0.2], [w / 2 - 0.06, h / 2 - 0.14], [w / 2 - 0.06, h / 2], [-w / 2 + 0.06, h / 2], [-w / 2 + 0.06, h / 2 - 0.14], [-w / 2, h / 2 - 0.2]]), label: [0, -0.06, 0.8, 0.69], ribs: true },
  tall: { w: 1, h: 1.12, d: 0.14, color: '#8d8e95', shape: (w, h) => path2([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2 - 0.1], [w / 2 - 0.08, h / 2 - 0.1], [w / 2 - 0.08, h / 2], [-w / 2, h / 2]]), label: [0, -0.13, 0.78, 0.7], ridge: true },
  wide: { w: 1.2, h: 0.74, d: 0.13, color: '#4c4d56', shape: (w, h) => path2([[-w / 2 + 0.05, -h / 2], [w / 2 - 0.05, -h / 2], [w / 2 - 0.05, h / 2 - 0.24], [w / 2, h / 2 - 0.18], [w / 2, h / 2 - 0.04], [w / 2 - 0.07, h / 2], [-w / 2 + 0.07, h / 2], [-w / 2, h / 2 - 0.04], [-w / 2, h / 2 - 0.18], [-w / 2 + 0.05, h / 2 - 0.24]]), label: [0, 0, 0.94, 0.5], ridge: true },
  round: { w: 1.24, h: 0.86, d: 0.2, color: '#73747b', shape: arched, label: [0, 0.03, 0.8, 0.66] },
  card: { w: 0.82, h: 0.88, d: 0.07, color: '#2b2c32', shape: (w, h) => path2([[-w / 2, -h / 2], [w / 2 - 0.12, -h / 2], [w / 2, -h / 2 + 0.12], [w / 2, h / 2], [-w / 2, h / 2]]), label: [0, 0.05, 0.7, 0.66] }
}
export const labelSize = kind => { const l = CARTS[kind]?.label; return kind === 'disc' ? [640, 640] : [512, Math.round(512 * (l || CARTS.rpg.label)[3] / (l || CARTS.rpg.label)[2])] }
export function cartridge(kind, label, color) {
  const g = new THREE.Group(), print = new THREE.MeshStandardMaterial({ map: texture(label), roughness: 0.42 })
  if (kind === 'disc') {
    const ring = (r, q) => { const s = new THREE.Shape(); s.absarc(0, 0, r, 0, Math.PI * 2); const o = new THREE.Path(); o.absarc(0, 0, q, 0, Math.PI * 2, true); s.holes.push(o); return s }, R = 0.54
    g.add(mesh(new THREE.ExtrudeGeometry(ring(R, 0.075), { depth: 0.016, bevelEnabled: false, curveSegments: 72 }).translate(0, 0, -0.008), std({ color: '#dfe3ea', metalness: 0.92, roughness: 0.16, iridescence: 1, iridescenceIOR: 1.8, envMapIntensity: 1.6 })))
    const face = new THREE.ShapeGeometry(ring(R - 0.015, 0.16), 72), p = face.attributes.position, uv = face.attributes.uv
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / R / 2 + 0.5, p.getY(i) / R / 2 + 0.5)
    g.add(mesh(face, print, 0, 0, 0.0095)); g.userData.h = R * 2; return g
  }
  const K = CARTS[kind] || CARTS.rpg, { w: W, h: H, d: D } = K, body = std({ color: K.color || color, roughness: 0.5 }), black = std({ color: '#1c1d22', roughness: 0.6 })
  g.add(mesh(slab(K.shape(W, H), D, 0.018), body))
  const [x, y, w, h] = K.label; g.add(mesh(new THREE.PlaneGeometry(w, h), print, x, y, D / 2 + 0.0012))
  if (K.ribs) for (let i = 0; i < 3; i++) g.add(mesh(new RoundedBoxGeometry(0.62 - i * 0.07, 0.022, 0.02, 2, 0.008), black, 0, H / 2 - 0.055 - i * 0.042, D / 2 - 0.004))
  if (K.ridge) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.add(mesh(new THREE.BoxGeometry(0.05, 0.012, 0.012), black, s * (W / 2 - 0.055), H / 2 - 0.17 - i * 0.035, D / 2))
  for (let i = 0; i < 12; i++) g.add(mesh(new THREE.BoxGeometry(W * 0.044, 0.08, 0.004), new THREE.MeshStandardMaterial({ color: '#e0b95a', metalness: 0.9, roughness: 0.3 }), (i - 5.5) * W * 0.066, -H / 2 + 0.05, -D / 2 - 0.001))
  g.userData.h = H; return g
}

// The same box as on the shelf, but hollow, with a lid along the top edge.
export function opened(mats) { // mats: right, left, top, bottom, front, back
  const g = new THREE.Group(), { w, h, d } = BOX, inside = new THREE.MeshStandardMaterial({ color: '#cbbfa9', roughness: 0.95 }), t = 0.012
  const wall = (a, b, m, x, y, z, rx, ry) => { const o = new THREE.Group(); o.add(new THREE.Mesh(new THREE.PlaneGeometry(a, b), m)); const i = new THREE.Mesh(new THREE.PlaneGeometry(a, b), inside); i.rotation.y = Math.PI; i.position.z = -t; o.add(i); o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.children.forEach(c => { c.castShadow = c.receiveShadow = true }); return o }
  g.add(wall(w, h, mats[4], 0, 0, d / 2, 0, 0), wall(w, h, mats[5], 0, 0, -d / 2, 0, Math.PI), wall(d, h, mats[0], w / 2, 0, 0, 0, Math.PI / 2), wall(d, h, mats[1], -w / 2, 0, 0, 0, -Math.PI / 2), wall(w, d, mats[3], 0, -h / 2, 0, Math.PI / 2, 0))
  const lid = new THREE.Group(); lid.position.set(0, h / 2, -d / 2)
  const top = wall(w, d, mats[2], 0, 0, d / 2, -Math.PI / 2, 0), tuck = wall(w * 0.94, 0.2, inside, 0, -0.1, d - 0.012, 0, 0); lid.add(top, tuck)
  g.add(lid)
  const flaps = [-1, 1].map(s => { const f = new THREE.Group(); f.position.set(s * w / 2, h / 2 - 0.004, 0); const p = new THREE.Mesh(new THREE.PlaneGeometry(0.34, d * 0.94).rotateX(-Math.PI / 2), inside); p.material.side = THREE.DoubleSide; p.position.x = -s * 0.17; f.add(p); g.add(f); return f })
  return { group: g, open(k) { lid.rotation.x = -k * 2.15; flaps[0].rotation.z = k * 2; flaps[1].rotation.z = -k * 2 } }
}
