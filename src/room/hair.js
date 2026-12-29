// Sol's hairstyles. The model's hair is a set of locks, each a row of small rings. Here the locks are read once and
// combed along new lines, or replaced with coils, braids and buns that use the same strands of color.
// Everything is in the model's own metres: up is y, the face looks along -z, and Sol's left is -x.
import * as T from 'three'

const { sin, cos, abs, max, min, PI, sqrt } = Math
const V = (...a) => new T.Vector3(...a)
const mix = (a, b, t) => a + (b - a) * t
const step = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const line = pts => new T.CatmullRomCurve3(pts.map(p => (p.isVector3 ? p : V(...p))))
const H = V(0, 1.488, 0.012), R = V(0.106, 0.122, 0.116) // the middle of the head, and its size with hair
const noise = i => { const x = sin(i * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x) }
const onHead = (d, lift = 0) => V(d.x * (R.x + lift), d.y * (R.y + lift), d.z * (R.z + lift)).add(H)
const dirOf = p => V((p.x - H.x) / R.x, (p.y - H.y) / R.y, (p.z - H.z) / R.z).normalize()
const slerp = (a, b, t) => { const w = Math.acos(min(1, max(-1, a.dot(b)))); if (w < 1e-4) return a.clone(); return a.clone().multiplyScalar(sin((1 - t) * w)).addScaledVector(b, sin(t * w)).divideScalar(sin(w)) }

function frame(at, s, ref, p = at(s)) { // along the lock, outward, across
  const t = at(min(1, s + 0.01)).sub(at(max(0, s - 0.01))).normalize(), o = ref(s, p).clone(); o.addScaledVector(t, -o.dot(t)).normalize()
  return { p, t, o, b: V().crossVectors(t, o) }
}
const away = (s, p) => V(p.x - H.x, (p.y - H.y) * (p.y > H.y ? 1 : 0.15), p.z - H.z) // out from the head

export function salon(meshes, headBone, tie) {
  const main = meshes[0], parent = main.parent, bone = main.skeleton.bones.indexOf(headBone), locks = read(main.geometry), made = {}
  let shown = null
  const kind = (...k) => locks.filter(l => k.includes(l.kind))

  // ---- a style is built from these ----
  let out, ties
  function ring(points, normals, uvs) { for (let i = 0; i < points.length; i++) { out.p.push(...points[i].toArray()); out.n.push(...normals[i].toArray()); out.uv.push(...uvs[i]) } }
  // Lays a lock along a new line. `w` widens it, `n` is how many rings it gets.
  function comb(l, at, { ref = away, w = () => 1, deep = 1, n = l.rings.length } = {}) {
    const start = out.p.length / 3
    for (let i = 0; i < n; i++) {
      const s = i / (n - 1), k = s * (l.rings.length - 1), a = l.rings[Math.floor(k)], b = l.rings[min(l.rings.length - 1, Math.floor(k) + 1)], m = k % 1, f = frame(at, s, ref), ww = w(s)
      const pos = (q, c) => f.p.clone().addScaledVector(f.t, q[0] * c).addScaledVector(f.o, q[1] * c * deep).addScaledVector(f.b, q[2] * c)
      ring(a.off.map((q, j) => pos(q.map((v, x) => mix(v, b.off[j][x], m)), ww)), a.nor.map(q => V().addScaledVector(f.t, q[0]).addScaledVector(f.o, q[1]).addScaledVector(f.b, q[2])), a.uv.map((q, j) => [mix(q[0], b.uv[j][0], m), mix(q[1], b.uv[j][1], m)]))
      if (i) for (const h of [0, 3]) for (const e of [0, 1]) { const x = start + i * 6 + h + e; out.i.push(x - 6, x, x - 5, x - 5, x, x + 1) }
    }
  }
  // A round strand: coils, braids, buns and locs. `flat` squeezes it.
  function tube(at, r, { n = 40, sides = 7, ref = away, u0 = 0, u1 = 0.5, v0 = 0.15, v1 = 0.62, flat = 1 } = {}) {
    const start = out.p.length / 3
    for (let i = 0; i <= n; i++) {
      const s = i / n, f = frame(at, s, ref), rr = r(s)
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * 2 * PI, d = V().addScaledVector(f.o, cos(a) * flat).addScaledVector(f.b, sin(a))
        out.p.push(...f.p.clone().addScaledVector(d, rr).toArray()); out.n.push(...V().addScaledVector(f.o, cos(a)).addScaledVector(f.b, sin(a) * flat).normalize().toArray()); out.uv.push(mix(u0, u1, abs(1 - 2 * j / sides)), mix(v0, v1, s))
        if (i && j) { const x = start + i * (sides + 1) + j; out.i.push(x - sides - 2, x - 1, x - sides - 1, x - sides - 1, x - 1, x) }
      }
    }
  }
  const ribbon = (at, r, dir) => ties.push({ at, r, dir })

  const own = l => s => l.curve.getPoint(s)
  // the original line, cut to `k` of its length, with an extra push
  const trimmed = (l, k, push) => s => { const p = l.curve.getPoint(s * k); return push ? push(p, s) : p }
  // the original line, then further down to `y`, clear of the shoulders
  function longer(l, y, { wave = 0, turns = 3, out: far = 0.012, curl = 0 } = {}) {
    const e = l.end, seed = l.id * 1.7, len = e.y - y, d = V(e.x, 0, e.z - H.z).normalize(), kink = 0.5
    const push = l.kind === 'back' || l.kind === 'side' ? far : 0.006
    return s => {
      const p = s < kink ? l.curve.getPoint(s / kink) : e.clone(), q = max(0, (s - kink) / (1 - kink))
      p.y -= q * len; p.addScaledVector(d, push * sin(min(1, q * 1.3) * PI * 0.5) - 0.02 * q * q * (len > 0.1 ? 1 : 0)); if (p.z > 0.03) p.z += 0.05 * step(1.41, 1.27, p.y) * min(1, (p.z - 0.03) / 0.05) // over a hood or a collar
      if (abs(p.x) < 0.075 && p.z < 0 && q > 0) p.z -= 0.022 * q // in front of the chest, not in it
      if (wave) { const g = wave * step(0.22, 0.6, s), a = s * turns * 2 * PI + (l.id % 3) * 0.5; p.addScaledVector(d, g * sin(a)).add(V(-d.z, 0, d.x).multiplyScalar(g * 0.8 * cos(a + seed * 0.1))) }
      if (curl) { p.addScaledVector(d, curl * step(0.8, 1, s)); p.y += abs(curl) * 0.8 * step(0.85, 1, s) }
      return p
    }
  }
  const bangs = () => { for (const l of kind('bang')) comb(l, own(l)) }
  const face = (k = 1) => { for (const l of kind('front')) comb(l, trimmed(l, k)) }
  const sweepBangs = () => { for (const l of kind('bang')) comb(l, trimmed(l, 1, (p, s) => { p.x += 0.045 * s * s; p.z -= 0.004 * s; p.y += 0.01 * s; return p })) }

  // Hair pulled back over the head from the whole hairline to one place, given as a direction.
  function gather(to, { part, top = true, lift = 0.004 } = {}) {
    const src = kind('back'), g = V(...to).normalize(), roots = []
    if (part !== 1) tube(q => V(H.x, H.y + 0.016, H.z + mix(-0.42, 0.5, q) * R.z), q => sqrt(1 - mix(-0.42, 0.5, q) ** 2) * (0.098 - 0.02 * step(0.6, 1, q)), { n: 16, sides: 28, ref: () => V(0, 1, 0) }) // no gaps on top
    for (let i = 0; i <= 26; i++) { const q = i / 13 - 1, a = q * 2.02, y = mix(1.384, 1.535, step(0.18, 1, abs(q))); roots.push(V(sin(a) * R.x, y - H.y, cos(a) * R.z)) }
    const crown = roots.length
    if (top) for (let i = 0; i <= 28; i++) { const q = i / 14 - 1; roots.push(V(q * 0.086, 0.088 - 0.036 * q * q, -0.076 + 0.022 * q * q)) }
    const line0 = roots.length
    if (part) for (let i = 0; i <= 15; i++) { const a = mix(-0.5, 2.05, i / 15); roots.push(V(part * 0.0015, cos(a) * R.y, sin(a) * R.z)) } // hair parted down the middle
    roots.forEach((r, i) => {
      if (part && i < line0 && r.x * part < 0.006) return
      const a = V(r.x / R.x, r.y / R.y, r.z / R.z).normalize(), l = src[(i * 5) % src.length], front = i >= crown, lay = lift + (front ? 0.0008 : 0.0022) * (i % 3)
      const m = a.clone().add(g).add(V(0, front && !part ? 0.5 : 0, part ? 0.1 : 0.75)).normalize() // round the back of the head, never across the face
      const at = s => onHead(slerp(slerp(a, m, s), slerp(m, g, s), s), lay - (front ? 0.024 : 0.007) * (1 - step(0, front ? 0.3 : 0.12, s)) + (front ? -0.008 * (1 - step(0.2, 0.7, s)) : 0) + 0.004 * sin(s * PI))
      const span = at(0).distanceTo(at(0.5)) * 2 // short ones near the tie stay narrow
      comb(l, at, { n: 26, deep: 0.35, w: s => mix(1.5, 0.5, step(0.35, 1, s)) * min(1, 0.45 + span * 6) * (front ? mix(0.35, 0.62, step(0, 0.2, s)) : 1) })
    })
    return onHead(g, lift + 0.004)
  }
  // A tail of loose locks along a line.
  function tail(at, r, { count = 14, wave = 0, turns = 3, w = 1, n = 44 } = {}) {
    const src = kind('back')
    for (let i = 0; i < count; i++) {
      const inner = i % 3 === 0 ? 0.35 : 1, a = i / count * 2 * PI, cut = 1 - 0.14 * noise(i + 3)
      const mid = s => at(s), ref = (s, p) => p.clone().sub(mid(s * cut)).addScaledVector(V(cos(a), 0.01, sin(a)), 1e-3)
      const go = s => { const q = s * cut, f = frame(mid, q, () => V(0, 0.2, 1)), k = r * inner * (0.35 + 1.0 * sin(min(1, q * 1.25 + 0.06) * PI * 0.72)) * (1 - 0.55 * step(0.65, 1, q)); const p = f.p.clone().addScaledVector(f.o, cos(a) * k).addScaledVector(f.b, sin(a) * k); if (wave) { const e = wave * step(0.1, 0.4, q); p.x += e * sin(q * turns * 2 * PI + i * 0.35); p.z += e * 0.6 * cos(q * turns * 2 * PI + i * 0.35) } return p }
      comb(src[(i * 7) % src.length], go, { n, ref, w: s => w * mix(0.75, 1.15, step(0, 0.3, s)) })
    }
  }
  // Three strands plaited along a line, with a loose end.
  function braid(at, r, { turns = 6 } = {}) {
    for (let k = 0; k < 3; k++) {
      const ph = k * 2 * PI / 3, go = s => { const f = frame(at, s, () => V(0, 0.15, 1)), p = s * turns * 2 * PI + ph, th = r * mix(1, 0.62, s); return f.p.clone().addScaledVector(f.b, th * 0.78 * sin(p)).addScaledVector(f.o, th * 0.42 * sin(2 * p)) }
      tube(go, s => r * 0.68 * mix(1, 0.62, s), { n: turns * 18, sides: 8, ref: () => V(0, 0.15, 1), u0: 0.05 + k * 0.15, u1: 0.45 + k * 0.15, v0: 0.2, v1: 0.55, flat: 0.8 })
    }
    const a = at(1), d = at(1).sub(at(0.96)).normalize(), end = s => a.clone().addScaledVector(d, s * 0.055).add(V(0, 0, -0.004 * s))
    const src = kind('back'); for (let i = 0; i < 6; i++) { const q = i / 6 * 2 * PI; comb(src[i * 3], s => end(s).add(V(cos(q), 0, sin(q)).multiplyScalar(r * 0.5 * sin((s * 0.8 + 0.12) * PI))), { n: 12, ref: () => V(cos(q), 0.01, sin(q)), w: () => 0.45 }) }
    ribbon(a, r * 0.62, d)
  }
  // A bun: one thick rope wound up to the middle.
  function bun(c, dir, r, turns = 2.4) {
    const d = V(...dir).normalize(), x = V(0, 1, 0).cross(d); if (x.length() < 0.1) x.set(1, 0, 0); x.normalize(); const y = d.clone().cross(x)
    for (const [k, off] of [[0, 0], [1, PI]]) tube(s => { const a = s * turns * 2 * PI + off, q = r * 0.66 * (1 - s) ** 0.75; return c.clone().addScaledVector(x, cos(a) * q).addScaledVector(y, sin(a) * q).addScaledVector(d, r * (0.22 + 0.62 * s)) }, s => r * mix(0.42, 0.3, s), { n: 72, sides: 10, v0: 0.2, v1: 0.5, ref: (s, p) => p.clone().sub(c).addScaledVector(d, -0.2 * r), u0: k * 0.3, u1: 0.6 + k * 0.3 })
    tube(s => c.clone().addScaledVector(d, mix(-0.1, 0.75, s) * r), s => r * 0.62 * sqrt(max(0.02, 1 - s ** 2.6)), { n: 10, sides: 16, ref: () => x })
  }
  const spring = (axis, r, turns, thick, n, grow = 0.2, id = 0) => {
    const go = s => { const f = frame(axis, s, away), a = s * (turns + noise(id) - 0.5) * 2 * PI + noise(id + 31) * 6.3, k = r * step(0, grow, s); return f.p.clone().addScaledVector(f.o, cos(a) * k + k * 0.4).addScaledVector(f.b, sin(a) * k) }
    tube(go, s => thick * (0.55 + 0.45 * step(0, 0.25, s)) * (1 - 0.75 * step(0.86, 1, s)), { n, sides: 5, u0: (id % 4) * 0.12, u1: 0.5 + (id % 4) * 0.12 })
  }
  // Small coils all over a rounded shape. `keep` says where on the unit ball they grow.
  function coils(count, c, size, keep, { len = 0.03, r = 0.0062, thick = 0.0042 } = {}) {
    for (let i = 0; i < count; i++) {
      const y = 1 - 2 * (i + 0.5) / count, a = i * 2.39996, q = sqrt(1 - y * y), d = V(q * cos(a), y, q * sin(a)); if (!keep(d)) continue
      const side = V(noise(i) - 0.5, noise(i + 50) - 0.7, noise(i + 90) - 0.5), from = V(d.x * size.x, d.y * size.y, d.z * size.z).add(c), L = len * (0.8 + 0.4 * noise(i + 7)), n = d.clone().addScaledVector(side, 0.7).normalize()
      const f = V(0.3, 1, 0.2).cross(n).normalize(), g = n.clone().cross(f), t = 2.4
      tube(s => { const w = s * t * 2 * PI + i, k = r * (0.5 + 0.5 * step(0, 0.3, s)); return from.clone().addScaledVector(n, s * L - 0.008).addScaledVector(f, cos(w) * k).addScaledVector(g, sin(w) * k) }, s => thick * (1 - 0.6 * step(0.8, 1, s)), { n: 20, sides: 5, ref: () => n, u0: (i % 5) * 0.1, u1: 0.4 + (i % 5) * 0.1 })
    }
  }

  // ---- the styles ----
  const styles = {
    pixie() {
      bangs(); face(0.55)
      for (const k0 of [0.88, 0.66, 0.48]) for (const l of kind('back', 'side')) { // three layers, each shorter than the one under it
        const k = (l.kind === 'side' ? 0.8 : 1) * k0 + 0.07 * noise(l.id + k0 * 40), under = k0 > 0.8 ? 0.2 : 0.09
        comb(l, trimmed(l, k, (p, s) => p.addScaledVector(V(p.x, 0, p.z - H.z), -under * step(0.45, 1, s) + (0.9 - k0) * 0.05)), { w: s => 1.1 - 0.75 * step(0.55, 1, s) })
      }
    },
    tousled() { // short, with tips that go their own way
      for (const l of kind('bang')) comb(l, trimmed(l, 1, (p, s) => { const q = step(0.45, 1, s); p.x += (noise(l.id) - 0.4) * 0.05 * q; p.z -= 0.01 * q; p.y += 0.012 * q * noise(l.id + 4); return p }))
      for (const l of kind('front')) comb(l, trimmed(l, 0.66, (p, s) => { p.x += Math.sign(p.x) * 0.012 * step(0.5, 1, s); return p }), { w: s => 1 - 0.5 * s })
      for (const layer of [0, 1, 2]) for (const l of kind('back', 'side')) {
        const k = (l.kind === 'side' ? 0.76 : 0.9) - layer * 0.17 + 0.08 * noise(l.id + layer), far = 0.008 + 0.02 * noise(l.id + 11 + layer), sw = (noise(l.id + 21 + layer) - 0.5) * 0.045
        comb(l, trimmed(l, k, (p, s) => { const q = step(0.5, 1, s) ** 1.3, d = V(p.x, 0, p.z - H.z).normalize(); return p.addScaledVector(d, far * q + layer * 0.007 - (layer ? 0 : 0.012 * step(0.4, 0.8, s))).add(V(-d.z, 0, d.x).multiplyScalar(sw * q)) }), { w: s => 1.15 - 0.95 * step(0.55, 1, s) })
      }
    },
    swept() { // long on top and combed over, close at the sides
      const top = kind('back')
      for (let i = 0; i < 19; i++) { // over the top, from one side to the other
        const z = mix(-0.088, 0.088, i / 18), a = V(-0.62, 0.72, z / R.z).normalize(), m = V(0.12, 1, z / R.z - 0.12).normalize(), b = V(0.93, 0.3 - 0.16 * noise(i), z / R.z * 1.02 - 0.16).normalize()
        comb(top[(i * 3) % top.length], s => onHead(s < 0.45 ? slerp(a, m, s / 0.45) : slerp(m, b, (s - 0.45) / 0.55), 0.004 + 0.02 * sin(min(1, s * 1.15) * PI) + 0.002 * (i % 2)), { n: 30, w: s => 1.35 * (1 - 0.7 * step(0.5, 1, s)) })
      }
      sweepBangs()
      for (const l of kind('back', 'side')) comb(l, trimmed(l, (l.kind === 'side' ? 0.6 : 0.82) + 0.05 * noise(l.id), (p, s) => p.addScaledVector(V(p.x, 0, p.z - H.z), -0.1 * step(0.3, 0.8, s))), { w: s => 1.05 - 0.7 * step(0.55, 1, s) })
    },
    wavy() { bangs(); for (const l of kind('front')) comb(l, longer(l, 1.3, { wave: 0.007, turns: 2.6 }), { n: 60 }); for (const l of kind('back', 'side')) comb(l, longer(l, 1.17 + 0.03 * noise(l.id), { wave: 0.011, turns: 3.2, out: 0.03 }), { n: 74, w: s => 1.15 + 0.35 * step(0.4, 0.9, s) }) },
    hime() { bangs(); for (const l of kind('front')) comb(l, trimmed(l, 0.97)); for (const l of kind('back', 'side')) comb(l, longer(l, 0.96, { out: 0.026 }), { n: 60, w: s => 1.05 + 0.15 * s }) },
    halfup() {
      bangs(); face(); for (const l of kind('back', 'side')) comb(l, longer(l, 1.21 + 0.02 * noise(l.id), { out: 0.02, curl: 0.012 }), { n: 60, w: s => 1.05 + 0.2 * s })
      const src = kind('back'), g = V(0, 0.5, 0.9).normalize()
      for (let i = 0; i <= 18; i++) { const q = i / 9 - 1, a = V(q * 0.98, mix(0.86, 0.36, abs(q)), -0.52 + 0.12 * abs(q)).normalize(); comb(src[(i * 5) % src.length], s => onHead(slerp(a, g, s), 0.007 + 0.002 * (i % 2) - 0.006 * (1 - step(0, 0.15, s))), { n: 24, w: s => mix(1.1, 0.45, step(0.3, 1, s)) }) }
      const c = onHead(g, 0.008); const l = line([c, c.clone().add(V(0, -0.004, 0.022)), c.clone().add(V(0, -0.07, 0.034)), c.clone().add(V(0, -0.19, 0.024))]); tail(q => l.getPoint(q), 0.02, { count: 10, w: 0.8 }); ribbon(c.clone().add(V(0, 0, 0.008)), 0.013, V(0, 0.2, 1))
    },
    ponytail() {
      bangs(); face(0.96); const c = gather([0, 0.62, 0.8]), l = line([c, c.clone().add(V(0, 0.024, 0.036)), c.clone().add(V(0, -0.03, 0.085)), c.clone().add(V(0, -0.15, 0.1)), c.clone().add(V(0, -0.33, 0.075))])
      tail(s => l.getPoint(s), 0.034, { count: 18, w: 1.15 }); ribbon(c.clone().add(V(0, 0.007, 0.01)), 0.016, V(0, 0.6, 0.8))
    },
    lowpony() {
      sweepBangs(); face(); const c = gather([0, -0.42, 0.95]), l = line([c, c.clone().add(V(0, -0.008, 0.03)), c.clone().add(V(0, -0.1, 0.055)), c.clone().add(V(0, -0.27, 0.04))])
      tail(s => l.getPoint(s), 0.027, { count: 15, wave: 0.004, w: 1.05 }); ribbon(c.clone().add(V(0, -0.004, 0.009)), 0.016, V(0, -0.3, 1))
    },
    sidepony() {
      bangs(); face(); const c = gather([-0.88, -0.38, 0.42]), l = line([c, c.clone().add(V(-0.03, -0.012, 0)), c.clone().add(V(-0.045, -0.08, -0.045)), c.clone().add(V(-0.012, -0.2, -0.105)), c.clone().add(V(0.004, -0.3, -0.115))])
      tail(s => l.getPoint(s), 0.026, { count: 15, wave: 0.005, w: 1.05 }); ribbon(c.clone().add(V(-0.009, -0.003, 0)), 0.015, V(-1, -0.3, 0))
    },
    twintails() {
      bangs(); face(0.96)
      for (const s of [-1, 1]) { const c = gather([s * 0.84, 0.42, 0.42], { part: s }), l = line([c, c.clone().add(V(s * 0.034, 0.012, 0.006)), c.clone().add(V(s * 0.068, -0.07, 0.01)), c.clone().add(V(s * 0.078, -0.22, 0.012)), c.clone().add(V(s * 0.062, -0.4, 0.0))]); tail(q => l.getPoint(q), 0.027, { count: 14, wave: 0.004 }); ribbon(c.clone().add(V(s * 0.01, 0.003, 0.002)), 0.015, V(s, 0.35, 0.2)) }
    },
    braid() { // one braid over the shoulder
      sweepBangs(); face(); const c = gather([-0.62, -0.62, 0.62]), l = line([c, c.clone().add(V(-0.022, -0.02, 0)), [-0.112, 1.33, 0.0], [-0.098, 1.265, -0.088], [-0.088, 1.17, -0.128], [-0.084, 1.07, -0.14]]); braid(s => l.getPointAt(s), 0.021, { turns: 5 })
    },
    braids() { // two, one on each side
      bangs(); face(0.9)
      for (const s of [-1, 1]) { const c = gather([s * 0.86, -0.42, 0.36], { part: s }), l = line([c, c.clone().add(V(s * 0.014, -0.02, -0.004)), [s * 0.116, 1.33, -0.02], [s * 0.104, 1.26, -0.092], [s * 0.096, 1.17, -0.128], [s * 0.092, 1.1, -0.138]]); braid(q => l.getPointAt(q), 0.0165, { turns: 5 }) }
    },
    topbun() { bangs(); face(); const c = gather([0, 0.9, 0.5]); bun(c, [0, 0.9, 0.5], 0.052); ribbon(c, 0.033, V(0, 0.9, 0.5)) },
    lowbun() { sweepBangs(); face(); const c = gather([0, -0.3, 0.98]); bun(c, [0, -0.12, 1], 0.05) },
    buns() { bangs(); face(0.96); for (const s of [-1, 1]) { const c = gather([s * 0.62, 0.78, 0.22], { part: s }); bun(c, [s * 0.62, 0.78, 0.16], 0.044); ribbon(c, 0.028, V(s * 0.62, 0.78, 0.16)) } },
    curly() { // big springy curls to the shoulder
      for (const l of kind('bang')) { comb(l, trimmed(l, 0.8)); spring(trimmed(l, 0.95, (p, s) => { p.z -= 0.006 * s; return p }), 0.007, 2.4, 0.0085, 34, 0.5, l.id) }
      for (const l of kind('back', 'side')) comb(l, trimmed(l, 0.96))
      for (const l of kind('front', 'side', 'back')) for (const k of l.kind === 'back' ? [0, 1] : [0]) spring(trimmed(l, k ? 0.72 : 1.0, (p, s) => { const d = V(p.x, 0, p.z - H.z).normalize(), q = step(0.15, 0.7, s); p.addScaledVector(d, (0.014 + 0.016 * k + 0.012 * noise(l.id + k)) * q); p.y -= 0.02 * s * noise(l.id + 9); return p }), 0.0125, 5 - k, 0.0105, 74, 0.35, l.id + k * 2)
    },
    locs() { // shoulder-length locs, some falling to the front
      for (const l of kind('back', 'side')) comb(l, trimmed(l, 0.62))
      for (const l of kind('bang')) comb(l, trimmed(l, 0.45))
      for (const l of locs()) tube(l.at, s => l.r * (0.9 + 0.1 * sin(s * 60 + l.id)) * (1 - 0.5 * step(0.95, 1, s)), { n: 46, sides: 7, u0: (l.id % 5) * 0.12, u1: 0.3 + (l.id % 5) * 0.12, v0: 0.2, v1: 0.55 })
    },
    afro() { cap(); coils(620, V(0, 1.507, 0.03), V(0.133, 0.137, 0.127), d => d.y > -0.78 && !(d.z < -0.5 && d.y < 0.3) && !(d.z < -0.12 && d.y < -0.02), { len: 0.03, r: 0.0085, thick: 0.0056 }) },
    puffs() { cap(); for (const s of [-1, 1]) { const c = gather([s * 0.72, 0.62, 0.36], { part: s }).add(V(s * 0.03, 0.026, 0.01)); coils(230, c, V(0.042, 0.042, 0.042), () => true, { len: 0.024, r: 0.0075, thick: 0.005 }); ribbon(c.clone().add(V(s * -0.03, -0.028, -0.008)), 0.024, V(s * 0.72, 0.62, 0.3)) } for (const l of kind('bang')) spring(trimmed(l, 0.8), 0.006, 3, 0.0065, 30, 0.3, l.id) }
  }
  function cap() { for (const l of kind('back', 'side')) comb(l, trimmed(l, 0.55, (p, s) => p)); for (const l of kind('bang')) comb(l, trimmed(l, 0.34)) }
  function locs() {
    const all = []; let id = 0
    for (const l of kind('back', 'side', 'front')) for (const k of [-0.5, 0.5]) { const y = (l.kind === 'front' ? 1.29 : 1.2) + 0.03 * noise(id), go = longer(l, y, { out: 0.02 }), j = id; all.push({ id, r: 0.0079, at: s => { const p = go(s), d = V(p.x, 0, p.z - H.z).normalize(); return p.add(V(-d.z, 0, d.x).multiplyScalar(k * 0.016 * step(0, 0.3, s))).addScaledVector(d, 0.004 + 0.009 * noise(j) + 0.004 * sin(s * 9 + j)) } }); id++ }
    for (const l of kind('bang')) for (const k of [-0.5, 0.5]) { const go = trimmed(l, 0.9 + 0.12 * noise(id)), j = id; all.push({ id, r: 0.0068, at: s => { const p = go(s); p.x += k * 0.015 * step(0, 0.3, s); p.z -= 0.003 + 0.003 * noise(j) * s; return p } }); id++ }
    return all
  }

  function make(name) {
    out = { p: [], n: [], uv: [], i: [] }; ties = []; styles[name]()
    for (let i = 0, a = V(), b = V(), c = V(), m = V(); i < out.i.length; i += 3) { // every face looks the way its points do
      const [x, y, z] = [0, 1, 2].map(k => out.i[i + k] * 3); a.fromArray(out.p, x); b.fromArray(out.p, y).sub(a); c.fromArray(out.p, z).sub(a)
      if (b.cross(c).dot(m.fromArray(out.n, x).add(a.fromArray(out.n, y)).add(a.fromArray(out.n, z))) < 0) [out.i[i], out.i[i + 1]] = [out.i[i + 1], out.i[i]]
    }
    const g = new T.BufferGeometry(), n = out.p.length / 3
    g.setAttribute('position', new T.Float32BufferAttribute(out.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(out.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(out.uv, 2)); g.setIndex(out.i)
    const I = new Uint16Array(n * 4), W = new Float32Array(n * 4); for (let i = 0; i < n; i++) { I[i * 4] = bone; W[i * 4] = 1 }
    g.setAttribute('skinIndex', new T.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(W, 4))
    const m = new T.SkinnedMesh(g, main.material); m.frustumCulled = false; m.castShadow = true; parent.add(m); m.bind(main.skeleton, main.bindMatrix)
    return [m, ...ties.map(t => { const o = tie(new T.TorusGeometry(t.r, t.r * 0.32, 10, 28), t.at, t.dir); return o })]
  }
  return {
    names: Object.keys(styles),
    style(name) {
      if (name === shown) return; const custom = Object.hasOwn(styles, name)
      if (made[shown]) for (const o of made[shown]) o.visible = false
      for (const m of meshes) m.visible = !custom
      if (custom) for (const o of made[name] ||= make(name)) o.visible = true
      shown = name
    }
  }
}

// Reads the locks. Each is two half shells; a shell has two rows of points side by side, then its third row, and eight
// more points close the ends.
function read(geo) {
  const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, locks = []
  for (let from = 0; from < P.count;) {
    let n = 1; while (U.getY(from + 2 * n) > U.getY(from + 2 * n - 2)) n++
    const a = Array.from({ length: n }, (_, i) => [from + 2 * i, from + 2 * i + 1, from + 2 * n + i]), b = a.map((r, i) => [from + 3 * n + 2 * i, from + 3 * n + 2 * i + 1, from + 5 * n + i])
    from += 6 * n + 8; if (n < 12) continue
    const at = (r, k) => V().fromBufferAttribute(P, r[k]), nor = (r, k) => V().fromBufferAttribute(N, r[k])
    const pts = a.map((r, i) => [0, 1, 2, 3, 4, 5].map(k => (k < 3 ? at(r, k) : at(b[i], k - 3)))), mids = pts.map(p => p.reduce((s, q) => s.add(q), V()).divideScalar(6))
    const curve = line(mids)
    const l = { id: locks.length, curve, rings: pts.map((p, i) => {
      const f = frame(s => curve.getPoint(s), i / (n - 1), away, mids[i]), into = q => [q.dot(f.t), q.dot(f.o), q.dot(f.b)]
      return { off: p.map(q => into(q.clone().sub(mids[i]))), nor: [0, 1, 2, 3, 4, 5].map(k => into(k < 3 ? nor(a[i], k) : nor(b[i], k - 3))), uv: [0, 1, 2, 3, 4, 5].map(k => { const r = k < 3 ? a[i][k] : b[i][k - 3]; return [U.getX(r), U.getY(r)] }) }
    }) }
    const e = l.end = mids[n - 1]; l.kind = e.y > 1.44 ? (e.z < -0.06 ? 'bang' : 'under') : e.z < -0.05 ? 'front' : e.z < 0.022 ? 'side' : 'back'; locks.push(l)
  }
  return locks
}
