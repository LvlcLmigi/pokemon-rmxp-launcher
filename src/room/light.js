// The time of day: what the sun, the lamps and the view from the window do at each hour.
import * as THREE from 'three'
import { canvas, rng } from './paint.js'

// hour: sun colour, sun strength, how high it stands, sky light, room light, lamps (0 to 1), sky from top to bottom
const DAY = [
  [0, '#a3b2ff', 0.86, 13, 0.36, 0.2, 1, ['#070c24', '#18224f', '#2d3568']],
  [5, '#a3b2ff', 0.86, 13, 0.36, 0.2, 1, ['#0b1231', '#27336b', '#59508c']],
  [6.6, '#ffb48c', 1.35, 6, 0.36, 0.2, 0.75, ['#4a5f9e', '#e59a8f', '#ffd9a0']],
  [8.5, '#ffe6bd', 2.1, 10, 0.5, 0.25, 0.35, ['#69aee0', '#c4e2ef', '#fdeec9']],
  [13, '#fff4e0', 2.55, 13, 0.6, 0.3, 0.22, ['#5aaae6', '#bfe3f5', '#eef8f4']],
  [16.5, '#ffe9c4', 2.3, 10, 0.52, 0.27, 0.32, ['#6db0dd', '#d5e6e6', '#fde6b4']],
  [18.7, '#ff9c5e', 1.7, 6, 0.38, 0.21, 0.8, ['#4d5596', '#e8835f', '#ffc877']],
  [20.2, '#b09ae6', 1.0, 9, 0.36, 0.2, 1, ['#1b2150', '#5a4a8a', '#c9708a']],
  [21.8, '#a3b2ff', 0.86, 13, 0.36, 0.2, 1, ['#0a1030', '#1f2a5e', '#3b3f78']],
  [24, '#a3b2ff', 0.86, 13, 0.36, 0.2, 1, ['#070c24', '#18224f', '#2d3568']]
]
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t)
export function at(hour) {
  const h = ((hour % 24) + 24) % 24, i = Math.max(0, DAY.findIndex(d => d[0] > h) - 1), a = DAY[i], b = DAY[i + 1], t = (h - a[0]) / (b[0] - a[0]), n = k => a[k] + (b[k] - a[k]) * t
  return { hour: h, sun: mix(a[1], b[1], t), power: n(2), high: n(3), hemi: n(4), fill: n(5), lamp: n(6), sky: a[7].map((c, k) => '#' + mix(c, b[7][k], t).getHexString()), dark: Math.max(0, Math.min(1, (n(6) - 0.6) / 0.4)) }
}
export const CLOCKS = { auto: 'Follow my clock', fast: 'Keep moving', dawn: 'Always morning', day: 'Always midday', dusk: 'Always sunset', night: 'Always night' }
export function hourOf(clock, minutes = 24, now = new Date()) {
  const fixed = { dawn: 6.9, day: 13, dusk: 18.6, night: 23 }[clock]
  return fixed ?? (clock === 'fast' ? now.getTime() / 60000 / Math.max(1, minutes) * 24 % 24 : now.getHours() + now.getMinutes() / 60)
}

// ---- the view -------------------------------------------------------------------------

export const VIEWS = { hills: 'Green hills', sea: 'The sea', city: 'A city', peaks: 'Mountains', forest: 'A forest', snow: 'Snow' }
const LAND = { hills: ['#7da46a', '#5b8752'], sea: ['#3f86ad', '#d9c594'], city: ['#77879c', '#4b586d'], peaks: ['#8b93ad', '#5e7a58'], forest: ['#4c7f56', '#2f5c41'], snow: ['#dfe8f2', '#c3d2e4'] }
export function view(day, kind = 'hills') {
  return canvas(256, 448, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h * 0.86); day.sky.forEach((c, i) => l.addColorStop([0, 0.6, 1][i], c)); g.fillStyle = l; g.fillRect(0, 0, w, h)
    const r = rng(3), dim = c => { const q = new THREE.Color(c).multiply(new THREE.Color().setScalar(0.24 + 0.76 * (1 - day.dark))); if (day.dark) q.lerp(new THREE.Color('#1a2450'), day.dark * 0.45); return '#' + q.getHexString() }
    if (day.dark > 0.05) for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${(0.3 + r() * 0.7) * day.dark})`; g.fillRect(r() * w, r() * h * 0.62, 1.7, 1.7) }
    // The sun by day and the moon by night cross the window from left to right.
    const night = day.hour < 6 || day.hour > 20, p = night ? ((day.hour + 4) % 24) / 10 : (day.hour - 6) / 14, x = 20 + p * (w - 40), y = 250 - Math.sin(p * Math.PI) * 175
    if (night) { g.fillStyle = '#fdf6d8'; g.beginPath(); g.arc(x, y, 21, 0, 7); g.fill(); g.fillStyle = day.sky[0]; g.beginPath(); g.arc(x - 9, y - 6, 18, 0, 7); g.fill() } else { const c = g.createRadialGradient(x, y, 6, x, y, 70); c.addColorStop(0, '#fffbe6'); c.addColorStop(0.26, '#fff0bdd0'); c.addColorStop(1, '#fff0bd00'); g.fillStyle = c; g.fillRect(0, 0, w, h) }
    if (kind !== 'snow') { g.fillStyle = `rgba(255,255,255,${0.88 - day.dark * 0.78})`; for (const [cx, cy, s] of [[66, 96, 1], [196, 166, 0.8]]) for (const [a, b, q] of [[0, 0, 24], [26, 5, 19], [-26, 6, 17], [10, -13, 18]]) { g.beginPath(); g.arc(cx + a * s, cy + b * s, q * s, 0, 7); g.fill() } }
    const [far, near] = LAND[kind] || LAND.hills, lit = `rgba(255,214,122,${day.dark})`
    const ridge = (y0, a, f, c) => { g.fillStyle = dim(c); g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= w; i += 4) g.lineTo(i, y0 + Math.sin(i / f + y0) * a + Math.sin(i / f * 2.3) * a * 0.3); g.lineTo(w, h); g.fill() }
    if (kind === 'sea') { g.fillStyle = dim(far); g.fillRect(0, 318, w, h); g.fillStyle = `rgba(255,255,255,${0.35 - day.dark * 0.15})`; for (let i = 0; i < 46; i++) g.fillRect(r() * w, 322 + r() * 88, 10 + r() * 26, 1.6); g.fillStyle = dim('#f4f1ea'); g.beginPath(); g.moveTo(170, 306); g.lineTo(170, 268); g.lineTo(198, 306); g.fill(); g.fillStyle = dim('#a8452f'); g.fillRect(158, 308, 44, 9); ridge(420, 5, 40, near) }
    if (kind === 'city') for (const [n, base, c] of [[9, 268, far], [7, 322, near]]) for (let i = 0; i < n; i++) { const bw = w / n + 5, bx = i * w / n - 2, by = base + (r() - 0.5) * 92; g.fillStyle = dim(c); g.fillRect(bx, by, bw, h); for (let a = by + 10; a < h; a += 13) for (let b = bx + 6; b < bx + bw - 6; b += 10) { g.fillStyle = r() < 0.55 ? lit : 'rgba(255,255,255,.12)'; g.fillRect(b, a, 5, 7) } }
    if (kind === 'peaks') { for (const [px, py, s] of [[60, 212, 118], [188, 190, 140], [126, 262, 92]]) { g.fillStyle = dim(far); g.beginPath(); g.moveTo(px - s, h); g.lineTo(px, py); g.lineTo(px + s, h); g.fill(); g.fillStyle = dim('#f3f6fb'); g.beginPath(); g.moveTo(px, py); g.lineTo(px - s * 0.2, py + 48); g.lineTo(px - s * 0.06, py + 38); g.lineTo(px + s * 0.05, py + 54); g.lineTo(px + s * 0.2, py + 46); g.fill() } ridge(388, 12, 44, near) }
    if (kind === 'forest' || kind === 'snow') for (const [n, base, s, c] of [[13, 330, 74, kind === 'snow' ? '#7f9bb0' : far], [9, 384, 104, kind === 'snow' ? '#56758a' : near]]) { if (kind === 'snow') ridge(base - 18, 9, 48, base > 350 ? near : far); for (let i = 0; i < n; i++) { const tx = (i + r() * 0.7) * w / n, s2 = s * (0.75 + r() * 0.5); for (let k = 0; k < 3; k++) { g.fillStyle = dim(c); g.beginPath(); g.moveTo(tx, base - s2 + k * s2 * 0.22); g.lineTo(tx - s2 * (0.14 + k * 0.07), base - s2 * 0.5 + k * s2 * 0.28); g.lineTo(tx + s2 * (0.14 + k * 0.07), base - s2 * 0.5 + k * s2 * 0.28); g.fill(); if (kind === 'snow') { g.fillStyle = dim('#ffffff'); g.beginPath(); g.moveTo(tx, base - s2 + k * s2 * 0.22); g.lineTo(tx - s2 * 0.06, base - s2 * 0.8 + k * s2 * 0.22); g.lineTo(tx + s2 * 0.06, base - s2 * 0.8 + k * s2 * 0.22); g.fill() } } } ridge(base + 2, 5, 50, c) }
    if (kind === 'snow') { ridge(404, 6, 60, '#eef3f9'); g.fillStyle = `rgba(255,255,255,${0.9 - day.dark * 0.35})`; for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 1.9, 0, 7); g.fill() } }
    if (kind === 'hills' || !LAND[kind]) { ridge(318, 20, 46, far); g.fillStyle = dim('#efe3cc'); g.fillRect(170, 288, 26, 22); g.fillStyle = dim('#b5533c'); g.beginPath(); g.moveTo(164, 290); g.lineTo(183, 272); g.lineTo(202, 290); g.fill(); g.fillStyle = lit; g.fillRect(178, 295, 7, 8); ridge(366, 15, 62, near) }
  })
}
