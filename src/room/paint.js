// Pictures drawn in code: wood, wallpaper, rugs, and the printed faces of a box.
import * as THREE from 'three'

export function rng(seed) { // the same shelf looks the same every time
  let a = seed >>> 0
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
export function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d'); draw(g, w, h); return c
}
export function texture(c, { repeat, color = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c)
  if (color) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = aniso
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat) }
  return t
}
const mix = (a, b, t) => { const x = new THREE.Color(a), y = new THREE.Color(b); return '#' + x.lerp(y, t).getHexString() }

// Grain runs along x.
export function wood(base, dark, seed = 1, w = 1024, h = 256) {
  const r = rng(seed)
  return canvas(w, h, g => {
    g.fillStyle = base; g.fillRect(0, 0, w, h)
    for (let i = 0; i < 9; i++) { // broad bands of tone
      const y = r() * h, t = 14 + r() * 60, l = g.createLinearGradient(0, y - t, 0, y + t)
      l.addColorStop(0, dark + '00'); l.addColorStop(0.5, dark + (r() < 0.5 ? '2e' : '1c')); l.addColorStop(1, dark + '00')
      g.fillStyle = l; g.fillRect(0, y - t, w, t * 2)
    }
    const knots = Array.from({ length: 2 }, () => [r() * w, r() * h, 16 + r() * 26])
    for (let i = 0; i < h * 0.62; i++) {
      const y0 = r() * h, amp = 1 + r() * 4, f = 0.002 + r() * 0.005, p = r() * 9
      g.strokeStyle = dark; g.globalAlpha = 0.05 + r() * 0.16; g.lineWidth = 0.5 + r() * 1.5
      g.beginPath()
      for (let x = 0; x <= w; x += 16) {
        let y = y0 + Math.sin(x * f + p) * amp
        for (const [kx, ky, k] of knots) { const d = Math.hypot((x - kx) / 2.6, y - ky); if (d < k * 2) y += Math.sign(y - ky || 1) * (k * 2 - d) * 0.36 }
        x ? g.lineTo(x, y) : g.moveTo(x, y)
      }
      g.stroke()
    }
    g.globalAlpha = 0.1; g.fillStyle = dark
    for (let i = 0; i < 700; i++) g.fillRect(r() * w, r() * h, 3 + r() * 14, 0.7)
    g.globalAlpha = 1
  })
}

export function planks(base, dark, seed) {
  const one = [0, 1, 2, 3].map(i => wood(mix(base, i % 2 ? '#ffffff' : dark, 0.04 + i * 0.035), dark, seed + i, 1024, 128)), r = rng(seed)
  return canvas(1024, 1024, (g, w, h) => {
    for (let i = 0; i < 8; i++) {
      const off = r() * w, c = one[Math.floor(r() * 4)]
      g.drawImage(c, off, i * 128); g.drawImage(c, off - w, i * 128)
      g.fillStyle = '#0006'; g.fillRect(0, i * 128, w, 2.5); g.fillRect(off, i * 128, 2.5, 128)
      g.fillStyle = '#ffffff12'; g.fillRect(0, i * 128 + 3, w, 1.5)
    }
  })
}

export function paper(wall, line, kind) { // wallpaper: quiet stripes, or small sprigs
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = wall; g.fillRect(0, 0, w, h)
    const r = rng(8)
    if (kind === 'stripe') { g.fillStyle = line + '38'; for (let i = 0; i < 4; i++) g.fillRect(i * 64, 0, 32, h); g.fillStyle = line + '66'; for (let i = 0; i < 4; i++) { g.fillRect(i * 64 + 4, 0, 1.5, h); g.fillRect(i * 64 + 27, 0, 1.5, h) } } else {
      const sprig = (x, y) => { g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = line + '80'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 22); g.quadraticCurveTo(3, 0, 0, -20); g.stroke(); for (const [a, b, s] of [[-7, 8, -0.7], [7, 2, 0.7], [-6, -8, -0.6], [5, -13, 0.6], [0, -24, 0]]) { g.beginPath(); g.ellipse(a, b, 3.6, 7.5, s, 0, 7); g.fill() } g.restore() }
      for (const [x, y] of [[64, 64], [192, 192]]) sprig(x, y)
    }
    for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? '#ffffff08' : '#00000009'; g.fillRect(r() * w, r() * h, 1.6, 1.6) }
  })
}

export function rug(a, b, c) {
  return canvas(1024, 512, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h)
    g.strokeStyle = b; g.lineWidth = 26; g.strokeRect(34, 34, w - 68, h - 68)
    g.strokeStyle = c; g.lineWidth = 7; g.strokeRect(66, 66, w - 132, h - 132)
    for (let i = 0; i < 7; i++) { const x = 176 + i * 112; g.fillStyle = i % 2 ? b : c; g.beginPath(); g.moveTo(x, h / 2 - 78); g.lineTo(x + 46, h / 2); g.lineTo(x, h / 2 + 78); g.lineTo(x - 46, h / 2); g.fill(); g.fillStyle = a; g.beginPath(); g.arc(x, h / 2, 13, 0, 7); g.fill() }
    const r = rng(5)
    for (let i = 0; i < 15000; i++) { g.fillStyle = r() < 0.5 ? '#ffffff0c' : '#0000000f'; g.fillRect(r() * w, r() * h, 1.5, 4) }
  })
}

export function sky(night) {
  return canvas(256, 384, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h)
    for (const [s, c] of night ? [[0, '#0b1230'], [0.7, '#27336b'], [1, '#4a4a86']] : [[0, '#7cc0ea'], [0.65, '#d5ecf5'], [1, '#fdeec9']]) l.addColorStop(s, c)
    g.fillStyle = l; g.fillRect(0, 0, w, h)
    const r = rng(3)
    if (night) { for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; g.fillRect(r() * w, r() * h * 0.7, 1.6, 1.6) } g.fillStyle = '#fdf6d8'; g.beginPath(); g.arc(180, 84, 25, 0, 7); g.fill(); g.fillStyle = '#131c41'; g.beginPath(); g.arc(170, 77, 22, 0, 7); g.fill() } else { g.fillStyle = '#fffffff0'; for (const [x, y, s] of [[66, 90, 1], [196, 150, 0.8]]) for (const [a, b, q] of [[0, 0, 24], [26, 5, 19], [-26, 6, 17], [10, -13, 18]]) { g.beginPath(); g.arc(x + a * s, y + b * s, q * s, 0, 7); g.fill() } }
    g.fillStyle = night ? '#141c33' : '#7da46a'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, 316); g.bezierCurveTo(70, 276, 120, 330, 170, 306); g.bezierCurveTo(210, 288, 240, 300, w, 296); g.lineTo(w, h); g.fill()
    g.fillStyle = night ? '#0c1326' : '#5b8752'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, 352); g.bezierCurveTo(60, 334, 150, 368, w, 336); g.lineTo(w, h); g.fill()
  })
}

export const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`

function cover(g, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height), iw = w / k, ih = h / k
  g.imageSmoothingEnabled = img.width > w * 0.9
  g.drawImage(img, (img.width - iw) / 2, (img.height - ih) / 2, iw, ih, x, y, w, h)
  g.imageSmoothingEnabled = true
}
// Breaks a title over lines and shrinks it until it fits.
function fit(g, text, w, lines, size, font, weight = 600) {
  for (let s = size; s > 14; s -= 2) {
    g.font = `${weight} ${s}px ${font}`
    const out = []; let cur = ''
    for (const word of text.split(/\s+/)) { const t = cur ? `${cur} ${word}` : word; if (g.measureText(t).width > w && cur) { out.push(cur); cur = word } else cur = t }
    out.push(cur)
    if (out.length <= lines && out.every(l => g.measureText(l).width <= w)) return { lines: out, size: s }
  }
  let t = text; while (t && g.measureText(t + '…').width > w) t = t.slice(0, -1)
  return { lines: [t + '…'], size: 14 }
}
export const splitTitle = t => { const m = t.match(/^(pok[eé]mon)[\s:-]+(.+)$/i); return m ? [m[1], m[2]] : ['', t] }

// The front of a box, wide like an old cartridge game's.
export function front(b, art, whole, font) {
  const W = 840, H = 600
  return canvas(W, H, g => {
    const { h, s } = b.tone, dark = hsl(h, s, 17), mid = hsl(h, s, 32), pop = hsl(h, Math.max(s, 20) + 12, 52)
    if (whole) { cover(g, whole, 0, 0, W, H); return edge(g, W, H) }
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, hsl(h, s, 46)); bg.addColorStop(1, dark)
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    const [small, name] = splitTitle(b.title), band = 118
    if (art) cover(g, art, 0, 0, W - band, H)
    else { // no picture yet: a landscape in the box's own colour
      g.fillStyle = hsl(h, 45, 82); g.beginPath(); g.arc(520, 190, 84, 0, 7); g.fill()
      for (const [y, l, a] of [[360, 38, 60], [430, 28, 44], [505, 19, 30]]) { g.fillStyle = hsl(h, s, l); g.beginPath(); g.moveTo(0, H); g.lineTo(0, y); for (let x = 0; x <= W; x += 20) g.lineTo(x, y + Math.sin(x / 90 + y) * a * 0.6 + Math.sin(x / 41) * a * 0.24); g.lineTo(W, H); g.fill() }
    }
    // name plate over the foot of the picture
    const f = fit(g, name, W - band - 84, 2, 66, font), lh = f.size * 1.06, ph = f.lines.length * lh + (small ? 40 : 18) + 30
    const sh = g.createLinearGradient(0, H - ph - 90, 0, H); sh.addColorStop(0, dark.replace(')', ' / 0)')); sh.addColorStop(0.5, dark.replace(')', ' / .84)')); sh.addColorStop(1, dark.replace(')', ' / .97)'))
    g.fillStyle = sh; g.fillRect(0, H - ph - 90, W - band, ph + 90)
    g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'
    let y = H - 34 - (f.lines.length - 1) * lh
    if (small) { g.font = `500 30px ${font}`; g.globalAlpha = 0.88; g.fillText(small, 42, y - f.size * 0.86); g.globalAlpha = 1 }
    g.font = `600 ${f.size}px ${font}`; for (const l of f.lines) { g.fillText(l, 40, y); y += lh }
    // the curved band down the right side
    g.fillStyle = mid; g.beginPath(); g.moveTo(W - band - 6, 0); g.quadraticCurveTo(W - band + 48, H / 2, W - band - 6, H); g.lineTo(W, H); g.lineTo(W, 0); g.fill()
    g.strokeStyle = pop; g.lineWidth = 7; g.beginPath(); g.moveTo(W - band - 6, 0); g.quadraticCurveTo(W - band + 48, H / 2, W - band - 6, H); g.stroke()
    g.save(); g.translate(W - 32, H - 34); g.rotate(-Math.PI / 2); g.fillStyle = '#fff'; g.font = `600 40px ${font}`; g.fillText(b.band || 'RPG MAKER XP', 0, 0, 420); g.restore()
    mark(g, W - 48, 58, 30)
    edge(g, W, H)
  })
}
function mark(g, x, y, r) { // round emblem: two halves and a button
  g.save(); g.translate(x, y); g.lineWidth = r * 0.17; g.strokeStyle = '#fff'
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.beginPath(); g.moveTo(-r, 0); g.lineTo(-r * 0.36, 0); g.moveTo(r * 0.36, 0); g.lineTo(r, 0); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.34, 0, 7); g.stroke(); g.restore()
}
function edge(g, W, H) { // worn, slightly lighter card edges
  g.strokeStyle = '#ffffff30'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, W - 3, H - 3)
  const l = g.createLinearGradient(0, 0, W, H); l.addColorStop(0, '#ffffff1f'); l.addColorStop(0.4, '#ffffff00'); l.addColorStop(1, '#00000026'); g.fillStyle = l; g.fillRect(0, 0, W, H)
}

export function strip(b, font, W, H, upright) { // spine or long edge with the title on it
  return canvas(W, H, g => {
    const { h, s } = b.tone
    g.fillStyle = hsl(h, s, 27); g.fillRect(0, 0, W, H)
    g.fillStyle = hsl(h, Math.max(s, 20) + 12, 50)
    if (upright) { g.fillRect(0, 0, W, 16); g.fillRect(0, H - 16, W, 16); g.translate(W / 2, H / 2); g.rotate(-Math.PI / 2) } else { g.fillRect(0, 0, 16, H); g.fillRect(W - 16, 0, 16, H); g.translate(W / 2, H / 2) }
    const long = Math.max(W, H), f = fit(g, b.title, long - 150, 1, Math.min(W, H) * 0.52, font)
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.lines[0], 0, 4)
  })
}

export function back(b, shots, font, body) {
  const W = 840, H = 600
  return canvas(W, H, g => {
    const { h, s } = b.tone, l = g.createLinearGradient(0, 0, W, H); l.addColorStop(0, hsl(h, s, 31)); l.addColorStop(1, hsl(h, s, 15))
    g.fillStyle = l; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.textBaseline = 'top'
    const wide = shots.length ? 500 : W - 88, f = fit(g, b.title, wide, 2, 46, font)
    let y = 40; for (const t of f.lines) { g.fillText(t, 44, y); y += f.size * 1.1 }
    y += 16; g.font = `400 24px ${body}`; g.globalAlpha = 0.93
    const text = b.synopsis || 'Nothing is written on the back of this box yet. Look the game up, or write something under Edit.'
    out: for (const para of text.split(/\n+/)) {
      let cur = ''
      for (const word of para.split(/\s+/)) {
        const t = cur ? `${cur} ${word}` : word
        if (g.measureText(t).width <= wide) { cur = t; continue }
        if (y > H - 128) { g.fillText(cur + '…', 44, y); break out }
        g.fillText(cur, 44, y); y += 33; cur = word
      }
      g.fillText(cur, 44, y); y += 44; if (y > H - 100) break
    }
    g.globalAlpha = 1
    shots.slice(0, 3).forEach((i, n) => { const x = 584, q = 40 + n * 166; g.fillStyle = '#fff'; g.fillRect(x - 4, q - 4, 220, 158); cover(g, i, x, q, 212, 150) })
    g.fillStyle = '#ffffff30'; g.fillRect(44, H - 74, shots.length ? 500 : W - 88, 2); g.fillStyle = '#ffffffd0'; g.font = `500 22px ${font}`; g.fillText(b.developer ? `Made by ${b.developer}` : b.kind || 'Made with RPG Maker XP', 44, H - 56, 500)
    edge(g, W, H)
  })
}

export function plate(title, font) { // little brass name plate on the shelf edge
  return canvas(512, 56, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#f2dfa6'); l.addColorStop(0.5, '#d9b968'); l.addColorStop(1, '#b8923f')
    g.fillStyle = l; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, 9); g.fill(); g.strokeStyle = '#7c5c1c'; g.lineWidth = 2; g.stroke()
    const f = fit(g, title, w - 60, 1, 34, font); g.fillStyle = '#33240a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.lines[0], w / 2, h / 2 + 2)
    for (const x of [15, w - 15]) { g.fillStyle = '#7c5c1c'; g.beginPath(); g.arc(x, h / 2, 4, 0, 7); g.fill() }
  })
}

export function sticker(b, art, whole, font, W = 512, H = 440) { // the label of a cartridge or disc
  const disc = W === H
  return canvas(W, H, (g, w, h) => {
    g.fillStyle = hsl(b.tone.h, b.tone.s, 24); g.fillRect(0, 0, w, h)
    const foot = Math.round(h * (disc ? 0.3 : 0.22))
    if (whole || art) cover(g, whole || art, 0, 0, w, whole || disc ? h : h - foot)
    if (!whole) {
      if (disc && art) { g.fillStyle = hsl(b.tone.h, b.tone.s, 14).replace(')', ' / .72)'); g.fillRect(0, h - foot, w, foot) }
      const f = fit(g, splitTitle(b.title)[1], w * (disc ? 0.62 : 0.9), 1, 54, font); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.lines[0], w / 2, disc ? h - foot * 0.66 : art ? h - foot / 2 : h / 2)
    }
    if (!disc) { g.strokeStyle = '#ffffff40'; g.lineWidth = 5; g.strokeRect(2.5, 2.5, w - 5, h - 5) }
  })
}
