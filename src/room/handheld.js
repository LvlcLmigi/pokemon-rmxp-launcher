// The handheld, its cartridge, and a box that can be opened.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { BOX } from './furniture.js'
import { canvas, texture } from './paint.js'

export const SCREEN = { w: 1.84, h: 1.38, z: 0.1735 }
export const BODY = { w: 3.12, h: 1.78 }

const std = o => new THREE.MeshPhysicalMaterial({ roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.35, envMapIntensity: 0.7, ...o })
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
const rounded = (w, h, r) => { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s }
const slab = (shape, depth, bevel) => { const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 5, curveSegments: 28 }); g.translate(0, 0, -depth / 2 + bevel); return g }

export function handheld(font) {
  const g = new THREE.Group()
  const shell = std({ color: '#5a4a9c' }), deep = std({ color: '#3a2f6b', roughness: 0.5 }), black = std({ color: '#14151a', roughness: 0.22, clearcoat: 1 }), key = std({ color: '#2a2c33', roughness: 0.45 }), pink = std({ color: '#c2396b' })
  // Body: a rounded slab that swells a little where the hands go
  const { w: W, h: H } = BODY, s = new THREE.Shape()
  s.moveTo(-W / 2 + 0.5, H / 2); s.lineTo(W / 2 - 0.5, H / 2); s.bezierCurveTo(W / 2 - 0.12, H / 2, W / 2, H / 2 - 0.2, W / 2, 0.14); s.bezierCurveTo(W / 2 + 0.02, -H / 2 + 0.22, W / 2 - 0.2, -H / 2 - 0.02, W / 2 - 0.55, -H / 2)
  s.bezierCurveTo(0.7, -H / 2 + 0.05, -0.7, -H / 2 + 0.05, -W / 2 + 0.55, -H / 2); s.bezierCurveTo(-W / 2 + 0.2, -H / 2 - 0.02, -W / 2 - 0.02, -H / 2 + 0.22, -W / 2, 0.14); s.bezierCurveTo(-W / 2, H / 2 - 0.2, -W / 2 + 0.12, H / 2, -W / 2 + 0.5, H / 2)
  g.add(mesh(slab(s, 0.32, 0.055), shell))
  const seam = mesh(slab(s, 0.05, 0.004), deep); seam.scale.set(1.004, 1.007, 1); g.add(seam)
  g.add(mesh(slab(rounded(2.1, 1.58, 0.13), 0.03, 0.01), black, 0, 0, 0.158))
  // Screen
  const face = canvas(640, 480, () => {}), tex = texture(face), screen = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); screen.position.z = SCREEN.z + 0.0012; g.add(screen)
  const label = texture(canvas(640, 48, (c, w, h) => { c.fillStyle = '#c9c3e6'; c.font = `500 30px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('F A N G A M E   S H E L F', w / 2, h / 2) }))
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.054), new THREE.MeshBasicMaterial({ map: label, transparent: true })).translateY(-0.74).translateZ(0.1755))
  // Controls
  const x = 1.3, dish = mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.02, 48).rotateX(Math.PI / 2), deep, -x, 0.2, 0.156); g.add(dish)
  const pad = new THREE.Group(); pad.add(mesh(new RoundedBoxGeometry(0.115, 0.36, 0.08, 3, 0.02), key), mesh(new RoundedBoxGeometry(0.36, 0.115, 0.08, 3, 0.02), key), mesh(new THREE.SphereGeometry(0.06, 20, 12), deep, 0, 0, 0.0)); pad.position.set(-x, 0.2, 0.185); g.add(pad)
  const btn = {}
  for (const [n, bx, by] of [['a', x + 0.09, 0.27], ['b', x - 0.1, 0.09]]) {
    g.add(mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.02, 40).rotateX(Math.PI / 2), deep, bx, by, 0.156))
    btn[n] = mesh(new THREE.CylinderGeometry(0.082, 0.088, 0.075, 40).rotateX(Math.PI / 2), pink, bx, by, 0.185); g.add(btn[n])
    const t = texture(canvas(64, 64, c => { c.fillStyle = '#ffd3e2'; c.font = `600 46px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n.toUpperCase(), 32, 35) }))
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.09), new THREE.MeshBasicMaterial({ map: t, transparent: true })).translateX(bx).translateY(by).translateZ(0.2235))
  }
  for (const [px, py] of [[-x + 0.05, -0.28], [-x + 0.05, -0.42]]) { const p = mesh(new THREE.CapsuleGeometry(0.028, 0.12, 6, 14).rotateZ(Math.PI / 2 - 0.3), key, px, py, 0.166); g.add(p) }
  for (let i = 0; i < 5; i++) g.add(mesh(new THREE.CapsuleGeometry(0.011, 0.2, 4, 10).rotateZ(-0.35), deep, x - 0.12 + i * 0.065, -0.4 + i * 0.022, 0.158))
  for (const s2 of [-1, 1]) g.add(mesh(new RoundedBoxGeometry(0.62, 0.11, 0.2, 3, 0.04), key, s2 * 1.08, H / 2 - 0.005, -0.02))
  const led = new THREE.MeshStandardMaterial({ color: '#3a1512', emissive: '#ff4a35', emissiveIntensity: 0 }); g.add(mesh(new THREE.SphereGeometry(0.026, 18, 12), led, -x, 0.6, 0.158))
  g.add(mesh(new THREE.BoxGeometry(1.08, 0.025, 0.17), new THREE.MeshBasicMaterial({ color: '#050507' }), 0, H / 2 + 0.001, -0.05))

  const c = face.getContext('2d')
  // What the screen shows: off, then a small start-up of our own, then waiting for the game.
  function show(kind, t = 0, text = '') {
    const w = 640, h = 480
    if (kind === 'off') { const l = c.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#23272b'); l.addColorStop(0.45, '#15181b'); l.addColorStop(1, '#0d0f11'); c.fillStyle = l; c.fillRect(0, 0, w, h) } else if (kind === 'boot') {
      const k = Math.min(1, t / 0.12); c.fillStyle = `rgb(${20 + 210 * k},${26 + 214 * k},${24 + 190 * k})`; c.fillRect(0, 0, w, h)
      const drop = Math.min(1, t / 0.62), y = -60 + (h / 2 + 60) * drop
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 62px ${font}`; c.fillStyle = drop < 1 ? '#6d6a9c' : '#3b2f86'; c.fillText('Fangame Shelf', w / 2, y)
      if (t > 0.66) { c.globalAlpha = Math.min(1, (t - 0.66) / 0.1); c.font = `500 27px ${font}`; c.fillStyle = '#5a5488'; c.fillText(text, w / 2, h / 2 + 62, 580); c.globalAlpha = 1 }
      if (t > 0.92) { c.fillStyle = `rgba(0,0,0,${Math.min(1, (t - 0.92) / 0.08)})`; c.fillRect(0, 0, w, h) }
    } else { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); if (text) { c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `500 30px ${font}`; c.fillStyle = '#b9c4d6'; text.split('\n').forEach((l, i, a) => c.fillText(l, w / 2, h / 2 + (i - (a.length - 1) / 2) * 42, 590)) } }
    if (kind === 'boot') { c.fillStyle = '#0000000a'; for (let i = 0; i < h; i += 3) c.fillRect(0, i, w, 1) }
    led.emissiveIntensity = kind === 'off' ? 0 : 2.4
    tex.needsUpdate = true
  }
  show('off')
  return { group: g, show, pad, btn }
}

export function cartridge(label, color) {
  const g = new THREE.Group(), body = std({ color, roughness: 0.5 }), dark = std({ color: '#1c1d22', roughness: 0.6 })
  const W = 1.02, H = 1.1, s = new THREE.Shape(); s.moveTo(-W / 2, -H / 2); s.lineTo(W / 2, -H / 2); s.lineTo(W / 2, H / 2 - 0.2); s.lineTo(W / 2 - 0.06, H / 2 - 0.14); s.lineTo(W / 2 - 0.06, H / 2); s.lineTo(-W / 2 + 0.06, H / 2); s.lineTo(-W / 2 + 0.06, H / 2 - 0.14); s.lineTo(-W / 2, H / 2 - 0.2); s.lineTo(-W / 2, -H / 2)
  g.add(mesh(slab(s, 0.14, 0.018), body))
  g.add(mesh(new THREE.PlaneGeometry(0.8, 0.69), new THREE.MeshStandardMaterial({ map: texture(label), roughness: 0.42 }), 0, -0.06, 0.0712))
  for (let i = 0; i < 3; i++) g.add(mesh(new RoundedBoxGeometry(0.62 - i * 0.07, 0.022, 0.02, 2, 0.008), dark, 0, H / 2 - 0.055 - i * 0.042, 0.066))
  for (let i = 0; i < 12; i++) g.add(mesh(new THREE.BoxGeometry(0.045, 0.08, 0.004), new THREE.MeshStandardMaterial({ color: '#e0b95a', metalness: 0.9, roughness: 0.3 }), -0.37 + i * 0.067, -H / 2 + 0.05, -0.071))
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
