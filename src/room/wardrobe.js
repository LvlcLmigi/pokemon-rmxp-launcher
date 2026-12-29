// Sol's other clothes. All of them are drawn here from curves, in the same local millimetres as the jacket in trainer.js:
// x to the side, y up, z to the front, with the neck at the origin.
import * as T from 'three'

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
  stripes: () => tile(8, 128, 30, 25, x => { x.fillStyle = '#000'; x.fillRect(0, 0, 8, 128); x.fillStyle = '#fff'; x.fillRect(0, 44, 8, 40) }, true)
}

export function wardrobe() {
  const group = new T.Group(), mats = [], built = {}
  const colors = { main: new T.Color(), accent: new T.Color(), metal: new T.Color(), white: new T.Color('#fff6ea'), ink: new T.Color('#1b2436') }
  let into

  // cloth('main', { k: .8 }) is the main color, a little darker. `mark` paints a pattern over it in a second color.
  function cloth(role, { k = 1, bump, deep = 1, mark, markRole = 'accent', rough = 0.86, metal = 0 } = {}) {
    return once([role, k, bump, deep, mark, markRole, rough].join(), () => {
      const m = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: rough, metalness: metal, vertexColors: true })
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
    })
  }
  const metal = (k = 1) => cloth('metal', { k, rough: 0.3, metal: 0.3 })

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
    const o = new T.Mesh(g, mat); into.add(o); return o
  }
  function solid(geo, mat, at, turn) {
    const n = geo.attributes.position.count; geo.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3))
    const o = new T.Mesh(geo, mat); if (at) o.position.set(...at); if (turn) o.rotation.set(...turn); into.add(o); return o
  }
  const cord = (pts, mat, r = 1, closed = false) => solid(new T.TubeGeometry(line(pts, closed), max(24, pts.length * 4), r, 10, closed), mat)
  function dashes(at, n, mat, r = 0.5) { for (let i = 0; i < n; i++) cord([at((i + 0.2) / n), at((i + 0.8) / n)], mat, r) }

  // ---- the body under the cloth ----
  const shape = line([[59, 15, 58], [70, 6, 65], [98, -7, 69], [126, -19, 79], [145, -42, 92], [152, -75, 104], [154, -112, 112], [154, -150, 115]])
  const E = 0.86
  function torso(t, a, off = 0, loose = 1) {
    const q = shape.getPoint(t), s = sin(a), f = front(a)
    const fold = loose * step(0.25, 0.7, t) * (2.4 * sin(a * 5 + t * 9) + 1.5 * sin(a * 11 - t * 13))
    const r = 1 + (off + fold) / 110
    return [q.x * r * sign(s) * abs(s) ** E, q.y - 9 * f * (1 - step(0, 0.3, t)) + off * 0.4, q.z * r * cos(a) - 8]
  }
  // the point on the chest at x, y
  function chest(x, y, off = 0) {
    let lo = 0, hi = 1
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (shape.getPoint(m).y - 9 * (1 - step(0, 0.3, m)) > y) lo = m; else hi = m }
    const q = shape.getPoint(lo), s = min(0.995, (abs(x) / q.x)) ** (1 / E)
    const a = Math.asin(s) * sign(x), p = torso(lo, a, off, 1)
    return [x, y, p[2]]
  }
  const body = (mat, { off = 0, loose = 1, from = 0, shade } = {}) => sheet(64, 120, (t, v) => torso(mix(from, 1, t), (v - 0.5) * 2 * PI, off, loose), mat,
    shade || ((t, v) => { const a = (v - 0.5) * 2 * PI; return mix(0.62, 1, step(0.02, 0.2, t)) * mix(1, 0.72, step(1.05, 1.5, abs(a)) * step(0.35, 0.6, t)) }))
  const arms = {}
  function sleeve(s, t, a, off = 0, fat = 1) {
    const c = arms[s] ||= line([[84, -50, -10], [116, -52, -9], [144, -69, -5], [162, -106, 1], [170, -160, 8]].map(([x, y, z]) => [x * s, y, z]))
    const p = c.getPoint(t), d = c.getTangent(t), R = mix(33, 39, step(0, 0.45, t)) * fat + off + 1.8 * sin(t * 24 + 2 * a) * step(0.3, 0.6, t) + 1.2 * sin(t * 41 - 3 * a) * step(0.4, 0.7, t)
    // a runs around the arm: 0 is outward, a quarter turn is the front
    return [p.x + d.y * -s * cos(a) * R * s * s, p.y + d.x * s * cos(a) * R, p.z + sin(a) * R * 1.04]
  }
  function sleeves(mat, { off = 0, fat = 1 } = {}) {
    for (const s of [-1, 1]) sheet(56, 48, (t, v) => sleeve(s, t, v * 2 * PI, off, fat), mat, (t, v) => mix(1, 0.7, max(0, -cos(v * 2 * PI))) * mix(0.78, 1, step(0.12, 0.42, t)))
  }

  // A band around the neck. `ribs` makes it knitted.
  function band(mat, { w = 60, d = 60, y = 15, dip = 9, h = 9, fat = 3.6, lean = 3, ribs = 0 } = {}) {
    sheet(28, ribs ? 720 : 120, (u, v) => {
      const a = v * 2 * PI, k = u * 2 * PI, rib = ribs ? 0.55 * cos(a * ribs) * max(0, cos(k)) : 0
      const out = cos(k) * fat + rib - lean * sin(k), up = sin(k) * h / 2
      return [(w + out) * sin(a), y - dip * front(a) + up, (d + out) * cos(a) - 8]
    }, mat, (u, v) => mix(0.55, 1, step(-0.7, 0.5, cos(u * 2 * PI))) * (ribs ? 0.9 + 0.1 * cos(v * 2 * PI * ribs) : 1))
  }
  const tee = role => { body(cloth(role), { loose: 0.4, off: -3 }); band(cloth(role, { k: 0.94 }), { h: 8, fat: 2.6, ribs: 60 }) }

  function star(R, mat, at, turn, depth = 1.2) {
    const s = new T.Shape()
    for (let i = 0; i < 16; i++) { const a = i * PI / 8, r = R * (i % 2 ? 0.26 : i % 4 ? 0.52 : 1); s[i ? 'lineTo' : 'moveTo'](sin(a) * r, cos(a) * r) }
    s.closePath()
    return solid(new T.ExtrudeGeometry(s, { depth, bevelThickness: 0.5, bevelSize: 0.4, bevelSegments: 2 }), mat, at, turn)
  }
  // which way the chest faces at x, y, so patches lie flat on it
  function facing(x, y) {
    const e = 5, a = V(...chest(x + e, y)).sub(V(...chest(x - e, y))), b = V(...chest(x, y + e)).sub(V(...chest(x, y - e)))
    const n = a.cross(b).normalize(); return [-Math.asin(n.y), Math.atan2(n.x, n.z), 0]
  }
  function button(x, y, mat, { r = 5, off = 4, holes = true, z } = {}) {
    const p = chest(x, y, off), turn = facing(x, y); if (z !== undefined) p[2] = z
    const g = new T.Group(); g.position.set(...p); g.rotation.set(turn[0], turn[1], 0, 'YXZ'); const was = into; was.add(g); into = g
    solid(new T.CylinderGeometry(r, r * 0.94, 2.2, 40).rotateX(PI / 2), mat); solid(new T.TorusGeometry(r * 0.86, 0.8, 8, 40), mat, [0, 0, 1])
    if (holes) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) solid(new T.SphereGeometry(0.75, 8, 6), cloth('ink'), [a * r * 0.27, b * r * 0.27, 1.1])
    into = was
  }
  // A flat piece on the chest between two edges, given as [x, y] by height.
  const panel = (left, right, mat, off, { n = 40, m = 24, puff = 0, shade } = {}) => sheet(n, m, (t, u) => {
    const [ax, ay] = left(t), [bx, by] = right(t), q = chest(mix(ax, bx, u), mix(ay, by, u), off)
    q[2] += puff * sin(u * PI) - (u === 0 || u === 1 ? 2 : 0); return q
  }, mat, shade)

  // ---- the outfits ----
  const make = {
    hoodie() {
      tee('white')
      const c = cloth('main', { bump: 'fleece', deep: 1.2 })
      body(c, { off: 3, from: 0.12 }); sleeves(c, { off: 2, fat: 1.04 })
      // the hood lies on the shoulders and its two edges cross at the front
      const inner = (a, l = 0) => { const f = front(a), b = 1 - f; return [(66 + 13 * sin(a) ** 2 + l) * sin(a), 22 * b - 30 * f, (62 + 17 * f + l) * cos(a) - 8] }
      const outer = a => { const f = front(a), b = front(a + PI); return [(118 + 8 * b) * sin(a), -8 - 44 * f + 6 * b, (90 + 6 * f + 26 * b) * cos(a) - 10] }
      const hood = (u, a) => {
        const p = inner(a), q = outer(a), h = sin(u * PI) ** 0.8, f = front(a)
        const w = 1.7 * sin(a * 7 + u * 5) * h
        return [mix(p[0], q[0], u) + sin(a) * 7 * h, mix(p[1], q[1], u) + (24 - 12 * f) * h + w, mix(p[2], q[2], u) + cos(a) * (6 + 5 * f) * h]
      }
      sheet(30, 140, (u, v) => hood(u, (v - 0.5) * 2 * PI), c, u => mix(1, 0.66, step(0.75, 1, u)))
      sheet(12, 140, (u, v) => { const a = (v - 0.5) * 2 * PI, p = hood(0, a); return [p[0] * (1 - 0.09 * u), p[1] - 17 * u, (p[2] + 8) * (1 - 0.09 * u) - 8] }, cloth('accent'), u => mix(1, 0.5, u))
      cord(list(80, v => hood(0.0, v * 2 * PI)).slice(0, -1), cloth('main', { k: 0.86 }), 2.6, true)
      cord(list(80, v => hood(0.1, v * 2 * PI)).slice(0, -1), cloth('main', { k: 0.7 }), 0.7, true)
      for (const s of [-1, 1]) {
        const p = hood(0.3, s * 0.36), z = V(...p)
        solid(new T.TorusGeometry(4, 1.3, 10, 32), metal(), [p[0], p[1], p[2] + 1], [-0.5, s * 0.3, 0])
        cord([[z.x, z.y, z.z], [z.x + s, z.y - 5, z.z + 5], chest(z.x + s * 2, -62, 8), chest(z.x - s, -84, 7), chest(z.x + s * 2, -104, 7)], cloth('accent'), 2.3)
      }
      const at = chest(58, -72, 4.5), turn = facing(58, -72)
      star(12, cloth('accent'), at, turn, 0.6)
    },
    sweater() {
      const c = cloth('main', { bump: 'knit', deep: 2.6 })
      body(c, { off: 4 }); sleeves(c, { off: 3, fat: 1.06 })
      // plaited cables down the front
      for (const x of [-46, 0, 46]) {
        for (let k = 0; k < 3; k++) cord(list(70, t => { const p = t * 5 * PI + k * 2 * PI / 3, y = mix(-6 - abs(x) * 0.12, -112, t), q = chest(x + 7.5 * sin(p), y, 4.5); q[2] += 2.6 * sin(2 * p) + 1; return q }), cloth('main', { k: 1.03, bump: 'knit', deep: 1 }), 4)
        for (const s of [-1, 1]) cord(list(24, t => chest(x + s * 15.5, mix(-8 - abs(x) * 0.12, -112, t), 4.6)), cloth('main', { k: 0.93 }), 1.7)
      }
      // a soft folded collar
      const ribs = 46
      const roll = (u, v) => {
        const a = v * 2 * PI, k = mix(-0.2, 1.12, u) * PI, rib = 1.1 * cos(a * ribs) * step(0, 0.2, u), slouch = 2.2 * sin(a * 3 + 1)
        return [(63 - 9 * cos(k) + rib) * sin(a) * (1 + 0.05 * sin(a) ** 2), 9 + 19 * sin(k) - 9 * front(a) - 8 * step(0.6, 1, u) + slouch, (62 - 9 * cos(k) + rib) * cos(a) - 7]
      }
      sheet(36, 736, roll, cloth('main'), (u, v) => (0.84 + 0.16 * cos(v * 2 * PI * ribs)) * mix(0.6, 1, step(0, 0.35, u)))
      sheet(16, 160, (u, v) => { const p = roll(1, v), k = u * PI; return [p[0] * (1 + 0.035 * sin(k)), p[1] + 2 - 7 * u, (p[2] + 7) * (1 + 0.035 * sin(k)) - 7] }, cloth('main', { k: 0.84 }))
    },
    cardigan() {
      body(cloth('accent'), { loose: 0.5, off: -2 }); band(cloth('accent', { k: 0.95 }), { h: 9, fat: 2.8, ribs: 60 })
      const c = cloth('main', { bump: 'knit', deep: 2.2 })
      const edge = y => mix(9, 60, step(-88, 8, y) ** 0.8) // how far the opening is from the middle
      for (const s of [-1, 1]) {
        // each side runs from the opening round to the back
        const near = t => { const p = shape.getPoint(t), e = edge(p.y); return Math.asin(min(0.98, (e / p.x) ** (1 / E))) }
        sheet(64, 70, (t, v) => torso(t, s * mix(near(t), PI, v), 8), c, (t, v) => mix(1, 0.74, step(0.35, 0.6, v) * step(0.35, 0.6, t)) * mix(0.8, 1, step(0, 0.12, t)))
        const rim = (t, u) => { const a = near(t) + mix(-0.075, 0.09, u) * mix(1.5, 1, t), q = torso(t, s * a, 9 + 3.4 * sin(u * PI)); return q }
        sheet(300, 14, rim, cloth('main', { k: 0.8 }), t => 0.88 + 0.12 * cos(t * 420))
        const pocket = y => [s * 46, y]
        panel(t => [pocket(0)[0], mix(-70, -112, t)], t => [s * 100, mix(-74, -112, t)], c, 11)
        cord(list(16, u => chest(s * mix(52, 101, u), mix(-69.5, -73.5, u), 12)), cloth('main', { k: 0.8 }), 2.8)
      }
      sheet(12, 90, (u, v) => { const a = mix(1.0, 2 * PI - 1.0, v), k = u * PI; return [(66 + 5 * sin(k)) * sin(a), 20 - 10 * front(a) - 12 * u + 4 * sin(k), (65 + 5 * sin(k)) * cos(a) - 8] }, cloth('main', { k: 0.8 }))
      sleeves(c, { off: 5, fat: 1.05 })
      for (const y of [-70, -92]) button(-9, y, cloth('metal', { rough: 0.5 }), { off: 14, r: 5.4 })
    },
    pajamas() {
      tee('white')
      const c = cloth('main', { mark: 'stars' }), trim = cloth('accent')
      const gap = y => mix(0, 47, step(-46, 10, y) ** 0.9)
      for (const s of [-1, 1]) {
        const near = t => { const p = shape.getPoint(t), e = gap(p.y) - (s > 0 ? 7 : -7) * step(-20, -50, p.y); return Math.asin(max(-0.98, min(0.98, sign(e) * (abs(e) / p.x) ** (1 / E)))) }
        sheet(64, 70, (t, v) => torso(t, s * mix(near(t), PI, v), 4 + (s < 0 ? 1.4 : 0)), c, (t, v) => mix(1, 0.74, step(0.4, 0.62, v) * step(0.35, 0.6, t)))
      }
      const flapY = 14
      for (const s of [-1, 1]) {
        // the collar stands behind the neck and folds down into a notched point
        const top = line([[0, 27, -72], [40, 26, -58], [66, 21, -20], [63, 14, 22], [44, 3, 54], [21, -21, 76], [2, -46, 88]].map(([x, y, z]) => [x * s, y, z]))
        const low = line([[0, 6, -88], [52, 5, -72], [92, 3, -24], [98, -8, 24], [84, -24, 62], [56, -38, 86], [2, -50, 91]].map(([x, y, z]) => [x * s, y, z]))
        const flap = (t, u) => { const p = top.getPoint(t).lerp(low.getPoint(t), u); p.y += 5 * sin(u * PI) * (1 - t); p.z += (7 * sin(u * PI) + 6 * u) * sin(min(1, t * 1.25) * PI) + 6 * step(0.6, 0.9, t); return p.toArray() }
        sheet(70, 16, flap, c, (t, u) => mix(0.9, 1, u))
        cord(list(60, t => flap(t, 1)), trim, 1.5); cord(list(60, t => flap(t, 0)), cloth('main', { k: 0.8 }), 1.6)
        const cut = 0.75; cord([flap(cut, 0.3), flap(cut + 0.012, 0.65), flap(cut + 0.02, 1)], cloth('main', { k: 0.7 }), 0.9)
      }
      cord(list(24, t => chest(8, mix(-52, -112, t), 7)), trim, 1.4)
      for (const y of [-62, -84]) button(0, y, cloth('white'), { off: 7, r: 5 })
      panel(t => [38, mix(-62, -112, t)], t => [88, mix(-65, -112, t)], c, 7)
      cord(list(16, u => chest(mix(37, 89, u), mix(-61.5, -64.5, u), 8)), trim, 1.7)
      sleeves(c, { off: 3 })
    },
    varsity() {
      tee('white')
      const c = cloth('main', { bump: 'fleece', deep: 0.8 }), arm = cloth('accent', { rough: 0.55 })
      const gap = y => mix(0.2, 44, step(-62, 10, y))
      for (const s of [-1, 1]) {
        const near = t => { const p = shape.getPoint(t); return Math.asin(min(0.98, (gap(p.y) / p.x) ** (1 / E))) }
        sheet(64, 70, (t, v) => torso(t, s * mix(near(t), PI, v), 5), c, (t, v) => mix(1, 0.74, step(0.4, 0.62, v) * step(0.35, 0.6, t)))
        cord(list(40, t => torso(mix(0.12, 1, t), s * near(mix(0.12, 1, t)), 5)), cloth('main', { k: 0.72 }), 1.8)
      }
      // striped ribbed collar, open at the front
      const collar = (u, v) => { const a = mix(0.56, 2 * PI - 0.56, v), k = u * PI, f = front(a), tall = mix(0.45, 1, step(0, 0.1, min(v, 1 - v))), rib = 0.6 * cos(a * 70); return [(65 + 9 * f + 8 * u + 5 * sin(k) + rib) * sin(a), 25 - 24 * f - 22 * u * tall + 5 * sin(k), (63 + 14 * f + 9 * u + 5 * sin(k) + rib) * cos(a) - 8] }
      sheet(20, 700, collar, cloth('main', { k: 0.82 }), (u, v) => 0.88 + 0.12 * cos(mix(0.5, 2 * PI - 0.5, v) * 70))
      for (const u of [0.36, 0.62]) sheet(4, 500, (q, v) => { const p = collar(mix(u, u + 0.13, q), v), n = 1.03; return [p[0] * n, p[1] + 0.5, (p[2] + 8) * n - 8] }, cloth('accent'))
      sleeves(arm, { off: 3, fat: 1.05 })
      for (const y of [-68, -90]) button(-9, y, metal(), { off: 7, r: 4.6, holes: false })
      // the badge on the chest
      const at = [54, -58], g = new T.Group(), was = into; g.position.set(...chest(...at, 7)); g.rotation.set(facing(...at)[0], facing(...at)[1], 0, 'YXZ'); into.add(g); into = g
      solid(new T.CylinderGeometry(17, 17, 1.6, 56).rotateX(PI / 2), cloth('accent')); solid(new T.TorusGeometry(17, 1.1, 8, 56), cloth('main', { k: 0.6 }), [0, 0, 0.6]); star(13, metal(0.8), [0, 0, 0.8]); into = was
    },
    overalls() {
      const s1 = cloth('accent', { mark: 'stripes', markRole: 'white' })
      body(s1, { off: 0, loose: 0.7 }); band(cloth('accent', { k: 0.95 }), { h: 10, fat: 3, ribs: 60 }); sleeves(s1, { off: 1 })
      const c = cloth('main', { bump: 'denim', deep: 0.9 }), dark = cloth('main', { k: 0.72 }), thread = cloth('metal', { k: 1.05 })
      const half = y => mix(52, 66, step(-52, -112, y))
      panel(t => { const y = mix(-50, -112, t); return [-half(y), y] }, t => { const y = mix(-50, -112, t); return [half(y), y] }, c, 7)
      panel(t => [-half(-50) - 0.5, mix(-49, -58, t)], t => [half(-50) + 0.5, mix(-49, -58, t)], cloth('main', { bump: 'denim', deep: 0.9, k: 0.93 }), 8.4)
      for (const y of [-50.6, -57]) dashes(u => chest(mix(-50, 50, u), y, 9.4), 26, thread, 0.55)
      for (const s of [-1, 1]) {
        dashes(u => { const y = mix(-60, -110, u); return chest(s * (half(y) - 4), y, 8.2) }, 13, thread, 0.55)
        // straps go over the shoulders
        const top = x => { let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (shape.getPoint(m).x < abs(x)) lo = m; else hi = m } return shape.getPoint(lo).y }
        const strap = (t, u) => { const x = s * (mix(42, 80, t ** 1.3) + mix(-11, 11, u)), p = chest(x, mix(-62, top(x) - 1, t), mix(11, 5, t)); p[1] += 5 * step(0.5, 1, t); p[2] += 1.4 * sin(u * PI); return p }
        sheet(60, 10, strap, c, (t, u) => (u === 0 || u === 1 ? 0.7 : 1)); for (const u of [0, 1]) cord(list(40, t => strap(t, u)), dark, 0.9)
        for (const u of [0.14, 0.86]) dashes(t => { const p = strap(t * 0.97, u); p[2] += 0.9; p[1] += 0.5 * t; return p }, 18, thread, 0.5)
        // buckle and button
        const b = chest(s * 42, -61, 14); cord([[b[0] - 13, b[1] + 7, b[2] - 1], [b[0] + 13, b[1] + 7, b[2] - 1], [b[0] + 10, b[1] - 6, b[2] + 1], [b[0], b[1] - 10, b[2] + 1], [b[0] - 10, b[1] - 6, b[2] + 1]], metal(), 1.7, true)
        button(s * 42, -65, metal(), { off: 14, r: 5.6, holes: false })
      }
      const pocket = t => mix(-72, -112, t)
      panel(t => [-27, pocket(t)], t => [27, pocket(t)], c, 9.5); dashes(u => chest(mix(-25, 25, u), -74.5, 11), 13, thread, 0.55)
      cord(list(12, u => chest(mix(-27, 27, u), -72, 10)), dark, 1.1); for (const s of [-1, 1]) cord(list(12, u => chest(s * 27, pocket(u), 10)), dark, 1)
      star(8.5, thread, chest(0, -84, 11), facing(0, -84), 0.4)
    },
    winter() {
      const c = cloth('main', { bump: 'fleece', deep: 1.6 }), dark = cloth('main', { k: 0.7 })
      body(c, { off: 9, loose: 0.8, from: 0.1 }); sleeves(c, { off: 6, fat: 1.08 })
      cord(list(24, t => chest(13, mix(-30, -112, t), 10.5)), dark, 1.6)
      const wood = metal(0.8)
      for (const y of [-66, -90]) { // rope loops and toggles
        for (const s of [-1, 1]) cord([chest(s * 34, y + 3, 11), chest(s * 18, y + 3, 12), chest(s * 5, y, 14), chest(s * 18, y - 3, 12), chest(s * 34, y - 3, 11)], cloth('ink'), 1.3)
        const p = chest(0, y, 16); solid(new T.CapsuleGeometry(3.8, 17, 8, 20).rotateZ(PI / 2), wood, p)
        for (const s of [-1, 1]) { const q = chest(s * 36, y, 10.5); solid(new T.SphereGeometry(6, 24, 12).scale(1, 1, 0.35), dark, q) }
      }
      // a thick scarf: two soft turns and one hanging end
      const knit = cloth('accent', { bump: 'knit', deep: 2.4 })
      const turn = (w, d, y, dip, fat, tilt, ph) => sheet(26, 160, (u, v) => {
        const a = v * 2 * PI, k = u * 2 * PI, f = front(a), R = fat * (1 + 0.1 * sin(a * 4 + ph) + 0.07 * sin(k * 3 + a * 2 + ph)), out = cos(k) * R
        return [(w + out) * sin(a), y - dip * f + tilt * sin(a) + sin(k) * R * 1.05, (d + out + 5 * f) * cos(a) - 8]
      }, knit, (u, v) => mix(0.55, 1, step(-0.9, 0.3, sin(u * 2 * PI))) * (0.95 + 0.05 * sin(v * 9 * PI)))
      turn(80, 78, -8, 14, 16, 3, 2); turn(69, 67, 13, 9, 14, -3, 0)
      const tail = (t, u) => { const y = mix(-22, -84, t), x = 40 + 5 * t + mix(-15, 15, u) * mix(0.75, 1.05, t), p = chest(x, y, 14 + 6 * sin(u * PI) + 1.5 * sin(u * 13)); p[2] += 12 * (1 - step(0, 0.5, t)); return p }
      sheet(50, 26, tail, knit, (t, u) => mix(0.6, 1, step(0, 0.3, t)) * (0.9 + 0.1 * sin(u * PI)))
      const white = cloth('white', { bump: 'knit', deep: 2 })
      for (const t of [0.6, 0.76]) sheet(8, 26, (q, u) => { const p = tail(mix(t, t + 0.08, q), u); p[2] += 0.9; return p }, white)
      for (let i = 0; i < 9; i++) { const p = tail(1, (i + 0.5) / 9); cord([p, [p[0] + 0.6 * sin(i), p[1] - 6, p[2] + 1], [p[0] + 1.2 * sin(i * 2), p[1] - 13, p[2]]], cloth('accent', { k: 0.92 }), 1.5) }
    }
  }

  return {
    group,
    // Dress Sol in one of these; false means the outfit isn't in here and the trail jacket should show.
    wear(look) {
      const known = Object.hasOwn(make, look.outfit)
      if (known && !built[look.outfit]) { into = built[look.outfit] = new T.Group(); group.add(into); make[look.outfit]() }
      for (const k in built) built[k].visible = k === look.outfit
      colors.main.set(look.jacket); colors.accent.set(look.lining); colors.metal.set(look.trimColor)
      for (const f of mats) f()
      return known
    }
  }
}
