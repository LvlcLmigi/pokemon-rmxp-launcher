// The person who lives in the room. Built from soft shapes, with joints that move.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const LOOKS = {
  hair: { short: 'Short', side: 'Side part', bob: 'Bob', long: 'Long', tail: 'Ponytail', buns: 'Two buns', curls: 'Curls', afro: 'Afro', spikes: 'Spikes', braids: 'Braids', mohawk: 'Mohawk', bald: 'None' },
  hat: { none: 'None', cap: 'Cap', back: 'Cap, backwards', beanie: 'Beanie', bucket: 'Bucket hat', band: 'Headband', phones: 'Headphones', scarf: 'Headscarf', crown: 'Crown' },
  top: { tee: 'T-shirt', hoodie: 'Hoodie', jacket: 'Open jacket', stripes: 'Striped sweater', vest: 'Vest', dress: 'Dress' },
  legs: { jeans: 'Trousers', shorts: 'Shorts', skirt: 'Skirt', wide: 'Wide trousers' },
  glasses: { none: 'None', round: 'Round', square: 'Square', shades: 'Sunglasses' },
  beard: { none: 'None', stubble: 'Goatee', full: 'Full beard', tache: 'Moustache' },
  mood: { smile: 'Smile', grin: 'Big grin', calm: 'Calm', cat: 'Cat smile' },
  bag: { none: 'None', pack: 'Backpack', satchel: 'Satchel' },
  hold: { none: 'Nothing', player: 'Game player', ball: 'A ball', book: 'A book', mug: 'A mug' }
}
export const PERSON = { on: true, skin: '#d99a6c', hair: 'short', hairColor: '#3a2418', eyes: '#3b2a20', hat: 'cap', hatColor: '#d8402f', top: 'jacket', topColor: '#2f66b5', underColor: '#f3efe6', legs: 'jeans', legColor: '#3b4a6b', shoeColor: '#d8402f', glasses: 'none', beard: 'none', mood: 'smile', bag: 'pack', bagColor: '#3f8a50', hold: 'none', tall: 100, broad: 100 }

const std = (color, o) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.78, clearcoat: 0, envMapIntensity: 0.55, ...o })
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
const ball = (r, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const o = mesh(new THREE.SphereGeometry(r, 36, 24), m, x, y, z); o.scale.set(sx, sy, sz); return o }
const limb = (r, l, m, y = -l / 2) => mesh(new THREE.CapsuleGeometry(r, Math.max(0.01, l - r), 8, 20), m, 0, y, 0)
const lathe = (p, m, y = 0) => { const o = mesh(new THREE.LatheGeometry(p.map(a => new THREE.Vector2(...a)), 40), m, 0, y, 0); return o }
const cap = (r, m, from, to, y = 0) => mesh(new THREE.SphereGeometry(r, 44, 26, 0, Math.PI * 2, from, to - from), m, 0, y, 0)

// Feet at 0, about 4.3 high.
export function person(cfg = {}) {
  const c = { ...PERSON, ...cfg }, g = new THREE.Group(), skin = std(c.skin, { roughness: 0.62 }), hair = std(c.hairColor, { roughness: 0.55 }), top = std(c.topColor), under = std(c.underColor), leg = std(c.legColor), shoe = std(c.shoeColor, { roughness: 0.45 }), hat = std(c.hatColor), dark = std('#22242b', { roughness: 0.4 }), white = std('#f6f3ec', { roughness: 0.5 })
  for (const m of [hair, top, under, leg, hat, white]) m.side = THREE.DoubleSide
  const J = {}, joint = (n, x, y, z, on = g) => { const o = new THREE.Group(); o.position.set(x, y, z); on.add(o); J[n] = o; return o }
  const hips = joint('hips', 0, 1.5, 0), chest = joint('chest', 0, 0.12, 0, hips), head = joint('head', 0, 1.28, 0.02, chest), W = c.broad / 100
  const dress = c.top === 'dress', coat = c.top === 'jacket' || c.top === 'vest'

  // legs
  for (const s of [-1, 1]) {
    const l = joint(s < 0 ? 'legL' : 'legR', s * 0.23 * W, 0, 0, hips), bare = c.legs === 'shorts' || c.legs === 'skirt' || dress, wide = c.legs === 'wide' && !dress
    l.add(limb(0.17, 1.28, bare ? skin : leg))
    if (c.legs === 'shorts' && !dress) l.add(lathe([[0.2, 0.05], [0.235, -0.3], [0.255, -0.62], [0.2, -0.62]], leg)); if (wide) l.add(lathe([[0.2, 0], [0.23, -0.5], [0.31, -1.26], [0.24, -1.26]], leg)); if (!bare && !wide) l.add(lathe([[0.185, -1.06], [0.215, -1.08], [0.215, -1.24], [0.18, -1.25]], leg))
    if (bare) l.add(lathe([[0.178, -0.98], [0.19, -1.0], [0.186, -1.24]], white))
    const f = new THREE.Group(); f.position.set(0, -1.37, 0.09); const b = ball(0.25, shoe, 0, 0, 0.03, 0.86, 0.66, 1.34); f.add(b, ball(0.25, white, 0, -0.085, 0.035, 0.93, 0.36, 1.38)); l.add(f)
  }
  if (c.legs === 'skirt' && !dress) hips.add(lathe([[0.36 * W, 0.22], [0.5 * W, -0.1], [0.66 * W, -0.52], [0.62 * W, -0.53], [0.4 * W, -0.05]], leg)); else if (!dress) hips.add(ball(0.42, leg, 0, 0.02, 0, W, 0.62, 0.78))

  // body
  const main = coat ? under : top
  const trunk = lathe([[0.01, -0.12], [0.36, -0.11], [0.43, 0.0], [0.42, 0.4], [0.4, 0.7], [0.33, 0.93], [0.17, 1.03], [0.01, 1.04]], main); trunk.scale.set(W, 1, 0.76); chest.add(trunk)
  if (dress) { const d = lathe([[0.42, 0.18], [0.5, -0.1], [0.68, -0.5], [0.8, -0.78], [0.76, -0.79], [0.44, -0.1]], top); d.scale.set(W, 1, 0.86); chest.add(d); chest.add(Object.assign(mesh(new THREE.TorusGeometry(0.425, 0.035, 10, 44).rotateX(Math.PI / 2), under, 0, 0.17, 0))); chest.children.at(-1).scale.set(W, 1, 0.78) }
  if (c.top === 'stripes') for (const y of [0.12, 0.36, 0.6]) { const o = mesh(new THREE.CylinderGeometry(0.432 - y * 0.03, 0.436 - y * 0.02, 0.1, 44, 1, true), under, 0, y, 0); o.scale.set(W, 1, 0.768); chest.add(o) }
  if (coat) { const j = mesh(new THREE.LatheGeometry([[0.45, -0.18], [0.48, 0.0], [0.465, 0.4], [0.445, 0.7], [0.37, 0.95], [0.2, 1.06]].map(a => new THREE.Vector2(...a)), 48, 0.42, Math.PI * 2 - 0.84), top); j.scale.set(W, 1, 0.8); chest.add(j); for (const s of [-1, 1]) { const k = mesh(new THREE.CapsuleGeometry(0.045, 0.3, 6, 12), top, s * 0.17, 0.93, 0.25); k.rotation.set(0.5, 0, s * 0.5); chest.add(k) } }
  if (c.top === 'hoodie') { const h = mesh(new THREE.TorusGeometry(0.25, 0.1, 14, 40).rotateX(Math.PI / 2 - 0.35), top, 0, 0.98, -0.05); chest.add(h, mesh(new RoundedBoxGeometry(0.46 * W, 0.24, 0.08, 4, 0.04), top, 0, 0.2, 0.3)); for (const s of [-1, 1]) chest.add(mesh(new THREE.CapsuleGeometry(0.014, 0.2, 4, 8), white, s * 0.09, 0.78, 0.325)) }
  chest.add(mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.24, 24), skin, 0, 1.1, 0))
  if (c.bag === 'pack') { const b = std(c.bagColor); chest.add(mesh(new RoundedBoxGeometry(0.62 * W, 0.78, 0.3, 5, 0.12), b, 0, 0.46, -0.46), mesh(new RoundedBoxGeometry(0.44 * W, 0.3, 0.12, 4, 0.05), b, 0, 0.3, -0.63)); for (const s of [-1, 1]) { const o = mesh(new THREE.TorusGeometry(0.35, 0.04, 10, 30, Math.PI), b, s * 0.27 * W, 0.6, -0.02); o.rotation.y = Math.PI / 2; o.scale.set(1.08, 1.05, 1); chest.add(o) } }
  if (c.bag === 'satchel') { const b = std(c.bagColor), o = mesh(new THREE.TorusGeometry(0.6, 0.028, 8, 50), b, 0, 0.42, 0); o.rotation.z = 0.62; o.scale.set(0.76, 1, 0.68); o.rotation.order = 'ZYX'; o.rotation.y = Math.PI / 2; chest.add(o); chest.add(mesh(new RoundedBoxGeometry(0.2, 0.42, 0.5, 4, 0.06), b, 0.53 * W, -0.08, 0)) }

  // arms
  for (const s of [-1, 1]) {
    const a = joint(s < 0 ? 'armL' : 'armR', s * 0.42 * W, 0.84, 0, chest), short = ['tee', 'vest', 'dress'].includes(c.top), sleeve = c.top === 'vest' ? under : top
    a.add(limb(0.125, 0.55, short ? skin : sleeve), ball(0.17, sleeve, 0, -0.02, 0)); if (short) a.add(lathe([[0.15, 0.08], [0.175, -0.05], [0.185, -0.3], [0.13, -0.3]], sleeve))
    const e = new THREE.Group(); e.position.y = -0.5; a.add(e); J[s < 0 ? 'elbowL' : 'elbowR'] = e
    e.add(limb(0.11, 0.5, short ? skin : sleeve)); if (!short) e.add(mesh(new THREE.TorusGeometry(0.112, 0.03, 8, 24).rotateX(Math.PI / 2), sleeve, 0, -0.42, 0))
    e.add(ball(0.145, skin, 0, -0.55, 0, 0.9, 1.05, 0.9), ball(0.055, skin, s * -0.1, -0.5, 0.06))
  }

  // head
  const R = 0.62, H = new THREE.Group(); H.position.y = 0.56; head.add(H)
  H.add(ball(R, skin, 0, 0, 0, 1, 0.95, 0.94)); for (const s of [-1, 1]) if (c.hat !== 'scarf') H.add(ball(0.12, skin, s * 0.6, -0.06, 0, 0.55, 1, 0.8))
  const face = new THREE.Group(); H.add(face); const eye = std(c.eyes, { roughness: 0.15, clearcoat: 1 }), blush = new THREE.MeshBasicMaterial({ color: '#ff6f61', transparent: true, opacity: 0.16, depthWrite: false }), line = std('#5a2a22', { roughness: 0.6 })
  const on = (x, y, out = 0) => { const k = Math.sqrt(Math.max(0.01, 1 - (x / R) ** 2 - (y / (R * 0.95)) ** 2)); return [x, y, R * 0.94 * k + out] }
  J.eyes = []
  for (const s of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(...on(s * 0.22, -0.02, -0.015)); e.add(ball(0.078, eye, 0, 0, 0, 0.82, 1.18, 0.42), ball(0.024, new THREE.MeshBasicMaterial({ color: '#fff' }), 0.022, 0.035, 0.034)); e.rotation.y = s * 0.34; face.add(e); J.eyes.push(e)
    const b = mesh(new THREE.CapsuleGeometry(0.02, 0.12, 4, 10).rotateZ(Math.PI / 2 - s * 0.12), hair, ...on(s * 0.22, 0.17, 0.0)); b.rotation.y = s * 0.34; face.add(b)
    const q = mesh(new THREE.CircleGeometry(0.085, 24), blush, ...on(s * 0.34, -0.17, 0.008)); q.rotation.y = s * 0.6; q.castShadow = false; face.add(q)
  }
  face.add(ball(0.045, skin, ...on(0, -0.1, 0.005)))
  const arc = (r, a, x, y, turn = 0) => { const o = mesh(new THREE.TorusGeometry(r, 0.0145, 8, 26, a), line, ...on(x, y, 0.0)); o.rotation.z = Math.PI + (Math.PI - a) / 2 + turn; return o }
  if (c.mood === 'grin') { const s = new THREE.Shape(); s.absarc(0, 0, 0.12, Math.PI, Math.PI * 2); s.closePath(); const o = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }), std('#7a2e2a'), 0, -0.2, 0.545), t = mesh(new RoundedBoxGeometry(0.2, 0.034, 0.014, 2, 0.006), white, 0, -0.219, 0.556); face.add(o, t) } else if (c.mood === 'cat') face.add(arc(0.05, 2.7, -0.05, -0.2), arc(0.05, 2.7, 0.05, -0.2)); else if (c.mood === 'calm') face.add(mesh(new THREE.CapsuleGeometry(0.0145, 0.1, 4, 8).rotateZ(Math.PI / 2), line, ...on(0, -0.235, 0))); else face.add(arc(0.11, 1.9, 0, -0.155))
  if (c.beard === 'tache' || c.beard === 'full') for (const s of [-1, 1]) { const o = ball(0.075, hair, s * 0.065, -0.168, 0.565, 1.15, 0.42, 0.45); o.rotation.z = s * -0.25; H.add(o) }
  if (c.beard === 'full') { const o = cap(R * 1.035, hair, Math.PI * 0.66, Math.PI * 0.98); o.scale.set(1, 1.0, 0.97); o.rotation.x = -0.2; H.add(o); face.children.filter(m => m.material === line).forEach(m => { m.position.z += 0.05 }) }
  if (c.beard === 'stubble') H.add(ball(0.12, hair, 0, -0.42, 0.42, 1, 0.8, 0.6))
  if (c.glasses !== 'none') { const rim = std(c.glasses === 'shades' ? '#15161b' : '#2b2320', { roughness: 0.3 }), pane = c.glasses === 'shades' ? std('#101116', { roughness: 0.08, clearcoat: 1 }) : new THREE.MeshPhysicalMaterial({ color: '#fff', transparent: true, opacity: 0.16, roughness: 0.05 }); for (const s of [-1, 1]) { const o = new THREE.Group(), n = c.glasses === 'square' ? 4 : 36, r = c.glasses === 'shades' ? 0.155 : 0.145; o.add(mesh(new THREE.TorusGeometry(r, 0.016, 8, n).rotateZ(n === 4 ? Math.PI / 4 : 0), rim), mesh(new THREE.CircleGeometry(r, n).rotateZ(n === 4 ? Math.PI / 4 : 0), pane)); o.position.set(s * 0.215, -0.02, 0.625); o.rotation.y = s * 0.2; H.add(o); const t = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.56, 8).rotateX(Math.PI / 2), rim, s * 0.5, -0.01, 0.36); t.rotation.y = s * -0.42; H.add(t) } H.add(mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.13, 8).rotateZ(Math.PI / 2), rim, 0, 0, 0.632)) }

  hairdo(H, c, hair, R, J); headwear(H, c, hat, white, dark, R)

  // something in the hands
  const kit = new THREE.Group()
  if (c.hold === 'player') kit.add(mesh(new RoundedBoxGeometry(0.72, 0.42, 0.1, 4, 0.05), std('#5a4a9c', { roughness: 0.35 })), mesh(new THREE.PlaneGeometry(0.36, 0.27), new THREE.MeshBasicMaterial({ color: '#cfeed0' }), 0, 0, 0.052), mesh(new THREE.SphereGeometry(0.03, 12, 8), std('#c2396b'), 0.28, 0.03, 0.05), mesh(new RoundedBoxGeometry(0.1, 0.035, 0.03, 2, 0.01), dark, -0.27, 0.02, 0.055), mesh(new RoundedBoxGeometry(0.035, 0.1, 0.03, 2, 0.01), dark, -0.27, 0.02, 0.055))
  if (c.hold === 'ball') kit.add(mesh(new THREE.SphereGeometry(0.23, 32, 14, 0, 7, 0, Math.PI / 2), std('#c93a2c', { roughness: 0.3 })), mesh(new THREE.SphereGeometry(0.23, 32, 14, 0, 7, Math.PI / 2, Math.PI / 2), white), mesh(new THREE.CylinderGeometry(0.234, 0.234, 0.035, 36), dark), mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 20).rotateX(Math.PI / 2), white, 0, 0, 0.215))
  if (c.hold === 'book') { for (const s of [-1, 1]) { const o = mesh(new RoundedBoxGeometry(0.36, 0.5, 0.05, 2, 0.015), std('#8d3b2f'), s * 0.17, 0, 0), q = mesh(new THREE.BoxGeometry(0.32, 0.45, 0.03), white, s * 0.17, 0, 0.032); const h = new THREE.Group(); h.rotation.y = -s * 0.3; h.add(o, q); kit.add(h) } }
  if (c.hold === 'mug') { const m = std('#4a90a4', { roughness: 0.35, side: THREE.DoubleSide }); kit.add(lathe([[0.01, -0.15], [0.13, -0.15], [0.14, 0.15], [0.12, 0.15], [0.11, -0.1]], m), mesh(new THREE.TorusGeometry(0.08, 0.02, 8, 20), m, 0.17, 0, 0), mesh(new THREE.CircleGeometry(0.12, 24).rotateX(-Math.PI / 2), std('#4b2c1a', { roughness: 0.2 }), 0, 0.1, 0)) }
  if (kit.children.length) { kit.position.set(c.hold === 'mug' ? 0.3 : 0, c.hold === 'player' || c.hold === 'book' ? 0.62 : 0.5, 0.78); kit.rotation.x = c.hold === 'player' || c.hold === 'book' ? -0.75 : 0; chest.add(kit) }
  J.kit = kit; J.H = H

  const size = c.tall / 100; g.scale.set(size, size, size)
  return { group: g, joints: J, look: c, height: 4.25 * size, dispose: () => g.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.() }) }
}

function hairdo(H, c, hair, R, J) {
  const style = c.hair, hidden = c.hat === 'scarf', cover = ['cap', 'back', 'beanie', 'bucket'].includes(c.hat)
  if (style === 'bald' || hidden) return
  const add = (...a) => H.add(...a), shell = (k, from, to, tilt, sy = 0.97) => { const o = cap(R * k, hair, from, to); o.scale.set(1, sy, 0.97); o.rotation.x = tilt; add(o); return o }
  const lock = (x, y, z, r, sx, sy, sz, rz = 0, rx = 0) => { const o = ball(r, hair, x, y, z, sx, sy, sz); o.rotation.set(rx, 0, rz); add(o); return o }
  if (style === 'mohawk') { shell(1.02, 0, Math.PI * 0.5, -0.42); if (!cover) for (let i = 0; i < 7; i++) { const a = -0.75 + i * 0.4; lock(0, Math.cos(a) * 0.72, -Math.sin(a) * 0.66, 0.2, 0.42, 1.15, 0.8, 0, -a) } return }
  if (style === 'afro') { if (cover) { for (const s of [-1, 1]) lock(s * 0.6, -0.02, -0.12, 0.3, 0.8, 1.1, 1.1); lock(0, -0.08, -0.5, 0.42, 1.2, 0.9, 0.7); return } const o = ball(R * 1.36, hair, 0, 0.24, -0.36, 1.05, 0.95, 0.9); add(o); return }
  shell(1.055, 0, Math.PI * 0.56, -0.52) // the hair on the head itself
  if (!cover || style !== 'spikes') { // a fringe
    if (style === 'side') { lock(-0.2, 0.42, 0.44, 0.24, 1.5, 0.62, 0.62, 0.42); lock(0.32, 0.38, 0.38, 0.18, 1.1, 0.7, 0.7, -0.6) } else if (style === 'spikes' || style === 'curls') { /* their own below */ } else for (const [x, z, t] of [[-0.36, 0.38, 0.5], [-0.13, 0.5, 0.18], [0.12, 0.5, -0.18], [0.35, 0.38, -0.5]]) lock(x * (cover ? 0.86 : 1), cover ? 0.27 : 0.34, z, cover ? 0.14 : 0.17, 0.92, 0.85, 0.55, t)
  }
  if (style === 'short' || style === 'side') for (const s of [-1, 1]) lock(s * 0.57, 0.06, 0.06, 0.12, 0.55, 1.5, 1)
  if (style === 'bob' || style === 'long' || style === 'braids') {
    const o = mesh(new THREE.SphereGeometry(R * 1.12, 40, 24, 0.42 * 0 + Math.PI * 0.86, Math.PI * 1.28, Math.PI * 0.3, Math.PI * (style === 'bob' ? 0.42 : 0.38)), hair, 0, -0.02, -0.02); o.rotation.y = 0; add(o)
    for (const s of [-1, 1]) lock(s * 0.57, -0.16, 0.12, 0.17, 0.62, style === 'bob' ? 2.1 : 2.3, 1)
    if (style === 'long') { const b = mesh(new THREE.CapsuleGeometry(0.4, 0.95, 8, 26), hair, 0, -0.72, -0.42); b.scale.set(1.22, 1, 0.5); add(b) }
    if (style === 'bob') lock(0, -0.32, -0.34, 0.5, 1.06, 0.6, 0.66)
    if (style === 'braids') for (const s of [-1, 1]) { const b = new THREE.Group(); b.position.set(s * 0.53, -0.36, 0.12); for (let i = 0; i < 6; i++) b.add(ball(0.115 - i * 0.006, hair, (i % 2 ? 1 : -1) * 0.022, -i * 0.14, 0)); b.add(ball(0.07, std('#d8402f'), 0, -0.82, 0), ball(0.075, hair, 0, -0.93, 0, 0.8, 1.3, 0.8)); H.add(b) }
  }
  if (style === 'tail') { const t = new THREE.Group(); t.position.set(0, 0.3, -0.62); t.add(ball(0.11, std('#d8402f'), 0, 0, 0), ball(0.24, hair, 0, -0.14, -0.2, 0.9, 1.2, 0.9), ball(0.21, hair, 0, -0.46, -0.26, 0.85, 1.5, 0.8), ball(0.13, hair, 0, -0.82, -0.22, 0.8, 1.5, 0.75)); H.add(t); J.tail = t }
  if (style === 'buns') for (const s of [-1, 1]) lock(s * 0.44, 0.58, -0.12, 0.24, 1, 1, 1)
  if (style === 'curls') for (let i = 0; i < 46; i++) { const a = i * 2.39996, y = 1 - i / 46 * 1.18, q = Math.sqrt(Math.max(0, 1 - y * y)), x = Math.cos(a) * q, z = Math.sin(a) * q; if (z > 0.42 && y < 0.5) continue; if (cover && y > 0.42) continue; lock(x * 0.63, y * 0.62 + 0.03, z * 0.6 - 0.03, 0.17, 1, 1, 1) }
  if (style === 'spikes') { const cone = (x, y, z, l, tx, tz) => { const o = mesh(new THREE.ConeGeometry(0.17, l, 14), hair, x, y, z); o.rotation.set(tx, 0, tz); H.add(o) }; for (const [x, z, t] of [[-0.34, 0.4, 0.45], [-0.08, 0.5, 0.1], [0.2, 0.47, -0.3]]) cone(x, 0.36, z, 0.36, 2.75, t); if (!cover) for (let i = 0; i < 13; i++) { const a = i * 2.4, q = 0.12 + (i % 4) * 0.13, x = Math.cos(a) * q, z = Math.sin(a) * q - 0.12; cone(x, 0.66 - q * 0.42, z, 0.44, z * 1.2, -x * 1.5) } for (const s of [-1, 1]) cone(s * 0.58, 0.02, -0.05, 0.36, -0.4, s * -2.5) }
}
function headwear(H, c, hat, white, dark, R) {
  const w = c.hat, add = (...a) => H.add(...a)
  if (w === 'cap' || w === 'back') {
    const g = new THREE.Group(), dome = cap(R * 1.12, hat, 0, Math.PI * 0.47), front = mesh(new THREE.SphereGeometry(R * 1.128, 30, 16, Math.PI * 0.24, Math.PI * 0.52, Math.PI * 0.12, Math.PI * 0.34), white); dome.scale.set(1, 0.98, 0.98); front.scale.copy(dome.scale)
    const s = new THREE.Shape(); s.absellipse(0, 0, 0.5, 0.46, 0, Math.PI); s.closePath(); const bill = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 3, curveSegments: 30 }).rotateX(Math.PI / 2), hat, 0, 0.09, 0.52); bill.rotation.x = 0.16
    g.add(dome, front, bill, ball(0.06, hat, 0, R * 1.1, 0, 1, 0.6, 1)); const badge = mesh(new THREE.TorusGeometry(0.1, 0.026, 8, 30), hat, 0, 0.42, 0.585); badge.rotation.x = -0.6; g.add(badge)
    g.position.y = 0.1; g.rotation.x = w === 'cap' ? -0.1 : 0.08; if (w === 'back') g.rotation.y = Math.PI; add(g)
  }
  if (w === 'beanie') { const d = cap(R * 1.13, hat, 0, Math.PI * 0.46); d.scale.y = 1.1; d.position.y = 0.08; const f = mesh(new THREE.TorusGeometry(R * 1.09, 0.1, 14, 50).rotateX(Math.PI / 2), white, 0, 0.2, 0); f.scale.y = 1.25; const g = new THREE.Group(); g.add(d, f, ball(0.17, white, 0, 0.84, 0)); g.rotation.x = -0.16; add(g) }
  if (w === 'bucket') { const o = lathe([[0.02, 0.72], [0.44, 0.7], [0.52, 0.62], [0.66, 0.24], [0.94, 0.06], [0.95, 0.02], [0.66, 0.16]], hat); o.rotation.x = -0.12; add(o) }
  if (w === 'band') { const o = mesh(new THREE.CylinderGeometry(R * 1.055, R * 1.085, 0.15, 48, 1, true), hat, 0, 0.27, 0); o.rotation.x = -0.18; o.scale.z = 0.98; hat.side = THREE.DoubleSide; add(o); for (const s of [-1, 1]) { const t = mesh(new THREE.CapsuleGeometry(0.05, 0.3, 4, 10), hat, s * 0.09, 0.0, -0.68); t.rotation.z = s * 0.35; add(t) } }
  if (w === 'phones') { add(mesh(new THREE.TorusGeometry(R * 1.13, 0.05, 10, 44, Math.PI), hat, 0, 0, 0)); for (const s of [-1, 1]) add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.15, 30).rotateZ(Math.PI / 2), hat, s * 0.68, -0.04, 0), mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 30).rotateZ(Math.PI / 2), dark, s * 0.6, -0.04, 0)) }
  if (w === 'scarf') { const o = mesh(new THREE.SphereGeometry(R * 1.09, 48, 30, Math.PI * 0.83, Math.PI * 1.34, 0, Math.PI), hat); o.scale.set(1, 1.02, 1); add(o); const t = cap(R * 1.09, hat, 0, Math.PI * 0.3); t.scale.set(1, 1.02, 1); add(t); const n = mesh(new THREE.TorusGeometry(0.4, 0.17, 14, 44).rotateX(Math.PI / 2 + 0.15), hat, 0, -0.56, 0.0); add(n, mesh(new THREE.TorusGeometry(0.565, 0.05, 10, 60), hat, 0, 0.0, 0.25)) }
  if (w === 'crown') { const gold = std(c.hatColor === '#d8402f' ? '#e2b33c' : c.hatColor, { metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide }); const g = new THREE.Group(); g.add(mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.16, 40, 1, true), gold)); for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.add(mesh(new THREE.ConeGeometry(0.1, 0.22, 4), gold, Math.sin(a) * 0.41, 0.17, Math.cos(a) * 0.41), ball(0.04, std('#d8402f', { roughness: 0.15 }), Math.sin(a) * 0.415, 0.02, Math.cos(a) * 0.415)) } g.position.set(0.06, 0.68, 0); g.rotation.z = -0.14; add(g) }
}

// ---- how they stand and move --------------------------------------------------------------

// s: { t (seconds), walk (0 to 1), wave (0 to 1), eyeX, eyeY, night }
export function pose(p, s) {
  const J = p.joints, c = p.look, br = Math.sin(s.t * 1.7), w = s.walk, st = Math.sin(s.t * 9), hold = c.hold !== 'none' && !s.wave
  J.hips.position.y = 1.5 + br * 0.008 + w * Math.abs(st) * 0.06; J.hips.rotation.z = Math.sin(s.t * 0.55) * 0.018 * (1 - w); J.chest.rotation.set(br * 0.012 + w * 0.05, 0, -J.hips.rotation.z * 0.8)
  J.legL.rotation.x = st * 0.6 * w; J.legR.rotation.x = -st * 0.6 * w; J.legL.rotation.z = -0.03; J.legR.rotation.z = 0.03
  const two = hold && c.hold !== 'mug', reach = c.hold === 'ball' ? -0.75 : -0.72
  J.armL.rotation.set(two ? reach : -st * 0.55 * w + br * 0.015, two ? 0.28 : 0, two ? 0.02 : -0.13 - br * 0.012); J.elbowL.rotation.set(two ? -1.05 : -0.18 - w * 0.5, two ? 0.35 : 0, 0)
  const v = s.wave
  J.armR.rotation.set(hold ? reach : (st * 0.55 * w + br * 0.015) * (1 - v), hold ? -0.28 : 0, hold ? -0.02 : (0.13 + br * 0.012) * (1 - v) + v * 2.55); J.elbowR.rotation.set((hold ? -1.05 : -0.18 - w * 0.5) * (1 - v), hold ? -0.35 : 0, v * (0.35 + Math.sin(s.t * 11) * 0.4))
  J.head.rotation.set(-s.eyeY * 0.22 + (hold && c.hold !== 'ball' && c.hold !== 'mug' ? 0.2 : 0) + br * 0.008, s.eyeX * 0.55, Math.sin(s.t * 0.7) * 0.025 + v * 0.1)
  const b = s.t % 4.3, shut = b < 0.14 ? Math.sin(b / 0.14 * Math.PI) : 0; for (const e of J.eyes) e.scale.y = Math.max(0.08, (1 - shut) * (s.night ? 0.8 : 1))
  if (J.tail) J.tail.rotation.set(br * 0.03 + w * 0.2, 0, Math.sin(s.t * 1.3) * 0.05 + st * w * 0.2)
  J.kit.visible = !v || c.hold === 'none'; if (c.hold === 'ball') J.kit.position.y = 0.5 + Math.abs(Math.sin(s.t * 1.2)) ** 6 * 0.0
}
