// Sol's head-and-shoulders portrait. See SOL.md for model provenance.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import bytes from './sol.glb'
import { wardrobe } from './wardrobe.js'

// Decode embedded maps directly. This keeps the launcher's CSP and file:// support intact.
async function portraitScene() {
  const loader = new GLTFLoader()
  loader.register((parser) => ({
    name: 'EXT_texture_webp',
    async loadTexture(index) {
      const entry = parser.json.textures[index].extensions.EXT_texture_webp
      const img = parser.json.images[entry.source]
      const data = await parser.getDependency('bufferView', img.bufferView)
      const bitmap = await createImageBitmap(new Blob([data], { type: img.mimeType }), {
        colorSpaceConversion: 'none',
        premultiplyAlpha: 'none',
      })
      const texture = new T.Texture(bitmap)
      texture.flipY = false
      texture.needsUpdate = true
      return texture
    },
  }))
  const { scene: g } = await loader.parseAsync(bytes.buffer, '')
  const r = new T.WebGLRenderer({ antialias: true, alpha: true })
  const S = new T.Scene(),
    camera = new T.OrthographicCamera(-0.218, 0.218, 0.218, -0.218, 0.01, 10)
  r.setSize(768, 768, false)
  const V = (...a) => new T.Vector3(...a)
  const key = new T.DirectionalLight(0xfff4ea, 2.51)
  key.position.set(-4, 6, 4)
  S.add(key, new T.HemisphereLight(0xfff7f4, 0xe5defb, 1.32), g)
  g.rotation.y = Math.PI
  const find = (k) => g.getObjectByName('J_Bip_' + k)
  g.updateMatrixWorld(true)
  const head = find('C_Head'),
    center = head.getWorldPosition(V())

  const faces = [],
    locks = [],
    sparkles = []
  const tint = { skin: { value: new T.Color() }, hair: { value: new T.Color() }, iris: { value: new T.Color() } }
  g.traverse((o) => {
    if (!o.isMesh) return
    const m = o.material,
      k = m.userData.part
    if (o.morphTargetInfluences) faces.push(o.morphTargetInfluences)
    if (k === 14 || k === 15) {
      const pos = o.geometry.attributes.position
      locks.push({ pos, base: pos.array.slice() })
    }
    o.material = new T.MeshLambertMaterial({
      map: m.map,
      side: T.DoubleSide,
      transparent: m.transparent,
      alphaTest: m.alphaTest || 0.01,
    })
    if (k === 5 || k === 6) {
      o.position.x -= 0.0025
      o.position.z -= 0.0011
    }

    let m2 = o.material
    m2.color.set(0xffffff)
    if (k === 4) m2.color.set(0x5b3236)
    if (k === 2 || k === 3) m2.color.set(0x441e29)

    m2.customProgramCacheKey = () => String(k)
    m2.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, tint)
      shader.fragmentShader = 'uniform vec3 skin, hair, iris;\n' + shader.fragmentShader

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
    vec3 vLight=normalize(vec3(-.55,.74,.47));
    float l=dot(normal,vLight);
    float rim=pow(1.-abs(normal.z),3.)*smoothstep(-.3,.6,normal.x+.5*normal.y);
    vec3 base=diffuseColor.rgb;
    ${k === 9 ? 'if(vViewPosition.y>.127) discard;' : ''}
    float lum=dot(base,vec3(.299,.587,.114));
    vec3 skinLight=mix(vec3(.86,.65,.63),vec3(1.,.98,.97),smoothstep(-.27,-.14,l));
    ${
      k == 7 || k == 9
        ? `
      outgoingLight=base*skin*vec3(1.05,.946,.871)*skinLight+rim*vec3(.17,.085,.04);
    `
        : k == 14 || k == 15
          ? `
      vec3 strand=mix(hair*.125+vec3(.002,.003,.012),hair,pow(lum,.76));
      strand*=mix(.65,1.07,smoothstep(-.17,-.06,l));
      float band=smoothstep(.30,.7,normal.y)*(1.-smoothstep(.68,.92,normal.y));
      outgoingLight=strand+band*lum*(.49*hair+vec3(.134,.093,.05))+rim*vec3(.28,.14,.065);
    `
          : k == 5
            ? `
      outgoingLight=mix(vec3(.012,.009,.023),iris,clamp(lum*3.14-.074,0.,1.))+smoothstep(.32,.65,lum)*vec3(.37,.38,.19);
    `
            : k <= 6
              ? 'outgoingLight=base;'
              : 'outgoingLight=base*(.51+.47*smoothstep(-.10,.03,l));'
    }
    #include <opaque_fragment>`,
      )
    }

    o.frustumCulled = false
  })
  camera.position.set(0, center.y + 0.042, 2)
  g.rotation.y -= 0.39
  head.rotation.set(0.005, 0.214, 0.072)
  // Original tailoring in local coordinates (millimetres)
  const clothes = new T.Group()
  S.add(clothes)
  clothes.scale.setScalar(0.001)
  clothes.rotation.y = -0.39
  clothes.position.y = 1.3
  const red = 0xc82d2b,
    scarlet = 0xe94029,
    wine = 0x861d2b,
    navy = 0x192437,
    black = 0x10182b,
    blue = 0x354462,
    cream = 0xffe3b5,
    gold = 0xf5a52b,
    glint = 0xffdd78
  const paints = new Map()
  function paint(c, metal = false) {
    const key = c + (metal ? 'm' : '')
    if (!paints.has(key))
      paints.set(
        key,
        new T.MeshStandardMaterial({
          color: c,
          side: T.DoubleSide,
          roughness: metal ? 0.28 : 0.81,
          metalness: metal ? 0.28 : 0,
        }),
      )
    return paints.get(key)
  }
  function place(geo, mat, parent = clothes) {
    let o = new T.Mesh(geo, typeof mat === 'number' ? paint(mat) : mat)
    parent.add(o)
    return o
  }
  function pipe(pts, mat, r = 1, par = clothes, closed = false) {
    const curve = new T.CatmullRomCurve3(
      pts.map((x) => V(...x)),
      closed,
    )
    return place(new T.TubeGeometry(curve, Math.max(18, pts.length * 3), r, 10, closed), mat, par)
  }
  function grid(rows, mat, par = clothes) {
    let g = new T.BufferGeometry(),
      idx = [],
      n = rows[0].length
    g.setAttribute('position', new T.Float32BufferAttribute(rows.flat(2), 3))
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 1; j < n; j++) {
        let a = i * n + j
        idx.push(a - 1, a, a + n, a + n, a + n - 1, a - 1)
      }
    g.setIndex(idx)
    g.computeVertexNormals()
    return place(g, mat, par)
  }
  const arr = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n, i))
  function roll(rows, mat) {
    const spline = new T.CatmullRomCurve3(rows.map((t) => V(...t)))
    grid(
      arr(rows.length * 4, (t) => {
        let { x: w, y, z: d } = spline.getPoint(t)
        return arr(96, (a) => [w * Math.sin(a * 6.283), y, d * Math.cos(a * 6.283) - 8])
      }),
      mat,
    )
  }
  for (let i = -18; i <= 18; i++) {
    let a = i * 0.086
    pipe(
      [
        [52 * Math.sin(a), -1, 55 * Math.cos(a) - 8],
        [46 * Math.sin(a), 10, 49 * Math.cos(a) - 8],
        [45.3 * Math.sin(a), 23, 47.6 * Math.cos(a) - 8],
      ],
      black,
      0.51,
    )
  }
  // high rolled hood and contrasting lining
  const C = Math.cos,
    D = Math.sin
  for (let s of [-1, 1]) {
    const edge = [
      [23, -150, 140],
      [28, -88, 115],
      [33, -50, 94],
      [48, -11, 77],
      [76, 14, 57],
      [101, 29, 22],
      [102, 33, -19],
      [79, 29, -62],
      [0, 31, -87],
    ]
    const out = [
      [208, -160, 20],
      [193, -91, 14],
      [177, -57, 6],
      [149, -23, -7],
      [130, -7, -15],
      [131, 6, -29],
      [127, 9, -63],
      [96, 3, -99],
      [1, 8, -124],
    ]
    const curve = (pts) => new T.CatmullRomCurve3(pts.map(([x, y, z]) => V(x * s, y, z)))
    const inner = curve(edge),
      outer = curve(out)
    function point(t, u) {
      let a = inner.getPoint(t),
        b = outer.getPoint(t)
      let pt = a.lerp(b, u)
      pt.z += D(u * Math.PI) * (24 + 16 * C(t * 6) + 2 * D(t * 22 + 3 * u))
      pt.y += D(u * Math.PI) * (6 + 13 * t)
      return pt.toArray()
    }
    grid(
      arr(90, (t) => arr(24, (u) => point(t, u))),
      scarlet,
    )
    grid(
      arr(90, (t) =>
        arr(8, (u) => {
          let [x, y, z] = point(t, u * 0.18)
          return [x, y + 1, z + 1]
        }),
      ),
      cream,
    )
    pipe(
      arr(46, (t) => point(t, 0)),
      wine,
      3.6,
    )
    pipe(
      arr(46, (t) => point(t, 0.193)),
      red,
      1.5,
    )
    pipe(
      arr(28, (t) => point(0.07 + 0.36 * t, 0.74)),
      wine,
      1.25,
    )
    pipe(
      arr(22, (t) => point(0.08 + 0.34 * t, 0.765)),
      0xff7445,
      0.82,
    )
    let lapel = arr(26, (t) => {
      let [x, y, z] = point(0.27 + t * 0.73, 0)
      return [x * 0.83, y + 4, z - 12]
    })
    grid([arr(26, (t) => point(0.27 + t * 0.73, 0)), lapel, lapel.map(([x, y, z]) => [x * 0.91, y - 48, z - 12])], wine)
    pipe(lapel, red, 2)
    // teeth
    for (let i = 0; i < 23; i++) {
      let [x, y, z] = point(0.076 + i * 0.012, 0.022)
      pipe(
        [
          [x, y, z + 3],
          [x + 3 * s, y - 1, z + 4],
        ],
        paint(gold, true),
        1.25,
      )
    }
    const A = point(0.392, 0.36)
    let eyelet = place(new T.TorusGeometry(6, 1.8, 10, 48), paint(gold, true))
    eyelet.position.set(A[0], A[1], A[2] + 1)
    let disc = place(new T.CircleGeometry(5, 32), navy)
    disc.position.copy(eyelet.position)
    pipe(
      [
        [A[0], A[1], A[2] + 1],
        [A[0] - s * 2, A[1] - 5, A[2] + 9],
        [A[0] - s * 6, -49, 108],
        [A[0] - s * 12, -110, 133],
      ],
      black,
      3.25,
    )
    pipe(
      [
        [A[0], A[1], A[2] + 2],
        [A[0] - s * 2, A[1] - 5, A[2] + 12],
        [A[0] - s * 6, -49, 111],
        [A[0] - s * 12, -110, 136],
      ],
      blue,
      0.9,
    )
  }
  // sunburst and tail
  const pin = new T.Group()
  S.add(pin)
  pin.scale.setScalar(0.001)
  pin.position.set(0.077, 1.525, 0.091)
  pin.rotation.order = 'YXZ'
  pin.rotation.set(-0.21, 0.62, 0.31)
  function medal(r, d, z, m, par) {
    const o = place(new T.CylinderGeometry(r, r, d, 64).rotateX(Math.PI / 2), m, par)
    o.position.z = z
    return o
  }
  const brass = paint(gold, true)
  for (const y of [0, -11]) {
    pipe(
      [
        [-17, y, 0],
        [-4, y, 1],
        [13, y, 0.5],
        [22, y, -1],
      ],
      wine,
      2.8,
      pin,
    )
    pipe(
      [
        [-17, y, 1],
        [-4, y, 2],
        [13, y, 1.5],
        [22, y, 0],
      ],
      brass,
      2.25,
      pin,
    )
    pipe(
      [
        [-16, y + 0.9, 3],
        [-4, y + 0.9, 4],
        [13, y + 0.9, 3.5],
        [21, y + 0.9, 2],
      ],
      glint,
      0.44,
      pin,
    )
  }
  function compass(par, R) {
    medal(R * 0.81, 2, 3.3, brass, par)
    medal(R * 0.69, 1.5, 4.5, navy, par)
    const star = new T.Shape()
    for (let i = 0; i < 16; i++) {
      let a = (i * Math.PI) / 8,
        rad = R * (i % 2 ? 0.242 : i % 4 ? 0.49 : 0.974)
      star[i ? 'lineTo' : 'moveTo'](C(a) * rad, D(a) * rad)
    }
    star.closePath()
    let pinStar = place(
      new T.ExtrudeGeometry(star, { depth: 1, bevelThickness: 0.5, bevelSize: 0.35, bevelSegments: 3 }),
      brass,
      par,
    )
    pinStar.position.z = 5.6
    medal(0.198 * R, 1, 7, paint(0x3bf7d1), par)
  }
  const jewel = new T.Group()
  pin.add(jewel)
  jewel.position.set(7, -4, 0)
  jewel.rotation.z = -0.22
  compass(jewel, 13.5)
  const zip = new T.Group()
  clothes.add(zip)
  zip.position.set(0, -11, 64)
  zip.rotation.x = -0.54
  medal(6.6, 2, 1, brass, zip)
  medal(4.6, 1, 2.4, navy, zip)
  pipe(
    [
      [0, 0, 3],
      [0, -10, 6],
      [0, -20, 6],
    ],
    brass,
    1.44,
    zip,
  )
  const pendant = new T.Group()
  zip.add(pendant)
  pendant.position.set(0, -26, 5)
  compass(pendant, 12)
  // Woven shoulder and backpack straps
  for (const s of [-1, 1]) {
    const path = (pts) => new T.CatmullRomCurve3(pts.map(([x, y, z]) => V(x * s, y, z)))
    const ss = path([
      [87, -5, -3],
      [117, -5, -8],
      [146, -11, -2],
      [173, -24, 7],
      [189, -45, 9],
      [204, -83, 10],
      [215, -106, 13],
    ])
    const ee = path([
      [50, -33, 56],
      [80, -43, 58],
      [109, -62, 67],
      [137, -75, 65],
      [151, -106, 63],
      [156, -141, 50],
      [159, -170, 19],
    ])
    function shirt(t, u) {
      const pt = ss.getPoint(t).lerp(ee.getPoint(t), u)
      pt.z += Math.sin(Math.PI * u) * (19 + 3 * Math.sin(t * 19 + u * 2))
      pt.x += 2 * s * Math.cos(t * 17 + u * 2)
      pt.y -= Math.sin(t * 12 + u * 3) * 2
      return pt.toArray()
    }
    grid(
      arr(70, (t) => arr(30, (u) => shirt(t, u))),
      red,
    )
    grid(
      arr(12, (t) =>
        arr(32, (u) => {
          let [x, y, z] = shirt(0.62 + 0.07 * t, u)
          return [x + 1 * s, y + 0.5, z + 1]
        }),
      ),
      cream,
    )
    pipe(
      arr(40, (u) => shirt(0.607, u)),
      wine,
      1.15,
    )
    const inside = path([
      [105, -119, 130],
      [112, -66, 93],
      [113, -25, 57],
      [109, -7, 29],
      [97, 0, 3],
      [90, -10, -50],
    ])
    const outside = path([
      [145, -125, 115],
      [151, -77, 87],
      [149, -37, 51],
      [143, -15, 24],
      [132, -6, -7],
      [125, -17, -60],
    ])
    function strap(t, u) {
      let p = inside.getPoint(t).lerp(outside.getPoint(t), u)
      p.z += 10 * D(t * Math.PI)
      p.x += s * 5 * D(t * Math.PI)
      p.z += 3 * D(u * Math.PI)
      return p.toArray()
    }
    grid(
      arr(42, (t) => arr(12, (u) => strap(t, u))),
      navy,
    )
    for (let u of [0, 1])
      pipe(
        arr(30, (t) => strap(t, u)),
        black,
        2.5,
      )
    for (let u of [0.11, 0.89])
      pipe(
        arr(30, (t) => strap(t, u)),
        blue,
        0.9,
      )
    for (let i = 0; i < 12; i++) pipe([strap(0.082 + i * 0.038, 0.19), strap(0.097 + i * 0.038, 0.19)], 0x788089, 0.44)
    for (let t of [0.157, 0.24]) {
      pipe(
        arr(12, (u) => {
          let [x, y, z] = strap(t, u)
          return [x, y + 1, z + 3]
        }),
        black,
        3.4,
      )
    }
    for (let u of [-0.035, 1.035]) {
      pipe(
        arr(12, (t) => {
          let [x, y, z] = strap(0.157 + t * 0.083, u)
          return [x, y + 1, z + 3]
        }),
        black,
        3.4,
      )
    }
  }
  roll(
    [
      [115, -127, 124],
      [112, -84, 111],
      [95, -57, 90],
      [80, -25, 76],
      [71, -15, 69],
      [51, 4, 59],
      [47, 24, 53],
      [46, 29, 52],
      [42, 29, 49],
    ],
    navy,
  )
  roll(
    [
      [46.8, 22, 53.5],
      [47.5, 24, 53.6],
      [46.6, 27, 52.8],
    ],
    blue,
  )
  pipe(
    [
      [0, 28, 45],
      [0, 10, 51],
      [0, -22, 70],
      [0, -75, 103],
      [0, -100, 117],
    ],
    black,
    3.8,
  )
  pipe(
    [
      [0, 28, 48.6],
      [0, 10, 54.6],
      [0, -22, 73.6],
      [0, -75, 106.6],
      [0, -100, 120.6],
    ],
    blue,
    1,
  )
  const hoop = place(new T.TorusGeometry(0.009, 0.00165, 12, 64), brass, S)
  hoop.position.set(0.097, 1.404, 0.065)
  const stud = place(new T.SphereGeometry(0.0027, 20, 12), brass, S)
  stud.position.set(0.096, 1.413, 0.066)
  const charm = new T.Group()
  S.add(charm)
  charm.scale.setScalar(0.00071)
  charm.position.set(0.097, 1.391, 0.065)
  compass(charm, 9)
  const back = new T.ShaderMaterial({
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;
    void main(){
     vec2 uv=v;
     vec3 c=mix(vec3(.025,.164,.202),vec3(.14,.57,.515),uv.y);
     float d=length(v-vec2(.517,.586));
     c=mix(c,mix(vec3(.975,.458,.19),vec3(1.,.81,.45),uv.y),1.-smoothstep(.381,.382,d));
     c=mix(c,vec3(1.,.79,.43),.81*(1.-smoothstep(.00045,.0013,abs(d-.396))));
     c=mix(c,vec3(.9,1.,.89),.20*(1.-smoothstep(.0001,.001,abs(d-.428))));
     float dots=length(fract(v*86.)-.5);
     c+=.055*(1.-smoothstep(.05,.15,dots))*(1.-smoothstep(.12,.5,v.y-.26*v.x));
     float a=pow(abs(uv.x-.168),.6)+pow(abs(uv.y-.813)*.68,.6);
     float b=pow(abs(uv.x-.121),.6)+pow(abs(uv.y-.735)*.68,.6);
     float e=pow(abs(uv.x-.864),.6)+pow(abs(uv.y-.367)*.72,.6);
     c=mix(c,vec3(1.,.905,.68),1.-smoothstep(.113,.12,min(min(a,b*1.8),e*1.16)));
     gl_FragColor=vec4(c,1.);
     #include <colorspace_fragment>
    }`,
  })
  const wall = place(new T.PlaneGeometry(0.436, 0.436), back, S)
  wall.position.set(0, camera.position.y, -1.5)
  for (const [x, y] of [
    [-0.0425, 1.445],
    [0.039, 1.438],
  ]) {
    const sparkle = place(new T.SphereGeometry(0.00125, 18, 12), new T.MeshBasicMaterial({ color: 0xfff8c4 }), S)
    sparkle.position.set(x, y, 0.111)
    sparkles.push(sparkle)
  }

  // Optical frames follow the tilt of the approved portrait.
  const frames = new T.Group()
  S.add(frames)
  frames.scale.setScalar(0.001)
  frames.position.set(-0.007, 1.445, 0.111)
  frames.rotation.z = -0.077
  for (const side of [-1, 1]) {
    const rim = place(new T.TorusGeometry(29, 1.45, 10, 64), black, frames)
    rim.position.x = side * 41
    rim.scale.y = 0.88
    pipe(
      [
        [side * 69, 6, 0],
        [side * 78, 6, -7],
        [side * 94, 5, -50],
      ],
      brass,
      1.15,
      frames,
    )
  }
  pipe(
    [
      [-12, 3, 0],
      [0, 6, 1],
      [12, 3, 0],
    ],
    black,
    1.35,
    frames,
  )
  // The other outfits take the place of the trail jacket.
  const others = wardrobe()
  S.add(others.group)
  others.group.scale.copy(clothes.scale)
  others.group.rotation.copy(clothes.rotation)
  others.group.position.copy(clothes.position)
  const baseSkin = new T.Color('#ffcfb0')
  let previous = ''
  return (look) => {
    const id = JSON.stringify(look)
    if (previous === id) return r.domElement
    tint.skin.value.set(look.complexion)
    for (const k of ['r', 'g', 'b']) tint.skin.value[k] /= baseSkin[k]
    tint.hair.value.set(look.hairDye)
    tint.iris.value.set(look.iris)
    const coat = new T.Color(look.jacket)
    for (const [code, k] of [
      [red, 0.75],
      [scarlet, 1],
      [wine, 0.31],
      [0xff7445, 1.52],
    ])
      paints.get(String(code)).color.copy(coat).multiplyScalar(k)
    for (const name of [gold + 'm', String(gold)]) paints.get(name)?.color.set(look.trimColor)
    paints.get(String(cream)).color.set(look.lining)
    clothes.visible = !others.wear(look)
    pin.visible = look.pin !== 'off'
    hoop.visible = stud.visible = charm.visible = look.ear !== 'off'
    frames.visible = look.specs === 'on'
    const wink = look.expression === 'wink'
    for (const morph of faces) {
      morph.fill(0)
      morph[0] = wink ? 0.68 : 0.41
      morph[1] = 0.52
      morph[2] = 0.19
      morph[3] = wink ? 0.62 : 0.39
      if (wink) {
        morph[5] = 1
        morph[1] = 0.16
      }
      if (look.expression === 'focus') {
        morph[0] = 0
        morph[2] = 0.51
        morph[3] = 0
        morph[7] = 0.24
      }
    }
    sparkles[0].visible = !wink
    for (const { base, pos } of locks) {
      const stretch = look.cut === 'long' ? 1.81 : look.cut === 'crop' ? 0.61 : 1
      for (let j = 1; j < base.length; j += 3) {
        const drop = Math.max(0, 1.45 - base[j])
        pos.array[j] = base[j] - drop * (stretch - 1)
      }
      pos.needsUpdate = true
    }
    r.render(S, camera)
    previous = id
    return r.domElement
  }
}

// Cache one finished canvas. WebGL buffers need not survive browser compositing.
let ready, last, still
export async function drawTrainer(target, look) {
  const id = JSON.stringify(look)
  if (last !== id) {
    ready ||= portraitScene()
    const render = await ready
    if (!target.isConnected) return
    if (last !== id) {
      const view = render(look)
      still ||= document.createElement('canvas')
      still.width = view.width
      still.height = view.height
      still.getContext('2d').drawImage(view, 0, 0)
      last = id
    }
  }
  const ctx = target.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(still, 0, 0, target.width, target.height)
}
