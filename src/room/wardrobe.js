// Sol's clothes. Every outfit is drawn here from curves, in millimetres: x to the side, y up, z to the front, with the
// neck at the origin and the floor at -1300. They are made for Sol standing with the arms down, and follow the skeleton.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { more } from './wardrobe-more.js'
import { width, depth, thick, BODIES } from './bodies.js'

const { sin, cos, abs, max, min, PI, sign, sqrt } = Math
const V = (...a) => new T.Vector3(...a)
const line = (pts, closed = false) => new T.CatmullRomCurve3(pts.map(p => V(...p)), closed)
const list = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i))
const mix = (a, b, t) => a + (b - a) * t
const step = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const front = a => ((1 + cos(a)) / 2) ** 2 // 1 at the chest, 0 at the back

// ---- fabrics: small tiles drawn once, used as height maps or as patterns ----
function tile(w, h, wide, tall, draw, color) { // wide and tall: the size of one tile on the cloth
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d'); x.fillStyle = color ? '#fff' : '#808080'; x.fillRect(0, 0, w, h); draw(x, w, h)
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1 / wide, 1 / tall); t.anisotropy = 8
  if (color) t.colorSpace = T.SRGBColorSpace
  return t
}
const made = new Map()
const once = (k, f) => made.get(k) ?? made.set(k, f()).get(k)
const FABRIC = {
  knit: () => tile(64, 64, 8, 7, x => { // rows of small V stitches
    for (const [ox, s] of [[0, 1], [32, -1]]) for (let y = -32; y < 96; y += 32) {
      x.save(); x.translate(ox + 16, y + 16); x.rotate(s * 0.62)
      const g = x.createLinearGradient(-9, 0, 9, 0); g.addColorStop(0, '#303030'); g.addColorStop(0.5, '#f4f4f4'); g.addColorStop(1, '#303030')
      x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, 9, 21, 0, 0, 7); x.fill(); x.restore()
    }
  }),
  fleece: () => tile(128, 128, 60, 60, (x, w) => {
    let n = 7; const r = () => (n = (n * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},.09)`; x.beginPath(); x.arc(r() * w, r() * w, 1 + r() * 2.4, 0, 7); x.fill() }
  }),
  denim: () => tile(32, 32, 9, 9, x => { x.lineWidth = 3; for (let i = -32; i < 64; i += 8) { x.strokeStyle = i % 16 ? '#5a5a5a' : '#b5b5b5'; x.beginPath(); x.moveTo(i, 32); x.lineTo(i + 32, 0); x.stroke() } })
}
const PATTERN = { // white takes the main color; the drawn parts stay as pale marks on it
  stars: () => tile(256, 256, 54, 54, x => {
    const star = (X, Y, r, turn) => { x.beginPath(); for (let i = 0; i < 10; i++) { const a = turn + i * PI / 5, q = i % 2 ? r * 0.48 : r; x.lineTo(X + sin(a) * q, Y - cos(a) * q) } x.closePath(); x.fill() }
    x.fillStyle = '#000'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#fff'
    star(62, 70, 25, 0.2); star(190, 198, 25, -0.25)
    x.beginPath(); x.arc(190, 66, 24, 0, 7); x.fill(); x.fillStyle = '#000'; x.beginPath(); x.arc(201, 58, 21, 0, 7); x.fill()
    x.fillStyle = '#fff'; for (const [a, b] of [[62, 196], [126, 130], [126, 10], [8, 136]]) { x.beginPath(); x.arc(a, b, 6, 0, 7); x.fill() }
  }, true),
  plaid: () => tile(128, 128, 46, 46, x => {
    x.fillStyle = '#000'; x.fillRect(0, 0, 128, 128)
    for (const [a, w, k] of [[14, 40, 0.42], [30, 8, 0.5], [86, 8, 0.55], [100, 4, 0.4]]) { x.fillStyle = `rgba(255,255,255,${k})`; x.fillRect(a, 0, w, 128); x.fillRect(0, a, 128, w) }
  }, true),
  waves: () => tile(128, 64, 74, 37, x => { // overlapping fans
    x.fillStyle = '#000'; x.fillRect(0, 0, 128, 64); x.lineWidth = 3
    for (const [X, Y] of [[0, 32], [128, 32], [64, 64], [0, 96], [128, 96], [64, 128]]) for (const R of [62, 44, 26]) { x.beginPath(); x.arc(X, Y, R, PI, 2 * PI); if (R === 62) { x.fillStyle = '#000'; x.fill() } x.strokeStyle = '#fff'; x.stroke() }
  }, true),
  dots: () => tile(64, 64, 26, 26, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; for (const [a, b] of [[16, 16], [48, 48]]) { x.beginPath(); x.arc(a, b, 6.5, 0, 7); x.fill() } }, true),
  hoops: () => tile(8, 128, 30, 92, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 8, 128); x.fillStyle = '#fff'; x.fillRect(0, 32, 8, 64) }, true),
  stripes: () => tile(8, 128, 30, 25, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 8, 128); x.fillStyle = '#fff'; x.fillRect(0, 44, 8, 40) }, true)
}

const FLOOR = -1300

// `rest` holds the joints of one arm with the arms down: shoulder, elbow and wrist, for the side where x is positive.
// `shape` is one of the body types in bodies.js; the clothes are cut to fit it.
export function wardrobe(rest, shape = BODIES.classic) {
  const mats = [], built = new Map(), dyed = new Map()
  const colors = { outer: new T.Color(), bottom: new T.Color(), shoes: new T.Color(), main: new T.Color(), accent: new T.Color(), metal: new T.Color(), white: new T.Color('#fff6ea'), ink: new T.Color('#1b2436'), denim: new T.Color('#3f5f8f'), sand: new T.Color('#b59a78'), slate: new T.Color('#4a5263'), night: new T.Color('#27344f'), brown: new T.Color('#5b3b2a'), moss: new T.Color('#59663f'), cream: new T.Color('#efe2c6'), plum: new T.Color('#4b3450'), char: new T.Color('#2f3138') }
  let into, limb = 'body'

  // cloth('main', { k: .8 }) is the main color, a little darker. `mark` paints a pattern over it in a second color.
  function cloth(role, { k = 1, bump, deep = 1, mark, markRole = 'accent', rough = 0.86, metal = 0 } = {}) {
    const id = [role, k, bump, deep, mark, markRole, rough].join(); if (dyed.has(id)) return dyed.get(id)
    return dyed.set(id, (() => {
      const m = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: rough, metalness: metal, vertexColors: true, envMapIntensity: 0.75 })
      if (bump) { m.bumpMap = once('f' + bump, FABRIC[bump]); m.bumpScale = deep }
      const paint = { value: new T.Color() }
      if (mark) {
        m.map = once('p' + mark, PATTERN[mark])
        m.onBeforeCompile = s => {
          s.uniforms.markColor = paint
          s.fragmentShader = 'uniform vec3 markColor;\n' + s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb,markColor,texture2D(map,vMapUv).r);')
        }
        m.customProgramCacheKey = () => 'mark'
      }
      mats.push(() => { m.color.copy(colors[role]).multiplyScalar(k); paint.value.copy(colors[markRole]) })
      return m
    })()).get(id)
  }
  const metal = (k = 1) => cloth('metal', { k, rough: 0.3, metal: 0.3 })
  const put = o => { o.userData.limb = limb; into.add(o); return o }
  const on = (l, f) => { const was = limb; limb = l; f(); limb = was }

  // A sheet of cloth from f(u, v). `shade` darkens where cloth folds in or something lies over it.
  function sheet(nu, nv, f, mat, shade) {
    const p = [], uv = [], c = [], idx = [], n = nv + 1
    const long = g => list(24, g).reduce((s, q, i, l) => (i ? s + V(...q).distanceTo(V(...l[i - 1])) : 0), 0)
    const H = long(t => f(t, 0.4)), W = long(t => f(0.7, t)) // patterns keep their size on every piece
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = j / nv, s = shade ? shade(u, v) : 1
      p.push(...f(u, v)); uv.push(v * W, -u * H); c.push(s, s, s)
      if (i && j) { const a = i * n + j; idx.push(a - n - 1, a - n, a, a, a - 1, a - n - 1) }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
    g.setIndex(idx); g.computeVertexNormals()
    const N = g.attributes.normal, w = V(), q = V() // no seam where a closed sheet meets itself
    for (const [A, B, m] of [[i => i, i => nu * n + i, nv], [i => i * n, i => i * n + nv, nu]]) {
      if (![0, m].every(i => abs(p[A(i) * 3] - p[B(i) * 3]) + abs(p[A(i) * 3 + 1] - p[B(i) * 3 + 1]) + abs(p[A(i) * 3 + 2] - p[B(i) * 3 + 2]) < 0.01)) continue
      for (let i = 0; i <= m; i++) { w.fromBufferAttribute(N, A(i)).add(q.fromBufferAttribute(N, B(i))).normalize(); N.setXYZ(A(i), w.x, w.y, w.z); N.setXYZ(B(i), w.x, w.y, w.z) }
    }
    return put(new T.Mesh(g, mat))
  }
  function solid(geo, mat, at, turn) {
    const n = geo.attributes.position.count; geo.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3))
    const o = new T.Mesh(geo, mat); if (at) o.position.set(...at); if (turn) o.rotation.set(turn[0], turn[1], turn[2], 'YXZ'); return put(o)
  }
  const cord = (pts, mat, r = 1, closed = false) => solid(new T.TubeGeometry(line(pts, closed), max(8, min(160, pts.length * 3)), r, 7, closed), mat)
  function dashes(at, n, mat, r = 0.5) { for (let i = 0; i < n; i++) cord([at((i + 0.2) / n), at((i + 0.8) / n)], mat, r) }

  // ---- the body under the cloth ----
  // half width, height, front and back
  const rows = [[59, 15, 50, -66], [72, 6, 57, -73], [103, -7, 64, -78], [126, -20, 75, -82], [131, -42, 92, -85], [133, -80, 114, -88], [132, -130, 127, -86], [129, -195, 127, -82], [128, -260, 122, -84], [134, -330, 114, -94], [146, -400, 108, -104], [152, -470, 106, -106], [158, -570, 110, -110], [164, -700, 114, -114], [170, -850, 118, -118], [176, -1000, 122, -122], [182, -1180, 126, -126]]
    .map(([w, y, f, b]) => [w * width(shape, y), y, ...depth(shape, y, f, b)])
  const side = line(rows.map(([w, y, f, b]) => [w, y, (f - b) / 2])), mid = line(rows.map(([, y, f, b]) => [0, y, (f + b) / 2]))
  let puff = 0 // how much padded clothes swell between their seams
  const quilt = y => puff * (abs(sin(y * PI / 58)) ** 0.6 - 0.3)
  const E = 0.86
  const tAt = y => { let lo = 0, hi = 1; for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (side.getPoint(m).y > y) lo = m; else hi = m } return lo }
  const dip = (y, a) => 9 * front(a) * (1 - step(15, -9, y)), down = (a, b, y) => step(-a, -b, -y)
  function torso(t, a, off = 0, loose = 1) {
    const q = side.getPoint(t), s = sin(a)
    const fold = loose * down(-30, -100, q.y) * (1 - down(-395, -432, q.y)) * (2.2 * sin(a * 5 + q.y * 0.05) + 1.4 * sin(a * 11 - q.y * 0.07) + 1.6 * sin(q.y * 0.075 + 2 * cos(a * 3)) * down(-260, -400, q.y))
    off += puff && loose ? quilt(q.y) : 0; const r = 1 + (off + fold) / 110
    return [q.x * r * sign(s) * abs(s) ** E, q.y - dip(q.y, a) + off * 0.4 * (1 - down(0, -120, q.y)), q.z * r * cos(a) + mid.getPoint(t).z]
  }
  // the point on the front at x, y
  function chest(x, y, off = 0) {
    let lo = 0, hi = 1
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2, q = side.getPoint(m); if (q.y - dip(q.y, 0) > y) lo = m; else hi = m }
    const q = side.getPoint(lo), a = Math.asin(min(0.995, abs(x) / q.x) ** (1 / E)) * sign(x)
    return [x, y, torso(lo, a, off)[2]]
  }
  const turn = v => (v - 0.5) * 2 * PI
  const under = (t, a) => mix(0.62, 1, down(13, -4, side.getPoint(t).y)) * mix(1, 0.7, step(1.0, 1.45, abs(a)) * (1 - step(1.75, 2.3, abs(a))) * down(-40, -90, side.getPoint(t).y))
  function body(mat, { off = 0, loose = 1, from = 15, to = -448, flare = 0 } = {}) {
    const a = tAt(from), b = tAt(to); return sheet(90, 104, (u, v) => torso(mix(a, b, u), turn(v), off + flare * down(-330, -480, side.getPoint(mix(a, b, u)).y), loose), mat, (u, v) => under(mix(a, b, u), turn(v)))
  }
  // A top that opens at the front. gap(y) is how far each edge is from the middle.
  function shell(mat, gap, { off = 5, to = -448, over = 0, edge, r = 1.8, from = 15, flare = 0 } = {}) {
    const A = tAt(from), B = tAt(to)
    for (const s of [-1, 1]) {
      const near = t => { const q = side.getPoint(t), e = gap(q.y, s); return Math.asin(max(-0.98, min(0.98, sign(e) * (abs(e) / q.x) ** (1 / E)))) }
      sheet(90, 60, (u, v) => { const t = mix(A, B, u); return torso(t, s * mix(near(t), PI, v), off + flare * down(-330, -480, side.getPoint(t).y) + (s < 0 ? over : 0)) }, mat, (u, v) => { const t = mix(A, B, u); return under(t, mix(near(t), PI, v)) })
      if (edge) cord(list(48, u => { const t = mix(max(A, tAt(4)), B, u); return torso(t, s * near(t), off + (s < 0 ? over : 0)) }), edge, r)
    }
    return A
  }
  // a knitted band at the bottom of a top
  const hem = (mat, y = -440, h = 40, off = 4) => { const A = tAt(y), B = tAt(y - h); sheet(10, 480, (u, v) => { const a = turn(v), p = torso(mix(A, B, u), a, off + 2.5 - 4 * step(0.5, 1, u) + 2.5 * sin(u * PI) + 0.7 * cos(a * 80), 0); return p }, mat, (u, v) => (0.86 + 0.14 * cos(turn(v) * 80)) * mix(0.75, 1, step(0, 0.2, u))) }

  // An arm: t runs from the shoulder to the wrist, a around it (0 is outward, a quarter turn is the front).
  const [SH, EL, WR] = rest, lens = [V(...SH).distanceTo(V(...EL)), V(...EL).distanceTo(V(...WR))], bend = (lens[0] + 24) / (lens[0] + lens[1] + 24)
  const armLine = {}
  function sleeve(s, t, a, off = 0, fat = 1) {
    const c = armLine[s] ||= new T.CatmullRomCurve3([[SH[0] - 26, SH[1] - 14, SH[2]], [SH[0] + 4, SH[1] - 11, SH[2]], ...[0.35, 0.7].map(k => SH.map((q, i) => mix(q, EL[i], k))), EL, ...[0.33, 0.66, 1].map(k => EL.map((q, i) => mix(q, WR[i], k)))].map(([x, y, z]) => V(x * s, y, z)))
    const p = c.getPointAt(t), d = c.getTangentAt(t), n = V(-s * d.y, s * d.x, 0).normalize(), m = V().crossVectors(d, n).normalize(); if (m.z < 0) m.negate()
    const wear = step(0.12, 0.3, t)
    const R = (mix(28, 41, step(0, 0.09, t)) - 5 * step(0.1, 0.5, t) - 4 * step(0.6, 1, t)) * fat * shape.arm + off + (puff ? quilt(t * 430) : 0) + wear * (1.7 * sin(t * 40 + 2 * a) + 1.1 * sin(t * 67 - 3 * a) + 2.4 * sin(t * 95 + a) * (Math.exp(-(((t - bend) / 0.09) ** 2)) + 0.8 * step(0.8, 1, t)))
    return p.addScaledVector(n, cos(a) * R).addScaledVector(m, sin(a) * R).toArray()
  }
  function sleeves(mat, { off = 0, fat = 1, cuff, wide, to = 0.985 } = {}) {
    for (const s of [-1, 1]) on(s > 0 ? 'armL' : 'armR', () => {
      sheet(80, 36, (t, v) => sleeve(s, t * (cuff ? 0.94 : to), v * 2 * PI, off + (wide ? wide * step(0.5, 1, t) : 0), fat), mat, (t, v) => mix(1, 0.68, max(0, -cos(v * 2 * PI))) * mix(0.8, 1, step(0.06, 0.2, t)))
      if (cuff) sheet(10, 220, (u, v) => { const a = v * 2 * PI, q = sleeve(s, mix(0.93, 0.995, u), a, 0, 1), c = armLine[s].getPointAt(mix(0.93, 0.995, u)), k = (25 * (1 + (shape.arm - 1) * 0.5) + 4 * sin(u * PI) + off * 0.5 + 0.6 * cos(a * 36)) / V(...q).distanceTo(c); return V(...q).sub(c).multiplyScalar(k).add(c).toArray() }, cuff, (u, v) => 0.86 + 0.14 * cos(v * 2 * PI * 36))
    })
  }

  // ---- trousers ----
  const legRows = [[73, -442, 73, 0, 96], [73, -480, 72, -1, 88], [72, -550, 70, 0, 78], [67, -650, 63, -2, 70], [60, -782, 55, -3, 62], [55, -900, 52, -14, 60], [51, -1040, 50, -18, 58], [49, -1180, 49, -20, 58], [48, -1250, 49, -20, 59]].map(([x, y, w, z, d]) => { const k = thick(shape, y); return [x * mix(width(shape, -442), 1 + (k - 1) * 0.6, step(-460, -900, y)), y, w * k, z, d * k] })
  const legOut = y => { let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (legMid.getPoint(m).y > y) lo = m; else hi = m } return legMid.getPoint(lo).x + legWide.getPoint(lo).x }
  const legMid = line(legRows.map(r => [r[0], r[1], r[3]])), legWide = line(legRows.map(r => [r[2], r[1], r[4]]))
  const CROTCH = -442
  function leg(s, t, a, off, shapeOf, seat) {
    const c = legMid.getPoint(t), w = legWide.getPoint(t), k = shapeOf(t), f = 1.6 * sin(a * 3 + t * 22) + 1.8 * sin(t * 70 + 2 * a) * (Math.exp(-(((t - 0.5) / 0.07) ** 2)) + 1.3 * step(0.86, 0.98, t))
    const x = max(1.2, c.x + (w.x * k + off + f) * cos(a) + (k > 1 ? w.x * (k - 1) * 0.7 : 0)), out = [s * x, c.y, c.z + (w.z * k + off + f) * sin(a)]
    const m = seat === undefined ? 1 : down(CROTCH, -620, c.y); if (m === 1) return out
    // the top of each leg is half of the seat, so the two run into each other without an edge
    const u = a > PI ? a - 2 * PI : a, T0 = tAt(CROTCH), e = 0.7 * PI
    const h = abs(u) <= e ? torso(T0, s * PI / 2 * (1 - u / e), seat, 0.3) : (() => { const q = (abs(u) - e) / (PI - e), z0 = torso(T0, u > 0 ? 0 : PI, seat, 0.3)[2], zm = mid.getPoint(T0).z; return [0, CROTCH - 14 * sin(q * PI / 2), mix(z0, zm, q)] })()
    return [mix(h[0], out[0], m), mix(h[1], out[1], m ** 0.5), mix(h[2], out[2], m)]
  }
  // `cut` gives the width at the hip and at the ankle; `cuff` gathers the ankle.
  function trousers(mat, { hip = 1, ankle = 1, off = 0, waist = -330, cuff, to = 1, belt, seat = -9 } = {}) {
    const A = tAt(waist), B = tAt(CROTCH)
    sheet(30, 90, (u, v) => { return torso(mix(A, B, u), turn(v), seat, 0.3) }, mat, (u, v) => mix(1, 0.7, step(1.1, 1.5, abs(turn(v))) * (1 - step(1.7, 2.2, abs(turn(v))))))
    const cutOf = t => mix(hip, ankle, step(0.25, 0.8, t))
    for (const s of [-1, 1]) on(s > 0 ? 'legL' : 'legR', () => {
      const end = cuff ? min(to, 0.9) : to
      sheet(90, 48, (t, v) => leg(s, t * end, v * 2 * PI, off, cutOf, seat), mat, (t, v) => mix(1, 0.6, max(0, -cos(v * 2 * PI)) ** 1.5 * step(0, 0.12, t)) * mix(1, 0.86, step(0.9, 1, t)))
      if (cuff) sheet(10, 220, (u, v) => { const a = v * 2 * PI, y = mix(-1158, -1200, u), R = 38 + 6 * sin(u * PI) + 0.7 * cos(a * 36); return [s * (49 + R * cos(a)), y, -21 + (R + 5) * sin(a)] }, cuff, (u, v) => 0.86 + 0.14 * cos(v * 2 * PI * 36))
    })
    if (belt) { const C = tAt(waist), D = tAt(waist - 26); sheet(6, 90, (u, v) => torso(mix(C, D, u), turn(v), -2, 0), belt) }
  }

  // ---- shoes ----
  const curve = pts => { const c = line(pts.map(([a, b]) => [a, b, 0])); return p => { let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (c.getPoint(m).x < p) lo = m; else hi = m } return c.getPoint(lo).y } }
  const soleW = curve([[0, 0], [0.015, 15], [0.06, 25], [0.2, 34], [0.45, 35], [0.7, 43], [0.88, 38], [0.965, 23], [0.992, 10], [1, 0]])
  const TOE = 142, HEEL = -86
  function shoe(kind, mat, { sole = 'white', cap, lace, collar, tall = 22 } = {}) {
    const slip = kind === 'slipper', boot = kind === 'boot', puff = slip ? 1.12 : boot ? 1.06 : 1
    const high = curve(slip ? [[0, 20], [0.05, 46], [0.25, 62], [0.45, 62], [0.7, 54], [0.9, 40], [1, 8]] : [[0, 20], [0.04, 58], [0.2, 84], [0.4, 80], [0.58, 58], [0.75, 44], [0.92, 34], [1, 8]])
    const z = p => mix(HEEL, TOE, p)
    for (const s of [-1, 1]) on(s > 0 ? 'footL' : 'footR', () => {
      const at = ([x, y, q]) => { const k = 0.1 * s; return [s * 47 + x * cos(k) + (q + 20) * sin(k), FLOOR + y, -20 + (q + 20) * cos(k) - x * sin(k)] } // toes a little out
      const upper = (p, v, off = 0) => { const a = v * PI, w = soleW(p) * puff + off; return at([w * sign(cos(a)) * abs(cos(a)) ** 0.75, tall - 3 + (high(p) + off) * sin(a) ** 0.8, z(p) + (p > 0.9 ? off : 0)]) }
      const P = u => (1 - cos(u * PI)) / 2
      sheet(56, 30, (u, v) => upper(P(u), v), mat, (u, v) => mix(0.7, 1, step(0, 0.2, min(v, 1 - v))))
      const rim = (v, off) => { const a = v * 2, p = P(a > 1 ? 2 - a : a), w = (soleW(p) * puff + off) * (a > 1 ? -1 : 1); return [w, z(p) + (p < 0.1 ? -off : p > 0.9 ? off : 0)] }
      sheet(8, 110, (u, v) => { const [x, q] = rim(v, 3 + 2 * sin(u * PI)); const k = u > 0.85 ? 0.93 : 1; return at([x * k, tall * (1 - u), q * k]) }, cloth(sole), u => mix(1, 0.7, u)); sheet(2, 60, (u, v) => { const [x, q] = rim(v, 3); return at([x * (1 - u), tall, mix(q, 20, u)]) }, cloth(sole))
      if (cap) sheet(20, 26, (u, v) => upper(mix(0.8, 1, P(u * 0.5 + 0.5) * 2 - 1), v, 1.4), cloth(cap))
      if (lace) for (let i = 0; i < 5; i++) { const p = 0.46 + i * 0.062; cord(list(8, k => upper(p + 0.012 * sin(k * PI * 2), mix(0.34, 0.66, k), 2)), cloth(lace), 2.3) }
      if (collar) sheet(16, 60, (u, v) => { const a = v * 2 * PI, k = u * 2 * PI, R = 13 + 1.4 * sin(a * 9) + sin(k * 4 + a * 5); return at([(38 + R * cos(k)) * cos(a), 76 + R * sin(k), -22 + (45 + R * cos(k)) * sin(a)]) }, collar)
      if (boot) sheet(30, 44, (u, v) => { const a = v * 2 * PI, R = 45 + 9 * step(0.3, 1, u) + 1.6 * sin(u * 22 + 2 * a); return at([(R + (u > 0.97 ? 1 : 0)) * cos(a), mix(66, 262, u), -20 + (R + 7) * sin(a)]) }, mat, u => mix(0.85, 1, u))
      else sheet(8, 36, (u, v) => { const a = v * 2 * PI; return at([34 * cos(a), mix(60, 150, u), -20 + 42 * sin(a)]) }, cloth('white'))
    })
  }

  // A band around the neck. `ribs` makes it knitted.
  function band(mat, { w = 60, d = 60, y = 15, dip = 9, h = 9, fat = 3.6, lean = 3, ribs = 0 } = {}) {
    sheet(16, ribs ? ribs * 6 : 90, (u, v) => {
      const a = v * 2 * PI, k = u * 2 * PI, rib = ribs ? 0.55 * cos(a * ribs) * max(0, cos(k)) : 0
      const out = cos(k) * fat + rib - lean * sin(k), up = sin(k) * h / 2
      return [(w + out) * sin(a), y - dip * front(a) + up, (d + out) * cos(a) - 8]
    }, mat, (u, v) => mix(0.55, 1, step(-0.7, 0.5, cos(u * 2 * PI))) * (ribs ? 0.9 + 0.1 * cos(v * 2 * PI * ribs) : 1))
  }
  const tee = role => { body(cloth(role), { loose: 0.4, off: -3, to: -440 }); band(cloth(role, { k: 0.94 }), { h: 8, fat: 2.6, ribs: 60 }) }

  function star(R, mat, at, turn, depth = 1.2) {
    const s = new T.Shape()
    for (let i = 0; i < 16; i++) { const a = i * PI / 8, r = R * (i % 2 ? 0.26 : i % 4 ? 0.52 : 1); s[i ? 'lineTo' : 'moveTo'](sin(a) * r, cos(a) * r) }
    s.closePath()
    return solid(new T.ExtrudeGeometry(s, { depth, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 2 }), mat, at, turn)
  }
  // which way the front faces at x, y, so patches lie flat on it
  function facing(x, y) {
    const e = 5, a = V(...chest(x + e, y)).sub(V(...chest(x - e, y))), b = V(...chest(x, y + e)).sub(V(...chest(x, y - e)))
    const n = a.cross(b).normalize(); return [-Math.asin(n.y), Math.atan2(n.x, n.z), 0]
  }
  function inside(at, turn, f) { const g = new T.Group(), was = into; g.position.set(...at); g.rotation.set(turn[0], turn[1], 0, 'YXZ'); was.add(g); into = g; f(); into = was }
  const button = (x, y, mat, { r = 5, off = 4, holes = true } = {}) => inside(chest(x, y, off), facing(x, y), () => {
    solid(new T.CylinderGeometry(r, r * 0.94, 2.2, 24).rotateX(PI / 2), mat); solid(new T.TorusGeometry(r * 0.86, 0.8, 6, 24), mat, [0, 0, 1])
    if (holes) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) solid(new T.SphereGeometry(0.75, 6, 5), cloth('ink'), [a * r * 0.27, b * r * 0.27, 1.1])
  })
  // A flat piece on the front between two edges, given as [x, y] by height.
  const panel = (left, right, mat, off, { n = 40, m = 24, shade } = {}) => sheet(n, m, (t, u) => {
    const [ax, ay] = left(t), [bx, by] = right(t), q = chest(mix(ax, bx, u), mix(ay, by, u), off)
    q[2] -= u === 0 || u === 1 || t === 0 || t === 1 ? 3 : 0; return q
  }, mat, shade)
  const patch = (x0, x1, y0, y1, mat, off, trim) => { for (const s of [-1, 1]) { panel(t => [s * x0, mix(y0, y1, t)], t => [s * x1, mix(y0 - 4, y1, t)], mat, off, { n: 20, m: 14 }); if (trim) cord(list(10, u => chest(s * mix(x0, x1, u), mix(y0, y0 - 4, u), off + 1)), trim, 1.8) } }
  // a band over each shoulder, from the front at y to behind the neck
  function strap(mat, { x0 = 42, x1 = 80, w = 11, y = -62, off = 11, edge, thread } = {}) {
    const top = x => { let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (side.getPoint(m).x < abs(x) && m < 0.3) lo = m; else hi = m } return side.getPoint(lo).y }
    for (const s of [-1, 1]) {
      const at = (t, u) => { const x = s * (mix(x0, x1, t ** 1.3) + mix(-w, w, u)), p = chest(x, mix(y, top(x) - 1, t), mix(off, off * 0.75, t)); p[1] += 5 * step(0.5, 1, t); p[2] += 1.4 * sin(u * PI); return p }
      sheet(40, 10, at, mat, (t, u) => (u === 0 || u === 1 ? 0.7 : 1)); for (const u of [0, 1]) cord(list(30, t => at(t, u)), edge, 0.9)
      if (thread) for (const u of [0.14, 0.86]) dashes(t => { const p = at(t * 0.97, u); p[2] += 0.9; p[1] += 0.5 * t; return p }, 18, thread, 0.5)
      sheet(30, 8, (t, u) => { const a = PI - s * mix(0.62, 0.3, t) * mix(0.86, 1.14, u) * 1.15, p = torso(tAt(mix(2, -330, t)), a, off * 0.75); return [p[0], p[1] + 5 * (1 - step(0, 0.1, t)), p[2]] }, mat)
    }
  }
  function hood(c, lining, trim, { strings, open = 0 } = {}) { // lies on the shoulders, its two edges cross at the front
    const inner = a => { const f = front(a), b = 1 - f; return [(66 + 13 * sin(a) ** 2) * sin(a), 22 * b - 30 * f, (62 + 17 * f) * cos(a) - 8] }
    const outer = a => { const f = front(a), b = front(a + PI); return [(112 + 8 * b) * sin(a), -10 - 42 * f - 40 * b, (88 + 8 * f + 40 * b) * cos(a) - 10] }
    const at = (u, a) => {
      const p = inner(a), q = outer(a), h = sin(u * PI) ** 0.8, f = front(a), b = front(a + PI), w = 1.7 * sin(a * 7 + u * 5) * h
      return [mix(p[0], q[0], u) + sin(a) * 7 * h, mix(p[1], q[1], u) + (24 - 12 * f) * h + w, mix(p[2], q[2], u) + cos(a) * (6 + 5 * f + 26 * b) * h]
    }
    const round = v => mix(-PI + open, PI - open, v) + PI, loop = f => { const l = list(60, f); return open ? l : l.slice(0, -1) }
    sheet(26, 110, (u, v) => at(u, round(v)), c, u => mix(1, 0.66, step(0.75, 1, u)))
    sheet(10, 90, (u, v) => { const p = at(0, round(v)); return [p[0] * (1 - 0.09 * u), p[1] - 17 * u, (p[2] + 8) * (1 - 0.09 * u) - 8] }, lining, u => mix(1, 0.5, u))
    cord(loop(v => at(0, round(v))), trim, 2.6, !open); cord(loop(v => at(0.1, round(v))), trim, 0.7, !open)
    if (open) for (const v of [0, 1]) cord(list(16, u => at(u, round(v))), trim, 2.2)
    if (strings) for (const s of [-1, 1]) {
      const [x, y, z] = at(0.3, s * 0.36)
      solid(new T.TorusGeometry(4, 1.3, 8, 24), metal(), [x, y, z + 1], [-0.5, s * 0.3, 0])
      cord([[x, y, z], [x + s, y - 5, z + 5], chest(x + s * 2, -62, 8), chest(x - s, -84, 7), chest(x + s * 2, -112, 7)], strings, 2.3); solid(new T.CapsuleGeometry(3, 7, 4, 10), metal(), chest(x + s * 2, -117, 7))
    }
  }

  // ---- the outfits ----
  const rib = (k = 0.82) => cloth('main', { k }), every = (from, to, gap, f) => { for (let y = from; y >= to; y -= gap) f(y) }
  const make = {
    trail() {
      const c = cloth('main'), dark = rib(0.62), ink = cloth('ink'), gap = y => mix(20, 40, step(-160, 6, y))
      body(ink, { loose: 0.4, off: -3, to: -440 }); band(ink, { w: 55, d: 56, y: 22, dip: 5, h: 26, fat: 3 })
      cord([[0, 30, 52], chest(0, -10, 1), chest(0, -60, 0), chest(0, -430, -1)], cloth('slate'), 1.4)
      inside([0, 14, 58], [-0.2, 0, 0], () => { solid(new T.CylinderGeometry(6.6, 6.6, 2, 30).rotateX(PI / 2), metal()); star(11, metal(), [0, -20, 4]); solid(new T.TorusGeometry(9, 1.5, 8, 30), metal(), [0, -20, 3]) })
      shell(c, gap, { off: 6, to: -440, edge: dark, r: 2.2 }); hood(c, cloth('accent'), dark, { open: 0.62 })
      for (const s of [-1, 1]) { // lining and zip along the opening
        const lap = (t, u) => chest(s * (gap(mix(-16, -436, t)) + mix(0, 15, u)), mix(-16, -436, t), 7.4)
        sheet(60, 4, lap, cloth('accent')); dashes(t => { const p = lap(t, 0.1); p[2] += 1.4; return p }, 60, metal(), 1.5)
      }
      sleeves(c, { off: 3, cuff: dark }); on('armL', () => {}); for (const s of [-1, 1]) on(s > 0 ? 'armL' : 'armR', () => sheet(6, 36, (u, v) => sleeve(s, mix(0.3, 0.35, u), v * 2 * PI, 4.4), cloth('accent')))
      hem(dark, -432, 30, 6); patch(62, 112, -318, -400, rib(0.92), 8, dark)
      strap(cloth('ink', { rough: 0.7 }), { x0: 78, x1: 84, w: 14, y: -250, off: 17, edge: cloth('slate'), thread: cloth('slate', { k: 1.4 }) })
      every(-120, -200, 80, y => { for (const s of [-1, 1]) inside(chest(s * 79, y, 19), facing(s * 79, y), () => solid(new RoundedBoxGeometry(34, 17, 5, 2, 2), cloth('slate'))) })
      solid(new RoundedBoxGeometry(220, 270, 104, 5, 34), cloth('ink', { rough: 0.7 }), [0, -175, -150]); solid(new RoundedBoxGeometry(170, 110, 40, 4, 16), rib(0.8), [0, -225, -205]); solid(new RoundedBoxGeometry(214, 70, 100, 4, 26), cloth('slate'), [0, -58, -158])
      const p = cloth('night'); trousers(p, { hip: 1.02, ankle: 0.76 })
      for (const s of [-1, 1]) on(s > 0 ? 'legL' : 'legR', () => { solid(new RoundedBoxGeometry(16, 92, 74, 3, 7), p, [s * (legOut(-640) + 5), -640, 2]); solid(new RoundedBoxGeometry(18, 26, 78, 3, 5), cloth('slate'), [s * (legOut(-640) + 6), -600, 2]) })
      shoe('boot', cloth('brown', { rough: 0.7 }), { sole: 'ink', lace: 'accent', tall: 26 })
    },
    hoodie() {
      tee('white'); const c = cloth('main', { bump: 'fleece', deep: 1.2 })
      body(c, { off: 5, from: 1, to: -440 }); hood(c, cloth('accent'), rib(0.78), { strings: cloth('accent') }); sleeves(c, { off: 4, fat: 1.06, cuff: rib() }); hem(rib(), -436, 40, 6)
      const pocket = t => mix(-300, -418, t) // one wide pocket for both hands
      panel(t => [-mix(58, 100, step(0, 0.62, t)), pocket(t)], t => [mix(58, 100, step(0, 0.62, t)), pocket(t)], c, 9)
      for (const s of [-1, 1]) cord(list(14, t => chest(s * mix(58, 100, step(0, 0.62, t * 0.62)), pocket(t * 0.62), 10)), rib(0.72), 2)
      cord(list(14, u => chest(mix(-58, 58, u), -300, 10)), rib(0.72), 1.4)
      star(22, cloth('accent'), chest(0, -178, 6), facing(0, -178), 0.8)
      const j = cloth('slate', { bump: 'fleece', deep: 1 }); trousers(j, { hip: 1.04, ankle: 1.05, cuff: cloth('slate', { k: 0.8 }) }); shoe('sneaker', cloth('main', { k: 0.9 }), { cap: 'white', lace: 'white' })
    },
    sweater() {
      const c = cloth('main', { bump: 'knit', deep: 2.6 })
      body(c, { off: 5, to: -436 }); sleeves(c, { off: 5, fat: 1.08, cuff: rib(0.9) }); hem(rib(0.9), -430, 42, 7)
      for (const x of [-52, 0, 52]) { // plaited cables down the front
        const to = -428, from = -14 - abs(x) * 0.1
        for (let k = 0; k < 3; k++) cord(list(150, t => { const p = t * 17 * PI + k * 2 * PI / 3, q = chest(x + 8.5 * sin(p), mix(from, to, t), 5.5); q[2] += 2.6 * sin(2 * p) + 1; return q }), cloth('main', { k: 1.03 }), 4.4)
        for (const s of [-1, 1]) cord(list(40, t => chest(x + s * 17, mix(from, to, t), 5.6)), rib(0.93), 1.8)
      }
      const ribs = 46, roll = (u, v) => { // a soft folded collar
        const a = v * 2 * PI, k = mix(-0.2, 1.12, u) * PI, r = 1.1 * cos(a * ribs) * step(0, 0.2, u)
        return [(63 - 9 * cos(k) + r) * sin(a) * (1 + 0.05 * sin(a) ** 2), 9 + 19 * sin(k) - 9 * front(a) - 8 * step(0.6, 1, u) + 2.2 * sin(a * 3 + 1), (62 - 9 * cos(k) + r) * cos(a) - 7]
      }
      sheet(24, 322, roll, cloth('main'), (u, v) => (0.84 + 0.16 * cos(v * 2 * PI * ribs)) * mix(0.6, 1, step(0, 0.35, u)))
      sheet(10, 90, (u, v) => { const p = roll(1, v), k = u * PI; return [p[0] * (1 + 0.035 * sin(k)), p[1] + 2 - 7 * u, (p[2] + 7) * (1 + 0.035 * sin(k)) - 7] }, rib(0.84))
      trousers(cloth('accent', { k: 0.82 }), { hip: 1.02, ankle: 1.14 }); shoe('slipper', cloth('main', { bump: 'fleece', k: 0.92 }), { sole: 'brown', collar: cloth('white', { bump: 'fleece' }), tall: 14 })
    },
    cardigan() {
      body(cloth('accent'), { loose: 0.5, off: -2, to: -446 }); band(cloth('accent', { k: 0.95 }), { h: 9, fat: 2.8, ribs: 60 })
      const c = cloth('main', { bump: 'knit', deep: 2.2 }), edge = y => mix(9, 60, step(-150, 8, y) ** 0.8), A = tAt(12), B = tAt(-520)
      shell(c, edge, { off: 9, to: -520, flare: 8 })
      for (const s of [-1, 1]) sheet(220, 10, (t, u) => { const T0 = mix(A, B, t), q = side.getPoint(T0), a = Math.asin(min(0.98, (edge(q.y) / q.x) ** (1 / E))); return torso(T0, s * (a + mix(-0.075, 0.1, u)), 10 + 8 * down(-330, -480, q.y) + 3.4 * sin(u * PI)) }, rib(0.8), t => 0.88 + 0.12 * cos(t * 640))
      sheet(12, 70, (u, v) => { const a = mix(1.0, 2 * PI - 1.0, v), k = u * PI; return [(66 + 5 * sin(k)) * sin(a), 20 - 10 * front(a) - 12 * u + 4 * sin(k), (65 + 5 * sin(k)) * cos(a) - 8] }, rib(0.8))
      sleeves(c, { off: 6, fat: 1.08, cuff: rib(0.8) }); patch(48, 106, -400, -492, cloth('main', { bump: 'knit', deep: 2.2, k: 0.95 }), 19, rib(0.8))
      every(-165, -480, 68, y => button(-3, y, cloth('metal', { rough: 0.5 }), { off: 15, r: 6 }))
      trousers(cloth('sand'), { hip: 1.03, ankle: 1.16 }); shoe('slipper', cloth('main', { k: 0.8 }), { sole: 'white', collar: cloth('white', { bump: 'fleece' }), tall: 14 })
    },
    pajamas() {
      tee('white'); const c = cloth('main', { mark: 'stars' }), trim = cloth('accent')
      shell(c, (y, s) => mix(0, 47, step(-46, 10, y) ** 0.9) - s * 7 * (1 - step(-50, -20, y)), { off: 6, over: 1.4, to: -470 })
      for (const s of [-1, 1]) { // the collar stands behind the neck and folds down into a point
        const top = line([[0, 27, -72], [40, 26, -58], [66, 21, -20], [63, 14, 22], [44, 3, 54], [21, -21, 78], [2, -46, 100]].map(([x, y, z]) => [x * s, y, z]))
        const low = line([[0, 6, -92], [52, 5, -78], [92, 3, -24], [98, -8, 24], [84, -24, 70], [56, -40, 100], [2, -52, 107]].map(([x, y, z]) => [x * s, y, z]))
        const flap = (t, u) => { const p = top.getPoint(t).lerp(low.getPoint(t), u); p.y += 5 * sin(u * PI) * (1 - t); p.z += (7 * sin(u * PI) + 6 * u) * sin(min(1, t * 1.25) * PI) + 5 * step(0.6, 0.9, t); return p.toArray() }
        sheet(60, 14, flap, c, (t, u) => mix(0.9, 1, u)); cord(list(48, t => flap(t, 1)), trim, 1.8); cord(list(48, t => flap(t, 0)), rib(0.8), 1.6)
      }
      cord(list(60, t => chest(8, mix(-54, -468, t), 9)), trim, 1.8); every(-76, -440, 72, y => button(0, y, cloth('white'), { off: 9, r: 6 }))
      panel(t => [40, mix(-110, -172, t)], t => [96, mix(-112, -172, t)], c, 9); cord(list(12, u => chest(mix(39, 97, u), mix(-109, -111.5, u), 10)), trim, 2)
      patch(56, 118, -350, -432, c, 9, trim); const B = tAt(-468); cord(list(70, v => torso(B, v * 2 * PI, 6)).slice(0, -1), trim, 2, true)
      sleeves(c, { off: 5, fat: 1.05, wide: 3 }); for (const s of [-1, 1]) on(s > 0 ? 'armL' : 'armR', () => cord(list(30, v => sleeve(s, 0.93, v * 2 * PI, 9, 1.05)).slice(0, -1), trim, 1.8, true))
      trousers(c, { hip: 1.04, ankle: 1.2 }); for (const s of [-1, 1]) on(s > 0 ? 'legL' : 'legR', () => cord(list(30, v => leg(s, 0.94, v * 2 * PI, 1, () => 1.2)).slice(0, -1), trim, 2, true))
      shoe('slipper', cloth('accent', { bump: 'fleece' }), { sole: 'white', collar: cloth('white', { bump: 'fleece' }), tall: 14 })
    },
    varsity() {
      tee('white'); const c = cloth('main', { bump: 'fleece', deep: 0.8 }), arm = cloth('accent', { rough: 0.55 })
      shell(c, y => mix(0.2, 44, step(-150, 10, y)), { off: 7, to: -430, edge: rib(0.72), r: 2 })
      const collar = (u, v) => { const a = mix(0.56, 2 * PI - 0.56, v), k = u * PI, f = front(a), tall = mix(0.45, 1, step(0, 0.1, min(v, 1 - v))); return [(65 + 9 * f + 8 * u + 5 * sin(k) + 0.6 * cos(a * 70)) * sin(a), 25 - 24 * f - 22 * u * tall + 5 * sin(k), (63 + 14 * f + 9 * u + 5 * sin(k)) * cos(a) - 8] }
      sheet(14, 360, collar, rib(), (u, v) => 0.88 + 0.12 * cos(mix(0.56, 2 * PI - 0.56, v) * 70))
      for (const u of [0.36, 0.62]) sheet(3, 120, (q, v) => { const p = collar(mix(u, u + 0.13, q), v), n = 1.03; return [p[0] * n, p[1] + 0.5, (p[2] + 8) * n - 8] }, cloth('accent'))
      sleeves(arm, { off: 4, fat: 1.06, cuff: rib() }); hem(rib(), -426, 42, 8)
      for (const [y, h] of [[-436, 7], [-452, 7]]) { const P = tAt(y), Q = tAt(y - h); sheet(3, 90, (u, v) => torso(mix(P, Q, u), turn(v), 5.5, 0), cloth('accent')) }
      every(-166, -410, 60, y => button(-7, y, metal(), { off: 10, r: 5.6, holes: false }))
      for (const s of [-1, 1]) cord([chest(s * 76, -318, 8), chest(s * 98, -385, 8)], cloth('accent'), 3.4)
      inside(chest(62, -118, 9), facing(62, -118), () => { solid(new T.CylinderGeometry(24, 24, 1.6, 40).rotateX(PI / 2), cloth('accent')); solid(new T.TorusGeometry(24, 1.4, 6, 40), rib(0.6), [0, 0, 0.6]); star(20, metal(0.8), [0, 0, 0.8]) })
      trousers(cloth('denim', { bump: 'denim', deep: 0.9 }), { hip: 1, ankle: 1 }); shoe('sneaker', cloth('white', { k: 0.96 }), { lace: 'white', cap: 'white' })
    },
    overalls() {
      const knit = cloth('accent', { mark: 'stripes', markRole: 'white' })
      body(knit, { loose: 0.7, to: -238 }); band(cloth('accent', { k: 0.95 }), { h: 10, fat: 3, ribs: 60 }); sleeves(knit, { off: 1, cuff: cloth('accent', { k: 0.9 }) })
      const c = cloth('main', { bump: 'denim', deep: 0.9 }), dark = rib(0.72), thread = cloth('metal', { k: 1.05 }), half = y => mix(56, 96, step(-70, -235, y)), Y = t => mix(-70, -240, t)
      panel(t => [-half(Y(t)), Y(t)], t => [half(Y(t)), Y(t)], c, 7); for (const s of [-1, 1]) { cord(list(24, t => chest(s * half(Y(t)), Y(t), 7)), dark, 1.6); dashes(t => chest(s * (half(Y(t)) - 6), Y(t), 8.4), 22, thread, 0.7) }
      cord(list(14, u => chest(mix(-56, 56, u), -70, 8)), dark, 1.6); for (const y of [-77, -84]) dashes(u => chest(mix(-52, 52, u), y, 8.4), 20, thread, 0.7)
      panel(t => [-38, mix(-120, -196, t)], t => [38, mix(-120, -196, t)], c, 9.5); cord([[-38, -120], [38, -120], [38, -190], [32, -197], [-32, -197], [-38, -190], [-38, -120]].flatMap(([x, y], i, l) => (i ? [chest((x + l[i - 1][0]) / 2, (y + l[i - 1][1]) / 2, 10), chest(x, y, 10)] : [chest(x, y, 10)])), dark, 1.2)
      dashes(u => chest(mix(-35, 35, u), -127, 11), 14, thread, 0.7); star(16, thread, chest(0, -160, 11), facing(0, -160), 0.5)
      strap(c, { x0: 46, x1: 80, w: 12, y: -84, edge: dark, thread })
      for (const s of [-1, 1]) { const b = chest(s * 46, -86, 14); cord([[-14, 8, -1], [14, 8, -1], [11, -6, 1], [0, -11, 1], [-11, -6, 1]].map(q => q.map((v, i) => v + b[i])), metal(), 1.9, true); button(s * 46, -91, metal(), { off: 14, r: 6.4, holes: false }) }
      trousers(c, { hip: 1.03, ankle: 1.14, off: 7, waist: -232, to: 0.95, seat: 5 }); patch(52, 112, -300, -385, c, 8, dark)
      { const P = tAt(-230), Q = tAt(-256); sheet(6, 100, (u, v) => torso(mix(P, Q, u), turn(v), 7.4, 0), cloth('main', { bump: 'denim', deep: 0.9, k: 0.9 })); for (const y of [-234, -252]) { const t = tAt(y); dashes(v => torso(t, v * 2 * PI, 8.6, 0), 70, thread, 0.7) } }
      for (const s of [-1, 1]) on(s > 0 ? 'legL' : 'legR', () => sheet(8, 48, (u, v) => leg(s, mix(0.9, 0.955, u), v * 2 * PI, 15 + 3 * sin(u * PI), () => 1.12), cloth('main', { k: 1.28 }))) // turned-up ends
      shoe('sneaker', cloth('accent'), { cap: 'white', lace: 'white' })
    },
    winter() {
      const onCoat = chest
      const c = cloth('main', { bump: 'fleece', deep: 1.6 }), dark = rib(0.7), wood = metal(0.8)
      body(c, { off: 12, loose: 0.8, from: 3, to: -650, flare: 12 }); sleeves(c, { off: 8, fat: 1.1 }); for (const s of [-1, 1]) on(s > 0 ? 'armL' : 'armR', () => sheet(8, 40, (u, v) => sleeve(s, mix(0.86, 0.985, u), v * 2 * PI, 10.5 + 1.5 * sin(u * PI), 1.1), rib(0.86)))
      cord(list(70, t => chest(14, mix(-30, -648, t), 13.5 + 12 * down(-330, -480, mix(-30, -648, t)))), dark, 2); patch(52, 122, -400, -505, c, 25, dark)
      every(-130, -430, 100, y => { // rope loops and toggles
        const F = 12 * down(-330, -480, y), chest = (x, y, off) => onCoat(x, y, off + F)
        for (const s of [-1, 1]) { cord([chest(s * 42, y + 4, 14), chest(s * 22, y + 4, 15), chest(s * 6, y, 17), chest(s * 22, y - 4, 15), chest(s * 42, y - 4, 14)], cloth('ink'), 1.8); solid(new T.SphereGeometry(8, 20, 10).scale(1, 1, 0.35), dark, chest(s * 45, y, 13.5)) }
        solid(new T.CapsuleGeometry(5, 24, 6, 16).rotateZ(PI / 2), wood, chest(0, y, 20))
      })
      const knit = cloth('accent', { bump: 'knit', deep: 2.4 }) // a thick scarf: two soft turns and one hanging end
      const wrap = (w, d, y, dp, fat, tilt, ph) => sheet(22, 110, (u, v) => {
        const a = v * 2 * PI, k = u * 2 * PI, f = front(a), R = fat * (1 + 0.1 * sin(a * 4 + ph) + 0.07 * sin(k * 3 + a * 2 + ph)), out = cos(k) * R
        return [(w + out) * sin(a), y - dp * f + tilt * sin(a) + sin(k) * R * 1.05, (d + out + 5 * f) * cos(a) - 8]
      }, knit, (u, v) => mix(0.55, 1, step(-0.9, 0.3, sin(u * 2 * PI))) * (0.95 + 0.05 * sin(v * 9 * PI)))
      wrap(82, 82, -8, 14, 17, 3, 2); wrap(69, 67, 13, 9, 14, -3, 0)
      const tail = (t, u) => { const y = mix(-22, -270, t), x = 44 + 6 * t + mix(-24, 24, u) * mix(0.75, 1.05, t), p = chest(x, y, 18 + 6 * sin(u * PI) + 1.5 * sin(u * 13)); p[2] += 12 * (1 - step(0, 0.2, t)); return p }
      sheet(60, 22, tail, knit, (t, u) => mix(0.6, 1, step(0, 0.12, t)) * (0.9 + 0.1 * sin(u * PI)))
      for (const t of [0.72, 0.84]) sheet(6, 22, (q, u) => { const p = tail(mix(t, t + 0.06, q), u); p[2] += 1.2; return p }, cloth('white', { bump: 'knit', deep: 2 }))
      for (let i = 0; i < 11; i++) { const p = tail(1, (i + 0.5) / 11); cord([p, [p[0] + 0.6 * sin(i), p[1] - 10, p[2] + 1], [p[0] + 1.2 * sin(i * 2), p[1] - 22, p[2]]], cloth('accent', { k: 0.92 }), 2) }
      trousers(cloth('slate'), { hip: 0.98, ankle: 0.74 }); shoe('boot', cloth('brown', { rough: 0.7 }), { sole: 'ink', lace: 'sand', tall: 26 })
    }
  }

  Object.assign(make, more({
    T, RoundedBoxGeometry, V, line, list, mix, step, front, tAt, side, mid, torso, chest, turn, down, facing, sleeve, leg, legOut, width: y => width(shape, y), FLOOR, E,
    cloth, metal, rib, sheet, solid, cord, dashes, on, inside, body, shell, hem, sleeves, trousers, shoe, band, tee, star, button, panel, patch, strap, hood, every,
    padded(k, f) { puff = k; f(); puff = 0 }
  }))

  // ---- following the skeleton ----
  function weights(l, x, y, z) {
    const two = (a, b, k) => [a, b, k]
    if (l === 'skirt') { // long hems follow both legs, blended in the middle
      if (y > -455) l = 'body'
      else { const h = 1 - step(-455, -600, y) * 0.85, k = step(-70, 70, x), low = step(-760, -1000, y) * 0.8; return h > 0.16 ? ['C_Hips', 'L_UpperLeg', (1 - h) * k, 'R_UpperLeg', (1 - h) * (1 - k)] : ['L_UpperLeg', 'R_UpperLeg', (1 - low) * (1 - k), 'L_LowerLeg', low * k, 'R_LowerLeg', low * (1 - k)] }
    }
    if (l === 'body') {
      if (y > -99) return two('C_UpperChest', 'C_Neck', 0.55 * step(-4, 26, y) * (1 - step(70, 105, abs(x))))
      if (y > -223) return two('C_Chest', 'C_UpperChest', step(-190, -110, y))
      if (y > -337) return two('C_Spine', 'C_Chest', step(-320, -240, y))
      return two('C_Hips', 'C_Spine', step(-400, -340, y))
    }
    const S = l.at(-1)
    if (l.startsWith('arm')) {
      const p = V(abs(x), y, z), along = p.clone().sub(V(...EL)), up = V(...EL).sub(V(...SH)).normalize(), low = V(...WR).sub(V(...EL)).normalize(), k = along.dot(up.add(low).normalize())
      return two(S + '_UpperArm', S + '_LowerArm', step(-34, 34, k))
    }
    if (l.startsWith('foot')) return y > FLOOR + 130 ? two(S + '_Foot', S + '_LowerLeg', step(FLOOR + 80, FLOOR + 170, y)) : two(S + '_Foot', S + '_ToeBase', step(60, 105, z) * (y < FLOOR + 70 ? 1 : 0))
    if (y > -640) return two(S + '_UpperLeg', 'C_Hips', step(-600, -446, y))
    return two(S + '_LowerLeg', S + '_UpperLeg', step(-826, -738, y))
  }
  // One skinned mesh for each material, ready to be bound.
  function sew(group, index) {
    group.updateMatrixWorld(true); const by = new Map(), p = V()
    group.traverse(o => {
      if (!o.isMesh) return
      let g = o.geometry; g.applyMatrix4(o.matrixWorld); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()])
      const P = g.attributes.position, N = g.attributes.normal, n = P.count, I = new Uint16Array(n * 4), W = new Float32Array(n * 4)
      for (let i = 0; i < n; i++) {
        p.fromBufferAttribute(P, i); const [a, b, k, c, d = 0, e, f = 0] = weights(o.userData.limb, p.x, p.y, p.z)
        I[i * 4] = index(a); I[i * 4 + 1] = index(b); W[i * 4] = 1 - k - d - f; W[i * 4 + 1] = k; if (c) { I[i * 4 + 2] = index(c); W[i * 4 + 2] = d } if (e) { I[i * 4 + 3] = index(e); W[i * 4 + 3] = f }
        P.setXYZ(i, -p.x / 1000, p.y / 1000 + 1.3, -p.z / 1000); N.setXYZ(i, -N.getX(i), N.getY(i), -N.getZ(i)) // the model looks along -z
      }
      g.setAttribute('skinIndex', new T.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(W, 4))
      if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g)
    })
    return [...by].map(([m, l]) => { const o = new T.SkinnedMesh(mergeGeometries(l), m); for (const g of l) g.dispose(); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; return o })
  }

  return {
    names: Object.keys(make),
    // The meshes of one outfit, made the first time it is worn.
    outfit(name, index, look) {
      if (look.outfit !== 'layers' && !Object.hasOwn(make, name)) name = 'trail'
      if (built.has(name)) {
        const meshes = built.get(name)
        built.delete(name)
        built.set(name, meshes)
        return meshes
      }
      into = new T.Group()
      limb = 'body'
      make[look.outfit === 'layers' ? 'layers' : name](look)
      const meshes = sew(into, index)
      built.set(name, meshes)
      if (built.size > 4) {
        const first = built.keys().next().value
        for (const o of built.get(first)) o.geometry.dispose()
        built.delete(first)
      }
      return meshes
    },
    free() {
      for (const suit of built.values()) for (const o of suit) o.geometry.dispose()
      for (const m of dyed.values()) m.dispose()
    },
    paint(look) {
      colors.outer.set(look.coatDye || '#255974')
      colors.bottom.set(look.legDye || '#35435d')
      colors.shoes.set(look.shoeDye || '#b65036')
      colors.main.set(look.jacket)
      colors.accent.set(look.lining)
      colors.metal.set(look.trimColor)
      for (const f of mats) f()
    }
  }
}
