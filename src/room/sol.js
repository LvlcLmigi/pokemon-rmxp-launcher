// Sol, who stands beside the shelf: the figure, the face, and how they move. See SOL.md for where the model comes from.
import { idles, rotation } from './idles.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import bytes from './sol.glb'
import { wardrobe } from './wardrobe.js'
import { BODIES } from './bodies.js'
import { salon } from './hair.js'

const { sin, cos, abs, max, min, PI, exp } = Math
const V = (...a) => new T.Vector3(...a), Q = () => new T.Quaternion()
const step = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const FACE = ['blink', 'wink', 'joy', 'fun', 'a', 'o', 'sorrow', 'wow', 'angry', 'i'] // the order in sol.glb

// The maps are inside the file and are read directly, which keeps the page's rules about where pictures come from.
function read() {
  const loader = new GLTFLoader()
  loader.register(parser => ({
    name: 'EXT_texture_webp',
    async loadTexture(index) {
      const image = parser.json.images[parser.json.textures[index].extensions.EXT_texture_webp.source]
      const bitmap = await createImageBitmap(new Blob([await parser.getDependency('bufferView', image.bufferView)], { type: image.mimeType }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
      const t = new T.Texture(bitmap); t.flipY = false; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true; return t
    }
  }))
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
}

export async function makeSol() {
  const { scene: figure } = await read()
  const root = new T.Group(), bones = {}, rest = {}; root.add(figure)
  figure.traverse(o => { if (o.name.startsWith('J_')) { const k = o.name.replace(/^J_(Bip|Adj|Sec)_/, ''); bones[k] = o; rest[k] = o.position.clone() } })
  const own = { skin: { value: new T.Color() }, hair: { value: new T.Color() }, iris: { value: new T.Color() }, glow: { value: new T.Color(1, 1, 1) }, sway: { value: V() }, reach: { value: 1 } }

  // ---- the face, hair and skin: flat, drawn shading that takes its brightness from the room ----
  const faces = []
  figure.traverse(o => {
    if (!o.isMesh) return
    const k = o.material.userData.part, hair = k === 14 || k === 15, map = o.material.map; map.colorSpace = T.SRGBColorSpace
    if (o.morphTargetInfluences) faces.push(o.morphTargetInfluences)
    if (k === 9) o.userData.bare = true; if (k === 15) o.userData.hair = true
    const m = o.material = new T.MeshLambertMaterial({ map, side: T.DoubleSide, transparent: [2, 3, 4, 6].includes(k), alphaTest: hair ? 0.35 : 0.02 })
    if ([2, 3, 4].includes(k)) m.color.set(k === 4 ? 0x5b3236 : 0x441e29)
    if ([5, 6].includes(k)) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -k }
    o.renderOrder = k === 6 ? 3 : m.transparent ? 2 : 0; o.frustumCulled = false; o.castShadow = k === 7 || k === 9 || hair; o.receiveShadow = false
    m.customProgramCacheKey = () => `sol${k}`
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, own)
      if (hair) s.vertexShader = 'uniform vec3 sway; uniform float reach;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { float low = max(0., 1.45 - transformed.y); transformed.y -= low * (reach - 1.); low = max(0., 1.5 - transformed.y); transformed += sway * low * low * 26.; }`)
      s.fragmentShader = 'uniform vec3 skin, hair, iris, glow;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 base = diffuseColor.rgb; float lum = dot(base, vec3(.299, .587, .114));
        float l = dot(normal, normalize(vec3(-.5, .72, .5))), rim = pow(1. - abs(normal.z), 3.) * smoothstep(-.3, .6, normal.x + .5 * normal.y);
        ${k === 7 || k === 9 ? `
          vec3 c = base * skin * vec3(1.05, .95, .88);
          outgoingLight = c * mix(vec3(.82, .60, .57), vec3(1.), smoothstep(-.24, -.10, l)) + rim * vec3(.14, .07, .035);`
      : hair ? `
          vec3 strand = mix(hair * .14 + vec3(.002, .003, .012), hair, pow(lum, .76)) * mix(.6, 1.07, smoothstep(-.2, -.02, l));
          float band = smoothstep(.30, .7, normal.y) * (1. - smoothstep(.68, .92, normal.y));
          outgoingLight = strand + band * lum * (.49 * hair + vec3(.134, .093, .05)) + rim * vec3(.22, .11, .05);`
        : k === 5 ? 'outgoingLight = mix(vec3(.012, .009, .023), iris, clamp(lum * 3.14 - .074, 0., 1.)) + smoothstep(.32, .65, lum) * vec3(.37, .38, .19);'
          : 'outgoingLight = base;'}
        outgoingLight *= glow;
        #include <opaque_fragment>`)
    }
  })

  // ---- things worn on the head, placed on the face when it looks straight ahead ----
  figure.updateMatrixWorld(true)
  const head = bones.C_Head, paint = (c, metal) => new T.MeshStandardMaterial({ color: c, roughness: metal ? 0.3 : 0.6, metalness: metal ? 0.35 : 0, side: T.DoubleSide })
  const brass = paint('#f5a52b', true), black = paint('#10182b'), navy = paint('#192437'), gem = paint('#3bf7d1')
  function worn(at, turn, k, f) { const g = new T.Group(); g.scale.setScalar(k); g.position.set(...at); g.rotation.set(...turn, 'YXZ'); f((geo, mat, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o }); g.updateMatrixWorld(true); head.attach(g); return g }
  const compass = (add, R, x, y, z) => {
    const disc = (r, d) => new T.CylinderGeometry(r, r, d, 36).rotateX(PI / 2), s = new T.Shape()
    for (let i = 0; i < 16; i++) { const a = i * PI / 8, r = R * (i % 2 ? 0.242 : i % 4 ? 0.49 : 0.974); s[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r) }
    add(disc(R * 0.81, 2), brass, x, y, z); add(disc(R * 0.69, 1.5), navy, x, y, z + 1.2); add(new T.ExtrudeGeometry(s, { depth: 1, bevelThickness: 0.5, bevelSize: 0.35, bevelSegments: 2 }), brass, x, y, z + 2.2); add(disc(0.2 * R, 1), gem, x, y, z + 3.8)
  }
  const worns = {
    pin: [worn([-0.078, 1.532, -0.079], [0.2, PI + 0.74, 0.34], 0.001, add => { for (const y of [5, -6]) add(new T.CapsuleGeometry(2.3, 38, 5, 12).rotateZ(PI / 2), brass, 0, y, 0); compass(add, 14, 6, 0, 3) })],
    ear: [1, -1].map(s => worn([s * 0.108, 1.408, 0.014], [0, PI, 0], 0.001, add => { add(new T.TorusGeometry(8, 1.6, 10, 32).rotateY(PI / 2 - s * 0.5), brass, 0, 0, 0); compass(add, 7, 0, -15, 0) })),
    specs: [worn([0, 1.444, -0.097], [0, PI, 0], 0.001, add => {
      for (const s of [-1, 1]) { const r = add(new T.TorusGeometry(26, 1.5, 8, 48), black, s * 37, 0, 0); r.scale.y = 0.88; r.rotation.y = s * 0.2; add(new T.CylinderGeometry(1.1, 1.1, 96, 8).rotateX(PI / 2), brass, s * 72, 5, -50).rotation.y = s * -0.32 }
      add(new T.TorusGeometry(11, 1.4, 8, 20, PI), black, 0, 1, 2).scale.y = 0.5
    })]
  }

  // ---- hair: the original three lengths, and the styles in hair.js ----
  const hairs = []; figure.traverse(o => { if (o.isMesh && o.userData.hair) hairs.push(o) })
  hairs.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)
  const headRest = head.matrixWorld.clone().invert()
  const hairdo = salon(hairs, head, (geo, at, dir) => { const o = new T.Mesh(geo, brass); o.castShadow = true; new T.Matrix4().compose(at, Q().setFromUnitVectors(V(0, 0, 1), dir.clone().normalize()), V(1, 1, 1)).premultiply(headRest).decompose(o.position, o.quaternion, o.scale); head.add(o); return o })
  const armAt = bones.L_UpperArm.getWorldPosition(V())

  // ---- arms down, the way the clothes are cut ----
  const REST = { L_Shoulder: [0, 0, 0.05], R_Shoulder: [0, 0, -0.05], L_UpperArm: [0.05, 0, 1.2], R_UpperArm: [0.05, 0, -1.2], L_LowerArm: [0, 0.22, 0.02], R_LowerArm: [0, -0.22, -0.02], L_Hand: [0, 0, 0.04], R_Hand: [0, 0, -0.04] }
  const settle = pose => { for (const k in pose) bones[k].rotation.set(...pose[k]) }
  settle(REST); figure.updateMatrixWorld(true)
  const mm = k => { const p = bones[k].getWorldPosition(V()); return [-p.x * 1000, (p.y - 1.3) * 1000, -p.z * 1000] }
  const list = Object.keys(bones), index = k => list.indexOf(k)
  // ---- body types: joints, bare arms and clothes change together. The last few wardrobes are kept. ----
  let suit = [], outfit = '', shape = null, clothes = null
  const cut = new Map(), arms0 = [], joint = { L: bones.L_UpperArm.position.x, R: bones.R_UpperArm.position.x }
  figure.traverse(o => { if (o.isMesh && o.userData.bare) arms0.push([o, o.geometry.attributes.position.array.slice()]) })
  function build(name) {
    if (!Object.hasOwn(BODIES, name)) name = 'classic'
    if (shape === BODIES[name]) return; shape = BODIES[name]; outfit = ''
    for (const s of ['L', 'R']) bones[s + '_UpperArm'].position.x = joint[s] + (s === 'L' ? -1 : 1) * shape.shoulder / 1000
    for (const [o, was] of arms0) { // thicker or thinner around the middle of the arm, easing off at the wrist
      const P = o.geometry.attributes.position
      for (let i = 0; i < P.count; i++) {
        const x = abs(was[i * 3]), k = 1 + (shape.arm - 1) * step(0.1, 0.17, x) * (1 - 0.72 * step(0.42, 0.54, x)), cy = armAt.y, cz = armAt.z
        P.setY(i, cy + (was[i * 3 + 1] - cy) * k); P.setZ(i, cz + (was[i * 3 + 2] - cz) * k)
      }
      P.needsUpdate = true
    }
    figure.scale.setScalar(shape.height); head.scale.setScalar(shape.head)
    if (!cut.has(name)) {
      const now = Object.fromEntries(Object.keys(REST).map(k => [k, bones[k].rotation.clone()])), hips = bones.C_Hips.position.clone(), turned = Object.entries(bones).map(([k, b]) => [b, b.quaternion.clone()]), h = figure.position.x, root0 = root.matrixWorld.clone()
      for (const [b] of turned) b.quaternion.identity(); bones.C_Hips.position.copy(rest.C_Hips); settle(REST); head.scale.setScalar(1)
      const up = figure.parent; up.remove(figure); figure.scale.setScalar(1); figure.position.x = 0; const face = figure.rotation.y; figure.rotation.y = 0; figure.updateMatrixWorld(true)
      cut.set(name, { clothes: wardrobe(['L_UpperArm', 'L_LowerArm', 'L_Hand'].map(mm), shape), skeleton: new T.Skeleton(list.map(k => bones[k])) })
      up.add(figure); figure.scale.setScalar(shape.height); figure.position.x = h; figure.rotation.y = face; head.scale.setScalar(shape.head)
      for (const [b, q] of turned) b.quaternion.copy(q); for (const k in now) bones[k].rotation.copy(now[k]); bones.C_Hips.position.copy(hips); void root0
      if (cut.size > 3) { const old = [...cut.keys()].find(k => k !== name); for (const o of suit) figure.remove(o); suit = []; cut.get(old).clothes.free(); cut.get(old).skeleton.dispose(); cut.delete(old) }
    }
    clothes = cut.get(name).clothes
  }
  function dress(l) {
    const name = l.outfit === 'layers' ? [l.outfit, l.top, l.outer, l.bottom, l.shoes].join('/') : l.outfit
    if (outfit === name) return; outfit = name
    for (const o of suit) figure.remove(o)
    suit = clothes.outfit(name, index, l); for (const o of suit) { figure.add(o); if (!o.skeleton) o.bind(cut.get(Object.keys(BODIES).find(k => BODIES[k] === shape)).skeleton, new T.Matrix4()) }
  }

  // ---- how they move ------------------------------------------------------------------
  // Every joint eases toward an aim. Loops add breathing and sway, gestures take over the arms for a moment.
  const pose = {}, q = Q(), e = new T.Euler()
  for (const k in REST) pose[k] = [...REST[k]]
  const FINGER = ['Index', 'Middle', 'Ring', 'Little']
  const relaxed = () => ({ ...REST })
  const G = { // what the arms do, by how far into the gesture we are (0 to 1)
    wave: { ms: 2600, mood: 'joy', at: t => { const k = step(0, 0.16, t) * (1 - step(0.84, 1, t)), w = sin(t * 26) * 0.32 * k; return { k, R_Shoulder: [0, 0, 0.12], R_UpperArm: [0, 0.3, -0.35], R_LowerArm: [0.1, -0.35, 1.95 + w], R_Hand: [0, 0, 0.12 + w * 0.9], head: [0, 0, -0.09 * k], open: k } } },
    stretch: { ms: 4200, mood: 'blink', at: t => { const k = step(0, 0.3, t) * (1 - step(0.72, 1, t)); return { k, L_Shoulder: [0, 0, -0.3], R_Shoulder: [0, 0, 0.3], L_UpperArm: [0.25, 0.1, -1.18], R_UpperArm: [0.25, -0.1, 1.18], L_LowerArm: [0, 0.3, -0.75], R_LowerArm: [0, -0.3, 0.75], L_Hand: [0, 0, 0.3], R_Hand: [0, 0, -0.3], head: [0.12 * k, 0, 0.05 * k], back: -0.1 * k, tip: k } } },
    think: { ms: 5200, mood: '', at: t => { const k = step(0, 0.16, t) * (1 - step(0.86, 1, t)); return { k, reach: { R: { to: [0.05, 1.262, -0.125], pole: [0.5, -1, -0.15], twist: 2.6, hand: [0, 0, 0.5] }, L: { to: [0.075, 1.09, -0.2], pole: [-1, -0.5, 0.3], twist: -1.3, hand: [0, 0, 0] } }, curl: 0.75 * k, head: [0.05 * k, 0.12 * k, 0.12 * k], up: k } } },
    cheer: { ms: 2200, mood: 'joy', at: t => { const k = step(0, 0.14, t) * (1 - step(0.8, 1, t)); return { k, L_UpperArm: [0, -0.35, 0.45], R_UpperArm: [0, 0.35, -0.45], L_LowerArm: [0.2, 0.6, -2.1], R_LowerArm: [0.2, -0.6, 2.1], hop: sin(t * 11) ** 2 * k, fist: k } } },
    sway: { ms: 5000, mood: 'fun', at: t => { const k = step(0, 0.15, t) * (1 - step(0.85, 1, t)); return { k, L_UpperArm: [0.42, 0.25, 1.24], R_UpperArm: [0.42, -0.25, -1.24], L_LowerArm: [0, -0.18, 0.2], R_LowerArm: [0, 0.18, -0.2], head: [0, 0.18 * sin(t * 9) * k, 0.07 * sin(t * 9) * k], rock: sin(t * 12) * k } } }
  }
  Object.assign(G, idles)
  const drawIdle = rotation()
  let activity = 'varied', pending = ''
  let time = 0, gesture = null, next = 6, blink = { at: 2, t: 9 }, glance = { at: 3, x: 0, y: 0 }, look = { x: 0, y: 0, hx: 0, hy: 0 }, lean = 0, leanTo = 1, shift = 9, mood = {}, walk = null, wind = V(), before = null, base = 'smile'
  const near = (a, b, k) => a + (b - a) * k

  function play(name) {
    if (walk || !Object.hasOwn(G, name)) return
    if (gesture) {
      pending = name
      gesture.fade ??= 0
      return
    }
    gesture = { ...G[name], name, t: 0 }
  }

  // Both feet stay where they are: the knees bend to fit wherever the hips are.
  const up0 = {}, low0 = {}, foot0 = {}
  for (const s of ['L', 'R']) { up0[s] = bones[s + '_LowerLeg'].position.clone(); low0[s] = bones[s + '_Foot'].position.clone(); foot0[s] = V(s === 'L' ? -0.056 : 0.056, 0.103, 0.025) }
  const hipQ = Q(), tmp = V(), A = V(), B = V(), K = V(), qa = Q(), qb = Q()
  function stand(s, target, yaw, pitch = 0) {
    const hip = tmp.copy(bones[s + '_UpperLeg'].position).applyQuaternion(hipQ).add(bones.C_Hips.position), a = up0[s].length(), b = low0[s].length()
    A.copy(target).sub(hip); const d = min(A.length(), (a + b) * 0.9995), n = A.clone().normalize(), c = (a * a + d * d - b * b) / (2 * a * d), h = Math.sqrt(max(0, 1 - c * c)) * a
    B.set(sin(yaw) * 0.6, 0, -1).addScaledVector(n, -B.dot(n)).normalize() // knees point forward
    K.copy(n).multiplyScalar(c * a).addScaledVector(B, h)
    qa.setFromUnitVectors(up0[s].clone().normalize(), K.clone().normalize()); qb.setFromUnitVectors(low0[s].clone().normalize(), n.multiplyScalar(d).sub(K).normalize())
    bones[s + '_UpperLeg'].quaternion.copy(hipQ).invert().multiply(qa); bones[s + '_LowerLeg'].quaternion.copy(qa).invert().multiply(qb)
    bones[s + '_Foot'].quaternion.copy(qb).invert().multiply(q.setFromEuler(e.set(pitch, yaw, 0, 'YXZ'))); bones[s + '_ToeBase'].rotation.x = max(0, -pitch) * 0.8
  }

  // Bends an arm so that the wrist reaches a point on the body; `pole` is where the elbow points.
  const inv = Q(), qp = Q()
  function grasp(s, { to, pole, twist, hand }, k) {
    const up = bones[s + '_UpperArm'], low = bones[s + '_LowerArm'], side = s === 'L' ? -1 : 1, u0 = low.position.clone(), l0 = bones[s + '_Hand'].position.clone(), a = u0.length(), b = l0.length()
    inv.copy(figure.getWorldQuaternion(Q())).invert(); up.parent.getWorldQuaternion(qp).premultiply(inv)
    const from = figure.worldToLocal(up.getWorldPosition(V())); A.set(...to).add(V(0, 0, -(shape.belly * 0.8 + (shape.deep - 1) * 110) / 1000)).add(V(bones.C_Hips.position.x * 0.6, bones.C_Hips.position.y - rest.C_Hips.y, 0)).sub(from)
    const d = min(A.length(), (a + b) * 0.999), n = A.clone().normalize(), c = max(-1, min(1, (a * a + d * d - b * b) / (2 * a * d))), h = Math.sqrt(1 - c * c) * a
    B.set(...pole).addScaledVector(n, -B.dot(n)).normalize(); K.copy(n).multiplyScalar(c * a).addScaledVector(B, h)
    qa.setFromUnitVectors(u0.normalize(), K.clone().normalize()); const f = n.multiplyScalar(d).sub(K).normalize()
    qb.setFromUnitVectors(V(side, 0, 0).applyQuaternion(qa), f).multiply(qa); qb.premultiply(q.setFromAxisAngle(f, twist * 0.5))
    const hq = q.setFromAxisAngle(V(side, 0, 0), twist * 0.5 * side).multiply(Q().setFromEuler(e.set(...hand)))
    bones[s + '_Hand'].quaternion.slerp(hq, k); low.quaternion.slerp(Q().copy(qa).invert().multiply(qb), k); up.quaternion.slerp(qp.invert().multiply(qa), k)
  }

  function move(ms, still) {
    const dt = still ? 0 : min(0.15, ms / 1000), ease = r => 1 - exp(-dt * r); if (!still) time += dt
    const breath = sin(time * 1.55), slow = sin(time * 0.43), drift = sin(time * 0.27 + 1)
    // now and then: put the weight on the other leg, look elsewhere, do something
    if (!still) {
      if (time > shift) { leanTo = -leanTo * (0.7 + Math.random() * 0.4); leanTo = Math.sign(leanTo) * min(1.1, max(0.75, abs(leanTo))); shift = time + 7 + Math.random() * 8 }
      if (time > glance.at) { const a = Math.random(); glance = a < 0.45 ? { at: time + 2 + Math.random() * 3, x: 0, y: 0 } : { at: time + 1.2 + Math.random() * 2.4, x: (Math.random() - 0.35) * 0.9, y: (Math.random() - 0.4) * 0.3 } }
      if (activity !== 'rest' && time > next && !gesture && !walk) play(drawIdle(activity))
      if (time > blink.at) blink = { at: time + (Math.random() < 0.18 ? 0.32 : 2 + Math.random() * 3.6), t: 0 }
    }
    lean = near(lean, leanTo, ease(1.7)); blink.t += dt
    let g = null
    if (gesture && !still) {
      gesture.t += dt * 1000 / gesture.ms
      if (gesture.fade != null) gesture.fade += dt / .38
      if (gesture.t >= 1 || gesture.fade >= 1) {
        gesture = null
        next = time + (activity === 'quiet' ? 10 : 3) + Math.random() * 5
        if (pending) { play(pending); pending = '' }
      }
    }
    if (gesture) {
      g = gesture.at(gesture.t)
      if (gesture.fade != null) {
        const weight = 1 - step(0, 1, gesture.fade)
        for (const key in g) if (typeof g[key] === 'number') g[key] *= weight
        if (g.head) g.head = g.head.map(n => n * weight)
      }
    }
    const k = g?.k || 0, arms = relaxed()
    // walking: a short trip in from the side
    let stride = 0, gait = 0
    if (walk && !still) {
      walk.t = min(1, walk.t + ms / walk.ms); stride = walk.t * walk.steps * PI; gait = step(0, 0.12, walk.t) * (1 - step(0.82, 1, walk.t))
      figure.position.x = near(walk.from, 0, walk.t < 0.88 ? walk.t * 0.98 / 0.88 : 0.98 + 0.02 * step(0.88, 1, walk.t)); figure.rotation.y = walk.turn * gait
      if (walk.t >= 1) { const done = walk.done; walk = null; figure.position.x = 0; figure.rotation.y = 0; leanTo = 1; done?.() }
    }
    // hips over the standing leg, shoulders the other way
    const w = lean * (1 - gait), rock = g?.rock || 0, hop = g?.hop || 0, tip = g?.tip || 0
    const bob = gait * abs(sin(stride)) * 0.022
    bones.C_Hips.position.set(rest.C_Hips.x + (w * 0.021 + rock * 0.012 + slow * 0.003), rest.C_Hips.y - 0.0085 - abs(w) * 0.003 + breath * 0.0012 + hop * 0.05 + tip * 0.012 - gait * 0.022 + bob - (g?.sink || 0), rest.C_Hips.z)
    hipQ.setFromEuler(e.set(0.012, -w * 0.05 + gait * sin(stride) * 0.12, w * 0.045 + rock * 0.03, 'YXZ')); bones.C_Hips.quaternion.copy(hipQ)
    const back = g?.back || 0
    bones.C_Spine.rotation.set(-0.02 + back + gait * 0.03, w * 0.03 - gait * sin(stride) * 0.1, -w * 0.05 - rock * 0.035); bones.C_Chest.rotation.set(0.012 + breath * 0.011 + back, w * 0.02 - gait * sin(stride) * 0.1, -w * 0.022 + drift * 0.008); bones.C_UpperChest.rotation.set(0.01 + breath * 0.014, 0, w * 0.012)
    // feet
    for (const s of ['L', 'R']) {
      const f = s === 'L' ? -1 : 1, free = max(0, f * w), t = foot0[s].clone(); let yaw = -f * 0.13, pitch = 0
      t.x += f * free * 0.02; t.z -= free * 0.045; yaw -= f * free * 0.16; t.y += hop * 0.045
      if (gait) { const p = stride + (s === 'L' ? 0 : PI), z = cos(p), lift = max(0, sin(p)); t.lerp(V(foot0[s].x, 0.103 + lift * 0.075, 0.02 + z * 0.17), gait); yaw *= 1 - gait; pitch = gait * (lift * 0.35 * (z > 0 ? -1 : 0.8)) }
      if (s === 'R' && g?.toe) { pitch += .19*g.toe; t.y += .006*g.toe }
      if (tip) { t.y += tip * 0.03; pitch -= tip * 0.22 }
      stand(s, t, yaw, pitch)
    }
    // arms: hang a little loose, swing while walking, or do the gesture
    for (const s of ['L', 'R']) {
      const f = s === 'L' ? 1 : -1, sw = gait * sin(stride + (s === 'L' ? PI / 2 : -PI / 2)) * 0.42
      arms[s + '_UpperArm'] = [0.05 + sw + 0.012 * sin(time * 0.9 + f), 0, f * (1.29 - shape.spread + breath * 0.008 - w * f * 0.03)]; arms[s + '_LowerArm'] = [0, f * (0.2 + gait * 0.3 + 0.025 * sin(time * 0.7 + f)), f * 0.02]; arms[s + '_Shoulder'] = [0, 0, f * (0.05 - breath * 0.012)]
    }
    for (const j in pose) {
      const to = g?.[j] ? g[j].map((v, i) => near(arms[j][i], v, k)) : arms[j]; for (let i = 0; i < 3; i++) pose[j][i] = near(pose[j][i], to[i], still ? 1 : ease(14)); bones[j].rotation.set(...pose[j])
    }
    if (g?.reach) { bones.C_Hips.updateMatrixWorld(true); for (const s in g.reach) grasp(s, g.reach[s], k) }
    for (const s of ['L', 'R']) FINGER.forEach((n, i) => { const f = s === 'L' ? 1 : -1, c = near(near(0.24 + i * 0.07, 0.03, s === 'R' ? g?.open || 0 : 0), 1.3, g?.fist || g?.curl || 0); for (const d of [1, 2, 3]) bones[`${s}_${n}${d}`].rotation.z = f * c * (d === 1 ? 0.75 : 1) }), bones[s + '_Thumb1'].rotation.set(0, (s === 'L' ? 1 : -1) * -0.15, 0)
    // eyes first, the head follows
    const at = gaze || (g ? { x:glance.x*(1-k), y:glance.y*(1-k) } : glance), calmer = gait ? 0 : 1
    look.x = near(look.x, at.x * calmer, ease(16)); look.y = near(look.y, at.y * calmer + (g?.up || 0) * 0.25, ease(16)); look.hx = near(look.hx, at.x * calmer, ease(3.4)); look.hy = near(look.hy, at.y * calmer, ease(3.4))
    const h = g?.head || [0, 0, 0]
    bones.C_Neck.rotation.set(-look.hy * 0.25 + 0.01 * breath, look.hx * 0.32 - w * 0.02, w * 0.02 + h[2] * 0.4)
    head.rotation.set(-look.hy * 0.45 + h[0] + 0.012 * slow, look.hx * 0.42 + h[1], w * 0.03 + h[2] + look.hx * 0.05 + 0.008 * drift)
    for (const s of ['L', 'R']) bones[s + '_FaceEye'].rotation.set(max(-0.14, min(0.14, (look.hy - look.y) * 0.5 - look.y * 0.1)), max(-0.2, min(0.2, (look.x - look.hx) * 0.55 + look.x * 0.1)), 0)
    // face
    const want = { joy: 0, fun: 0, sorrow: 0, wow: 0, blink: 0, wink: 0 }, lid = blink.t < 0.2 ? sin(min(1, blink.t / 0.2) * PI) : 0
    if (base === 'smile') want.fun = 0.55; if (base === 'focus') want.angry = 0.3; if (base === 'wink') { want.fun = 0.5; want.wink = 1 }
    if (g && gesture?.mood) { if (gesture.mood === 'blink') { want.blink = k * 0.95; want.fun = 0.3 } else want[gesture.mood] = max(want[gesture.mood] || 0, k * 0.8); if (gesture.mood === 'joy') { want.fun = 0; want.a = k * 0.25 } }
    if (g?.mouth) want.o = g.mouth
    for (const n of FACE) mood[n] = near(mood[n] || 0, want[n] || 0, still ? 1 : ease(9))
    const shut = (1 - max(mood.joy * 0.9, mood.blink, mood.wink * 0.6)) * lid
    for (const m of faces) FACE.forEach((n, i) => { m[i] = mood[n] + (n === 'blink' ? shut : 0) })
    // hair trails behind the head
    head.updateWorldMatrix(true, false); const now = tmp.set(0, -0.12, 0.06).applyMatrix4(head.matrixWorld).clone()
    if (before && !still) { const v = now.clone().sub(before).multiplyScalar(1 / max(dt, 0.008) / root.scale.x); wind.lerp(v.multiplyScalar(-0.03).clampLength(0, 0.06), ease(5)) } else wind.set(0, 0, 0)
    before = now; own.sway.value.copy(wind).applyQuaternion(root.quaternion.clone().invert()); own.sway.value.x += 0.0035 * sin(time * 1.1); own.sway.value.z += 0.003 * sin(time * 0.8 + 1)
  }
  let gaze = null

  const baseSkin = new T.Color('#ffcfb0')
  return {
    root, play, move,
    get height() { return shape?.height || 1 },
    get overhead() {
      if (!gesture || !['reach','stretch'].includes(gesture.name)) return 0
      return step(0,.27,gesture.t) * (1-step(.76,1,gesture.t)) * (1-step(0,1,gesture.fade || 0))
    },
    get busy() { return !!(gesture || walk) }, get walking() { return !!walk },
    wear(l) {
      activity = l.activity || 'varied'
      if (activity === 'rest' && gesture) gesture.fade ??= 0
      build(l.body || 'classic'); dress(l); hairdo.style(l.cut); clothes.paint(l); base = l.expression
      own.skin.value.set(l.complexion); for (const c of ['r', 'g', 'b']) own.skin.value[c] /= baseSkin[c]
      own.hair.value.set(l.hairDye); own.iris.value.set(l.iris); own.reach.value = l.cut === 'long' ? 1.81 : l.cut === 'crop' ? 0.61 : 1; brass.color.set(l.trimColor)
      for (const k in worns) for (const o of worns[k]) o.visible = l[k] === 'on'
    },
    light(c) { own.glow.value.copy(c) },
    lookAt(x, y) { gaze = x === null ? null : { x: max(-1.1, min(1.1, x)), y: max(-0.6, min(0.6, y)) } },
    walkIn(from, done) { gesture = null; pending = ''; walk = { t: 0, from, turn: from > 0 ? PI * 0.42 : -PI * 0.42, ms: 700 + abs(from) * 760, steps: max(2, Math.round(abs(from) / 0.36)), done }; figure.position.x = from },
    freeze(t, name, at) { time = t; gesture = name ? { ...G[name], name, t: at } : null } // for tests
  }
}
