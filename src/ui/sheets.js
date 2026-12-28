'use strict'
// Animated sprites. Games keep them as one picture with every frame in it: side by
// side, one above another, or in rows. The picture itself shows how it is divided.

// px: RGBA pixels. Returns { c, r, n } (columns, rows, frames), or null for a single picture.
function sheetOf(px, w, h) {
  const on = new Uint8Array(w * h)
  let clear = 0
  for (let i = 0; i < on.length; i++) if (px[i * 4 + 3] < 40) clear++
  if (clear > on.length * 0.02) for (let i = 0; i < on.length; i++) on[i] = px[i * 4 + 3] >= 40 ? 1 : 0
  else for (let i = 0; i < on.length; i++) on[i] = Math.abs(px[i * 4] - px[0]) + Math.abs(px[i * 4 + 1] - px[1]) + Math.abs(px[i * 4 + 2] - px[2]) > 36 ? 1 : 0 // no see-through parts: the corner is the background
  const shapes = []
  const fits = (a, b, lo, hi) => a / b >= lo && a / b <= hi
  if (w > h * 1.4) for (let c = 2; c <= Math.min(240, w / 12); c++) if (w % c === 0 && fits(w / c, h, 0.45, 1.7)) shapes.push([c, 1])
  if (h > w * 1.4) for (let r = 2; r <= Math.min(240, h / 12); r++) if (h % r === 0 && fits(h / r, w, 0.45, 1.7)) shapes.push([1, r])
  if (Math.min(w, h) >= 96) for (let c = 2; c <= 20; c++) for (let r = 2; r <= 20; r++) if (w % c === 0 && h % r === 0 && w / c >= 32 && h / r >= 32 && fits(w / c, h / r, 0.6, 1.6)) shapes.push([c, r])
  let best = null
  for (const [c, r] of shapes.sort((a, b) => b[0] * b[1] - a[0] * a[1])) {
    const s = judge(on, w, h, c, r)
    if (s && (!best || s.score > best.score + 0.12)) best = s // the most frames, unless fewer fit much better
  }
  return best && { c: best.c, r: best.r, n: best.n }
}
// Frames of one animation look alike, and nothing is drawn across the line between two of them.
function judge(on, w, h, c, r) {
  const fw = w / c, fh = h / r, step = Math.max(1, Math.floor(Math.min(fw, fh) / 40)), G = [], even = fw === fh
  for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
    let n = 0; const m = []
    for (let y = 0; y < fh; y += step) for (let x = 0; x < fw; x += step) { const v = on[(j * fh + y) * w + i * fw + x]; m.push(v); n += v }
    G.push({ m, n })
  }
  while (G.length && !G.at(-1).n) G.pop()
  if (G.length < 2 || G.some(g => !g.n) || (r > 1 && c > 1 && G.length <= c * (r - 1))) return null
  let same = 0
  for (let k = 1; k < G.length; k++) { let a = 0, b = 0; for (let i = 0; i < G[k].m.length; i++) { a += G[k].m[i] & G[k - 1].m[i]; b += G[k].m[i] | G[k - 1].m[i] } same += a / b }
  same /= G.length - 1
  let cut = 0, all = 0
  for (let i = 1; i < c; i++) for (let y = 0; y < h; y++) { cut += on[y * w + i * fw] & on[y * w + i * fw - 1]; all++ }
  for (let j = 1; j < r; j++) for (let x = 0; x < w; x++) { cut += on[j * fh * w + x] & on[(j * fh - 1) * w + x]; all++ }
  cut /= all
  if (same < 0.5 || cut > (even && (c === 1 || r === 1) && same > 0.6 ? 0.22 : 0.02)) return null
  return { c, r, n: G.length, score: same - cut * 2 + (even ? 0.08 : 0) }
}

if (typeof document !== 'undefined') {
  const known = new Map(), live = new Map(), seen = new Set()
  const eye = new IntersectionObserver(l => { for (const e of l) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target) })
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const read = i => {
    const w = i.naturalWidth, h = i.naturalHeight
    if (!w || !h || w * h > 4e7 || (w < h * 1.4 && h < w * 1.4 && Math.min(w, h) < 192)) return null
    const k = Math.max(1, Math.floor(Math.min(w, h) / 96)) // big pictures are looked at in a smaller size, if it divides evenly
    const q = w % k || h % k ? 1 : k
    pen.canvas.width = w / q; pen.canvas.height = h / q; pen.imageSmoothingEnabled = false; pen.drawImage(i, 0, 0, w / q, h / q)
    try { return sheetOf(pen.getImageData(0, 0, w / q, h / q).data, w / q, h / q) } catch { return null }
  }
  const draw = (i, s, f) => { const w = i.naturalWidth / s.c, h = i.naturalHeight / s.r; i.style.objectViewBox = `xywh(${f % s.c * w}px ${Math.floor(f / s.c) * h}px ${w}px ${h}px)` }
  document.addEventListener('load', e => {
    const i = e.target
    if (i.tagName !== 'IMG' || !('anim' in i.dataset)) return
    if (!known.has(i.src)) { if (known.size > 6000) known.clear(); known.set(i.src, /\.gif(\?|$)/i.test(i.src) ? null : read(i)) }
    const s = known.get(i.src)
    if (!s) return
    i.style.objectFit = 'contain'; draw(i, s, 0); i.dataset.frames = s.n
    live.set(i, { s, f: 0, each: s.n > 8 ? 75 : s.n > 2 ? 130 : 380 }); eye.observe(i)
  }, true)
  setInterval(() => {
    if (!live.size || document.hidden) return
    const now = performance.now(), calm = document.body.classList.contains('calm')
    for (const [i, a] of live) {
      if (!i.isConnected) { live.delete(i); eye.unobserve(i); seen.delete(i); continue }
      const f = calm ? 0 : Math.floor(now / a.each) % a.s.n
      if (f !== a.f && seen.has(i)) { a.f = f; draw(i, a.s, f) }
    }
  }, 40)
}
if (typeof module !== 'undefined') module.exports = { sheetOf }
