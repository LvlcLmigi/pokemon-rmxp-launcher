// More of Sol's clothes, drawn with the tools in wardrobe.js (same units and directions).
const { sin, cos, abs, max, min, PI, asin } = Math

export function more(kit) {
  const { T, RoundedBoxGeometry, line, list, mix, step, front, tAt, side, torso, chest, turn, down, facing, sleeve, leg, legOut, FLOOR, E,
    cloth, metal, rib, sheet, solid, cord, dashes, on, inside, body, shell, hem, sleeves, trousers, shoe, band, tee, star, button, panel, patch, hood, every, padded, width } = kit
  const both = (part, f) => { for (const s of [-1, 1]) on(part + (s > 0 ? 'L' : 'R'), () => f(s)) }

  const TUCK = 0.82 // trousers that end inside a boot

  // ---- parts these outfits share ----
  // a shirt collar that stands behind the neck and folds down into two points
  function collar(c, trim, off = 0) {
    for (const s of [-1, 1]) {
      const top = line([[0, 27, -72], [40, 26, -58], [66, 21, -20], [63, 14, 22], [44, 3, 54], [21, -21, 78], [2, -46, 100 + off]].map(([x, y, z]) => [x * s, y, z]))
      const low = line([[0, 6, -92 - off], [52, 5, -78 - off], [92 + off, 3, -24], [98 + off, -8, 24], [84, -24, 70 + off], [56, -40, 100 + off], [2, -52, 107 + off]].map(([x, y, z]) => [x * s, y, z]))
      const flap = (t, u) => { const p = top.getPoint(t).lerp(low.getPoint(t), u); p.y += 5 * sin(u * PI) * (1 - t); p.z += (7 * sin(u * PI) + 6 * u) * sin(min(1, t * 1.25) * PI) + 5 * step(0.6, 0.9, t); return p.toArray() }
      sheet(60, 14, flap, c, (t, u) => mix(0.88, 1, u)); cord(list(48, t => flap(t, 1)), trim, 1.3); cord(list(48, t => flap(t, 0)), trim, 1.3)
    }
  }
  // the angle around the body of a point `x` from the middle at height y
  const angle = (x, y) => { const q = side.getPoint(tAt(y)); return asin(max(-0.98, min(0.98, Math.sign(x) * (abs(x) / q.x) ** (1 / E)))) }
  // a strip along the edge of an open top: a lapel or a knitted border
  function facingStrip(gap, from, to, wide, mat, off, { ribs = 0, fat = 2.5, edge, flare = 0 } = {}) {
    for (const s of [-1, 1]) {
      const A = tAt(from), B = tAt(to), at = (t, u) => {
        const T0 = mix(A, B, t), y = side.getPoint(T0).y
        return torso(T0, s * mix(angle(gap(y, s), y) - 0.01, angle(gap(y, s) + wide(y), y), u), off + (s < 0 ? 1.5 : 0) + flare * down(-330, -480, y) + fat * sin(u * PI))
      }
      sheet(ribs ? 220 : 80, 10, at, mat, t => (ribs ? 0.88 + 0.12 * cos(t * ribs) : 1)); if (edge) cord(list(60, t => at(t, 1)), edge, 1.3)
    }
  }
  const nape = (mat, w = 66, tall = 12) => sheet(12, 70, (u, v) => { const a = mix(1.0, 2 * PI - 1.0, v), k = u * PI; return [(w + 5 * sin(k)) * sin(a), 20 - 10 * front(a) - tall * u + 4 * sin(k), (w - 1 + 5 * sin(k)) * cos(a) - 8] }, mat)
  const belt = (y, h, mat, off = 6) => { const A = tAt(y), B = tAt(y - h); return sheet(8, 100, (u, v) => torso(mix(A, B, u), turn(v), off + 1.5 * sin(u * PI), 0), mat) }
  const buckle = (y, off, w = 34, h = 28) => inside(chest(0, y, off), facing(0, y), () => { cord([[-w / 2, h / 2, 0], [w / 2, h / 2, 0], [w / 2, -h / 2, 0], [-w / 2, -h / 2, 0]].flatMap((p, i, l) => { const n = l[(i + 1) % 4]; return [p, [mix(p[0], n[0], 0.1), mix(p[1], n[1], 0.1), 0], [mix(p[0], n[0], 0.9), mix(p[1], n[1], 0.9), 0]] }), metal(), 2.4, true); cord([[-w / 2, 0, 1], [2, 0, 2]], metal(), 1.6) })
  function bow(y, off, mat, k = 1) { // a tied belt: two loops, two ends
    const [, , z] = chest(0, y, off)
    for (const s of [-1, 1]) {
      sheet(20, 10, (t, u) => { const a = t * 2 * PI; return [s * (18 - 18 * cos(a)) * k, y + (13 * sin(a) + 3) * k, z + (4 + 9 * sin(t * PI)) + mix(-8, 8, u) * 0.5] }, mat)
      sheet(20, 6, (t, u) => { const x = s * (4 + 13 * t) + mix(-8, 8, u) * k, Y = y - 4 - 105 * t * k, p = chest(x, Y, off + 5); return [x, Y, p[2] + 6 * (1 - t)] }, mat)
    }
    solid(new T.SphereGeometry(9 * k, 16, 12).scale(1, 1, 0.7), mat, [0, y, z + 6])
  }
  function skirt(mat, { from = -330, to = -900, flare = 24, pleats = 0, deep = 5, trim } = {}) {
    const A = tAt(from), B = tAt(to), at = (u, a) => torso(mix(A, B, u), a, 1 + flare * u ** 0.8 + deep * step(0, 0.3, u) * (pleats ? abs(((a * pleats / PI) % 2 + 2) % 2 - 1) * 2 - 1 : sin(a * 9 + 1) * u + 0.5 * sin(a * 4)), 0)
    on('skirt', () => { sheet(80, pleats ? pleats * 12 : 150, (u, v) => at(u, turn(v)), mat, (u, v) => (pleats ? 1 - 0.28 * step(0, 0.3, u) * (1 - abs(((turn(v) * pleats / PI) % 2 + 2) % 2 - 1)) : 1 - 0.16 * u * (0.5 - 0.5 * sin(turn(v) * 9 + 1)))); if (trim) cord(list(110, v => at(0.985, turn(v))).slice(0, -1), trim, 2.6, true) })
  }
  const tights = (mat, boots) => trousers(mat, { hip: 0.86, ankle: boots ? 0.78 : 0.9, to: boots ? TUCK : 1, seat: -14, waist: -360 })
  function shorts(mat, { to = 0.55, wide = 1.24, seat = -4, trim } = {}) { trousers(mat, { hip: 1.06, ankle: wide * 1.4, to, seat }); if (trim) both('leg', s => cord(list(36, v => leg(s, to - 0.015, v * 2 * PI, 1.5, () => 1.06 + (wide * 1.4 - 1.06) * step(0.25, 0.8, to - 0.015))).slice(0, -1), trim, 2, true)) }
  const cuffs = (mat, t = 0.93, r = 2, off = 6, fat = 1) => both('arm', s => cord(list(30, v => sleeve(s, t, v * 2 * PI, off, fat)).slice(0, -1), mat, r, true))
  const armband = (mat, a, b, off = 5, fat = 1) => both('arm', s => sheet(6, 36, (u, v) => sleeve(s, mix(a, b, u), v * 2 * PI, off, fat), mat))
  const legStripe = (mat, k = 1, from = 0.1) => both('leg', s => sheet(70, 4, (t, u) => leg(s, mix(from, 0.985, t), mix(-0.16, 0.16, u), 2.2, () => k), mat))
  const badge = (x, y, off, r, mat, over) => inside(chest(x, y, off), facing(x, y), () => { solid(new T.CylinderGeometry(r, r, 1.6, 40).rotateX(PI / 2), mat); solid(new T.TorusGeometry(r, 1.3, 6, 40), rib(0.6), [0, 0, 0.6]); star(r * 0.82, over, [0, 0, 0.8]) })
  const placket = (y0, y1, mat, off) => { for (const x of [-9, 9]) cord(list(16, t => chest(x, mix(y0, y1, t), off)), mat, 1.2); cord([chest(-9, y1, off), chest(0, y1, off), chest(9, y1, off)], mat, 1.2) }
  const zip = (from, to, off, mat = metal()) => { cord(list(50, t => chest(0, mix(from, to, t), off)), cloth('ink'), 2.4); dashes(t => { const p = chest(0, mix(from, to, t), off + 1.6); return p }, 60, mat, 1.5) }
  const pull = (y, off) => inside(chest(0, y, off), facing(0, y), () => solid(new RoundedBoxGeometry(6, 18, 3, 2, 1.4), metal(), [0, -8, 1]))
  const slippers = (role = 'main', k = 0.9) => shoe('slipper', cloth(role, { bump: 'fleece', k }), { sole: 'white', collar: cloth('white', { bump: 'fleece' }), tall: 14 })
  const standCollar = (mat, tall = 26, w = 64, open = 0.1) => sheet(12, 90, (u, v) => { const a = mix(open, 2 * PI - open, v), k = u * PI; return [(w + 4 * sin(k) + 4 * (1 - u)) * sin(a), 2 - 10 * front(a) + tall * u, (w + 1 + 4 * sin(k) + 4 * (1 - u) + 5 * front(a)) * cos(a) - 8] }, mat)
  const wrapped = (y, s) => mix(-34, 46, step(-250, 8, y) ** 0.85) + (s > 0 ? 0 : 2) // two fronts crossing over

  return {
    // The inner sleeves are omitted under a coat, so bent elbows have only one surface.
    layers({ top, outer, bottom, shoes }) {
      const dress = top === 'daydress' || top === 'sundress'
      const roll = top === 'roll', boots = shoes === 'boots'
      const pattern = { sailor: 'hoops', sundress: 'dots', daydress: 'stars' }[top]
      const shirt = cloth('main', { mark: pattern, bump: roll ? 'knit' : 'fleece', deep: roll ? 1.4 : .28 })
      const trim = cloth('accent'), hem = cloth('bottom', { bump: 'denim' })
      const skirted = dress || bottom === 'pleats'
      body(shirt, { from: 7, off: 1, to: skirted ? -333 : -397 })
      band(trim, roll ? { y: 20, h: 30, ribs: 42, fat: 4 } : { h: 10, fat: 3 })
      if (top === 'tee') star(25, trim, chest(0, -164, 3), facing(0, -164), .8)
      if (dress) every(-66, -246, 53, y => button(0, y, metal(), { off: 3, r: 4 }))
      if (outer === 'none' || outer === 'gilet') {
        const end = roll ? .97 : top === 'sundress' ? .28 : .45
        sleeves(shirt, { off: 7, fat: 1.08, to: end, cuff: roll ? trim : null })
        if (!roll) armband(trim, end - .035, end, 8.2, 1.08)
      }
      if (skirted) {
        const pleated = top === 'daydress' || !dress
        skirt(dress ? shirt : cloth('bottom', { mark:'plaid', markRole:'ink' }),
          { from:-310, to:pleated ? -855 : -1030, flare:pleated ? 44 : 59, pleats:pleated ? 16 : 0, deep:8, trim })
        tights(cloth('char'), boots)
        belt(-301, 27, trim, 6)
        if (outer === 'none' && dress) bow(-313, 9, trim, .72)
        else buckle(-314, 10)
      } else if (bottom === 'shorts') {
        tights(cloth('ink'), boots)
        shorts(hem, { to:.41, wide:1.17, trim })
      } else {
        const jog = bottom === 'joggers'
        trousers(jog ? cloth('bottom', { bump:'fleece' }) : hem,
          { ankle:jog ? .78 : .91, to:boots ? TUCK : 1, cuff:jog && !boots ? cloth('bottom', { k:.65 }) : null })
        if (jog && !boots) legStripe(trim)
      }
      if (outer !== 'none') {
        const knit = outer === 'cardi', vest = outer === 'gilet'
        const c = cloth('outer', { bump:knit ? 'knit' : 'denim', deep:knit ? 1.9 : .85 })
        const edge = cloth('outer', { k:.54 }), gap = y => mix(33, 56, step(-175, 6, y))
        const end = skirted ? -276 : -408
        shell(c, gap, { off:10, to:end, edge, r:3 })
        belt2(end + 20, 20, edge, gap, 11)
        if (!knit) collar2(c, edge)
        if (!vest) sleeves(c, { off:8, fat:1.1, cuff:edge })
        for (const s of [-1,1]) {
          panel(t => [s*46, mix(-118,-150,t)], t => [s*99, mix(-118,-150,t)], edge, 13)
          button(s*72, -136, metal(), {off:15, r:4.5, holes:false})
        }
        every(-178, end + 30, 58, y => button(gap(y)+9, y, metal(), {off:12,r:4.2,holes:false}))
      }
      if (boots) shoe('boot', cloth('shoes'), {sole:'ink', lace:'sand', tall:26})
      else shoe('sneaker', cloth('shoes'), { sole:'white', lace:'white', cap:'white', tall:shoes === 'high' ? 27 : 12 })
    },
    // ---- at home ----
    robe() { // a fluffy bathrobe over pajama trousers
      tee('white'); const c = cloth('main', { bump: 'fleece', deep: 2.6 }), t = cloth('accent', { bump: 'fleece', deep: 2 })
      on('skirt', () => { shell(c, wrapped, { off: 9, over: 3, to: -760, flare: 12 }); facingStrip(wrapped, 6, -756, y => mix(24, 34, step(-300, 0, y)), t, 12, { fat: 5, flare: 12 }) })
      nape(t, 70, 16); sleeves(c, { off: 9, fat: 1.12, wide: 6 }); armband(t, 0.86, 0.985, 17, 1.12)
      belt(-262, 30, t, 13); bow(-277, 15, t, 1.1); patch(66, 122, -400, -480, c, 24, t)
      trousers(cloth('accent', { mark: 'stripes', markRole: 'white' }), { hip: 1.02, ankle: 1.16 }); slippers()
    },
    critter() { // a hooded onesie with ears and a tail
      const c = cloth('main', { bump: 'fleece', deep: 2.2 }), t = cloth('accent', { bump: 'fleece', deep: 1.8 })
      body(c, { off: 8, from: 1, to: -446 }); hood(c, t, rib(0.8)); sleeves(c, { off: 7, fat: 1.12, cuff: rib(0.86) })
      panel(q => [-mix(34, 66, sin(min(1, q * 1.15) * PI * 0.62)), mix(-88, -400, q)], q => [mix(34, 66, sin(min(1, q * 1.15) * PI * 0.62)), mix(-88, -400, q)], t, 13)
      every(-116, -380, 62, y => button(0, y, metal(), { off: 15, r: 7 }))
      for (const s of [-1, 1]) for (const [m, k, z] of [[c, 1, -128], [t, 0.62, -121]]) solid(new T.SphereGeometry(27 * k, 24, 16).scale(1, 1.5, 0.42), m, [s * 52, 22, z], [-0.5, 0, s * -0.4])
      trousers(c, { hip: 1.12, ankle: 1.3, seat: 7, waist: -400, cuff: rib(0.86) })
      sheet(40, 24, (u, v) => { const a = v * 2 * PI, R = 24 * sin(min(1, u * 1.08 + 0.12) * PI) ** 0.7; return [R * cos(a), -400 - 40 * u + 70 * u * u + R * sin(a) * 0.8, -112 - 120 * u + R * sin(a) * 0.4] }, c)
      shoe('slipper', c, { sole: 'white', collar: t, tall: 14 })
    },
    bigtee() { // a big tee over joggers
      const c = cloth('main', { bump: 'fleece', deep: 0.4 })
      body(c, { off: 9, from: 6, to: -500, flare: 6 }); band(rib(0.86), { h: 9, fat: 3, ribs: 60 }); sleeves(c, { off: 13, fat: 1.18, wide: 10, to: 0.5 }); cuffs(rib(0.86), 0.485, 1.6, 21, 1.18)
      for (const [y, w] of [[-120, 52], [-228, 52]]) panel(t => [-w, y - 8 * t], t => [w, y - 8 * t], cloth('accent'), 14, { n: 6 })
      star(38, cloth('accent'), chest(0, -176, 11.5), facing(0, -176), 0.7)
      trousers(cloth('slate', { bump: 'fleece', deep: 1 }), { hip: 1.04, ankle: 1.06, cuff: cloth('slate', { k: 0.8 }) }); legStripe(cloth('accent'), 1.05, 0.2); slippers('accent')
    },
    henley() { // a waffle henley with plaid flannel trousers
      const c = cloth('main', { bump: 'knit', deep: 1.4 })
      body(c, { off: 1, from: 8, to: -446 }); band(rib(0.84), { h: 11, fat: 3, ribs: 60 }); sleeves(c, { off: 2, cuff: rib(0.84) }); hem(rib(0.88), -440, 20, 1)
      placket(-10, -128, rib(0.74), 2); for (const y of [-32, -66, -100]) button(0, y, cloth('white'), { off: 3, r: 5 })
      trousers(cloth('accent', { mark: 'plaid', markRole: 'ink' }), { hip: 1.05, ankle: 1.24 }); cord([chest(-3, -470, 3), chest(-18, -500, 6), chest(-16, -540, 8)], cloth('white'), 2.2); slippers('brown', 1)
    },
    fleece() { // a fuzzy quarter-zip
      const c = cloth('main', { bump: 'fleece', deep: 3.4 }), t = cloth('accent', { rough: 0.6 })
      body(c, { off: 8, from: 0, to: -436 }); sleeves(c, { off: 7, fat: 1.12, cuff: cloth('accent') }); hem(cloth('accent'), -432, 32, 9)
      standCollar(c, 34, 66, 0.12); zip(-14, -150, 10); pull(-52, 12)
      panel(q => [-9, mix(-96, -174, q)], q => [-84, mix(-96, -174, q)], t, 13.5); cord(list(10, u => chest(mix(-10, -83, u), -110, 15)), metal(), 1.6)
      trousers(cloth('char', { bump: 'fleece', deep: 1 }), { hip: 1.02, ankle: 1.02, cuff: cloth('char', { k: 1.3 }) }); shoe('slipper', cloth('brown'), { sole: 'sand', collar: cloth('cream', { bump: 'fleece' }), tall: 16 })
    },
    lounge() { // a soft ribbed set with a roll neck
      const c = cloth('main', { bump: 'knit', deep: 1.8 }), ribs = 46
      body(c, { off: 4, from: 8, to: -520, flare: 3 }); sleeves(c, { off: 6, fat: 1.08, wide: 7 })
      sheet(24, 322, (u, v) => { const a = v * 2 * PI, k = mix(-0.2, 1.12, u) * PI, r = 1.1 * cos(a * ribs); return [(63 - 10 * cos(k) + r) * sin(a), 14 + 26 * sin(k) - 9 * front(a) - 14 * step(0.6, 1, u), (62 - 10 * cos(k) + r) * cos(a) - 7] }, cloth('main'), (u, v) => (0.84 + 0.16 * cos(v * 2 * PI * ribs)) * mix(0.6, 1, step(0, 0.35, u)))
      const B = tAt(-514); cord(list(70, v => torso(B, v * 2 * PI, 8)).slice(0, -1), rib(0.8), 2.4, true); cuffs(rib(0.8), 0.975, 2.2, 13, 1.08)
      trousers(cloth('main', { bump: 'knit', deep: 1.8, k: 0.93 }), { hip: 1.06, ankle: 1.42 }); slippers('accent', 1)
    },
    track() { // a tracksuit with side stripes
      const c = cloth('main', { rough: 0.55 }), w = cloth('accent')
      body(c, { off: 5, from: 2, to: -434 }); standCollar(c, 32, 64, 0.1); zip(-4, -440, 7); pull(-30, 9)
      sleeves(c, { off: 4, fat: 1.05, cuff: rib(0.8) }); hem(rib(0.8), -430, 28, 6)
      both('arm', s => { for (const d of [-0.3, 0.12]) sheet(80, 3, (t, u) => sleeve(s, mix(0.06, 0.92, t), d + 0.22 * u, 5.4, 1.05), w) })
      badge(58, -116, 6, 15, w, metal(0.8)); patch(66, 116, -318, -392, c, 7, w)
      trousers(c, { hip: 1.02, ankle: 0.98, cuff: rib(0.8) }); legStripe(w, 1.03, 0.05); shoe('sneaker', cloth('white', { k: 0.97 }), { lace: 'white', cap: 'accent' })
    },
    jinbei() { // a cotton summer set, tied at the side
      const c = cloth('main', { mark: 'waves', markRole: 'accent' }), t = cloth('main', { k: 0.62 })
      body(cloth('white'), { loose: 0.4, off: -3, to: -440 }); on('skirt', () => { shell(c, wrapped, { off: 6, over: 3, to: -520, flare: 6 }); facingStrip(wrapped, 6, -500, () => 17, t, 9, { flare: 6 }) })
      nape(t); sleeves(c, { off: 14, fat: 1.18, wide: 10, to: 0.6 }); cuffs(t, 0.585, 2.4, 23.5, 1.18)
      for (const y of [-300, -322]) cord([chest(-52, y, 11), chest(-66, y - 10, 15), chest(-58, y - 46, 13)], cloth('accent'), 2.4)
      tights(cloth('char')); shorts(c, { to: 0.62, wide: 1.2, trim: t }); shoe('slipper', cloth('sand'), { sole: 'brown', tall: 16 })
    },
    vest() { // a knitted vest over a shirt
      const shirt = cloth('accent'), c = cloth('main', { bump: 'knit', deep: 2.4 }), gap = y => mix(0.2, 46, step(-150, 6, y))
      body(shirt, { loose: 0.6, off: -1, to: -446 }); sleeves(shirt, { off: 3, fat: 1.04, wide: 1 }); armband(cloth('accent', { k: 0.9 }), 0.9, 0.985, 5.5, 1.04); collar(shirt, cloth('accent', { k: 0.8 }), 2)
      shell(c, gap, { off: 5, to: -426 }); facingStrip(gap, 2, -150, () => 13, rib(0.74), 6.5, { ribs: 200 }); hem(rib(0.74), -422, 34, 6)
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) inside(chest(s * 30, -200 - i * 46, 7), facing(s * 30, -200 - i * 46), () => solid(new T.OctahedronGeometry(12).scale(0.8, 1.3, 0.12), cloth('accent')))
      trousers(cloth('char'), { hip: 1, ankle: 0.98 }); shoe('sneaker', cloth('brown', { rough: 0.6 }), { sole: 'sand', lace: 'sand' })
    },
    // ---- out and about ----
    denim() { // a denim jacket over a tee
      tee('accent'); const c = cloth('main', { bump: 'denim', deep: 1 }), dark = rib(0.66), th = cloth('metal', { k: 1.05 }), gap = y => mix(24, 42, step(-200, 6, y))
      shell(c, gap, { off: 7, to: -404, edge: dark, r: 2 }); collar2(c, dark); sleeves(c, { off: 5, fat: 1.05 }); armband(c, 0.88, 0.985, 7.4, 1.05); cuffs(dark, 0.88, 1.2, 8, 1.05)
      belt2(-394, 34, cloth('main', { bump: 'denim', deep: 1, k: 0.88 }), gap, 9)
      for (const s of [-1, 1]) { panel(t => [s * 40, mix(-120, -146, t)], t => [s * 100, mix(-120, -146, t)], c, 11); button(s * 70, -138, metal(), { off: 12, r: 4.6, holes: false }); for (const x of [46, 92]) dashes(t => chest(s * mix(x, x - 6, t), mix(-150, -390, t), 8.6), 34, th, 0.7); dashes(u => chest(s * mix(42, 98, u), -114, 8.6), 14, th, 0.7) }
      every(-100, -400, 58, y => { const g = gap(y) + 8; button(g, y, metal(), { off: 9, r: 5, holes: false }) })
      trousers(cloth('char'), { hip: 0.99, ankle: 0.88 }); shoe('sneaker', cloth('accent', { k: 0.95 }), { cap: 'white', lace: 'white' })
    },
    flannel() { // an open plaid shirt
      tee('white'); const c = cloth('main', { mark: 'plaid', markRole: 'ink' }), gap = y => mix(34, 46, step(-160, 4, y)) + 10 * down(-250, -470, y)
      shell(c, gap, { off: 6, to: -478, edge: rib(0.6), r: 1.6, flare: 5 }); collar2(c, rib(0.6)); sleeves(c, { off: 5, fat: 1.06, to: 0.62 }); armband(c, 0.52, 0.63, 10, 1.06); cuffs(rib(0.6), 0.52, 1.2, 10.4, 1.06)
      panel(t => [58, mix(-104, -168, t)], t => [106, mix(-104, -168, t)], c, 10.5); cord(list(10, u => chest(mix(58, 106, u), -104, 12)), rib(0.6), 1.6)
      star(24, cloth('accent'), chest(0, -170, -1), facing(0, -170), 0.6)
      trousers(cloth('denim', { bump: 'denim', deep: 0.9 }), { hip: 1.02, ankle: 1.02, to: 0.95 }); both('leg', s => sheet(8, 48, (u, v) => leg(s, mix(0.9, 0.955, u), v * 2 * PI, 5 + 3 * sin(u * PI), () => 1.02), cloth('denim', { k: 1.4 })))
      shoe('sneaker', cloth('sand', { rough: 0.7, k: 0.8 }), { sole: 'brown', lace: 'accent', tall: 24 })
    },
    puffer() { // a padded vest over a hoodie-weight top
      const c = cloth('main', { rough: 0.42 }), knit = cloth('accent', { bump: 'fleece', deep: 1 })
      body(knit, { off: 2, to: -446 }); sleeves(knit, { off: 4, fat: 1.06, cuff: cloth('accent', { k: 0.82 }) }); hem(cloth('accent', { k: 0.82 }), -444, 30, 3); hood(knit, cloth('accent', { k: 0.8 }), cloth('accent', { k: 0.76 }), { strings: cloth('white') })
      padded(9, () => shell(c, y => mix(16, 34, step(-120, -10, y)), { off: 14, from: -24, to: -426, edge: rib(0.7), r: 2.4 }))
      badge(70, -132, 21, 13, cloth('white'), metal(0.8)); trousers(cloth('slate'), { hip: 1, ankle: 0.8, to: TUCK }); shoe('boot', cloth('char'), { sole: 'white', lace: 'main', tall: 24 })
    },
    rain() { // a raincoat with rubber boots
      const c = cloth('main', { rough: 0.28 }), t = rib(0.78)
      on('skirt', () => { body(c, { off: 12, loose: 0.5, from: 0, to: -640, flare: 18 }); const B = tAt(-636); cord(list(80, v => torso(B, v * 2 * PI, 30)).slice(0, -1), t, 2.4, true) })
      hood(c, cloth('accent'), t); sleeves(c, { off: 9, fat: 1.12, wide: 5 }); cuffs(t, 0.95, 2.2, 15, 1.12)
      cord(list(70, y => chest(18, mix(-44, -634, y), 13.5 + 18 * down(-330, -480, mix(-44, -634, y)))), t, 2); every(-110, -560, 90, y => button(4, y, cloth('accent'), { off: 14 + 18 * down(-330, -480, y), r: 8, holes: false }))
      for (const s of [-1, 1]) panel(q => [s * 58, mix(-400, -424, q)], q => [s * 122, mix(-400, -424, q)], c, 32)
      trousers(cloth('night'), { hip: 0.98, ankle: 0.78, to: TUCK }); shoe('boot', cloth('accent', { rough: 0.28 }), { sole: 'white', tall: 24 })
    },
    blazer() { // a blazer, shirt and tie
      const shirt = cloth('white'), c = cloth('main'), gap = y => mix(-7, 52, step(-230, 0, y) ** 0.9)
      body(shirt, { loose: 0.3, off: -3, to: -440 }); collar(shirt, cloth('white', { k: 0.86 }), -4)
      const tie = cloth('accent', { rough: 0.5 }), w = y => (y > -66 ? mix(11, 7, step(-46, -64, y)) : mix(8, 21, step(-66, -300, y)))
      panel(t => [-w(mix(-46, -330, t)), mix(-46, -330, t)], t => [w(mix(-46, -330, t)), mix(-46, -330, t)], tie, 2.5)
      shell(c, gap, { off: 7, to: -486, flare: 5, over: 1.5 }); facingStrip(gap, 2, -226, y => 6 + 40 * step(-232, -90, y) * (1 - 0.35 * step(-80, 0, y)), rib(0.86), 9, { edge: rib(0.6) }); nape(rib(0.86), 68, 18)
      sleeves(c, { off: 5, fat: 1.05 }); for (const y of [-262, -330]) button(-3, y, metal(), { off: 11, r: 6.4 }); patch(56, 116, -356, -378, c, 13, rib(0.6)); badge(76, -134, 10, 11, cloth('accent'), metal(0.8))
      trousers(cloth('main', { k: 0.8 }), { hip: 1, ankle: 0.98 }); shoe('sneaker', cloth('brown', { rough: 0.4 }), { sole: 'ink', lace: 'ink' })
    },
    trench() { // a belted trench coat
      const c = cloth('main'), dark = rib(0.66), knit = cloth('accent', { bump: 'knit', deep: 2 }), gap = (y, s) => mix(-46, 44, step(-190, 0, y)) + (s > 0 ? 0 : 1)
      body(knit, { off: -2, loose: 0.4, to: -440 }); band(knit, { w: 57, d: 57, y: 24, dip: 6, h: 30, fat: 4 })
      on('skirt', () => { shell(c, gap, { off: 11, over: 3, to: -820, flare: 16, edge: dark, r: 1.6 }) }); facingStrip(gap, 2, -186, y => 10 + 44 * step(-196, -80, y), c, 14, { edge: dark }); nape(c, 72, 22)
      belt(-268, 32, rib(0.82), 20); buckle(-284, 25); for (const y of [-140, -212, -350, -430]) for (const s of [-1, 1]) button(s * 44, y, cloth('brown'), { off: 15 + 16 * down(-330, -480, y), r: 7 })
      sleeves(c, { off: 8, fat: 1.1 }); armband(rib(0.82), 0.84, 0.89, 11, 1.1)
      for (const s of [-1, 1]) sheet(20, 8, (t, u) => { const q = side.getPoint(tAt(-14 - 14 * t)); return [s * min(q.x + 4, mix(66, 116, t)), mix(2, -20, t) + 9, mix(-24, 10, u) - 6] }, rib(0.82))
      patch(60, 124, -420, -446, c, 30, dark); trousers(cloth('night'), { hip: 0.98, ankle: 0.8, to: TUCK }); shoe('boot', cloth('brown', { rough: 0.5 }), { sole: 'ink', lace: 'sand', tall: 26 })
    },
    skirt() { // a roll neck tucked into a long pleated skirt
      const knit = cloth('accent', { bump: 'knit', deep: 2 })
      body(knit, { off: 0, from: 8, to: -350 }); band(knit, { w: 57, d: 57, y: 22, dip: 6, h: 32, fat: 4.5, ribs: 50 }); sleeves(knit, { off: 5, fat: 1.08, cuff: cloth('accent', { k: 0.86 }) })
      skirt(cloth('main', { mark: 'plaid', markRole: 'ink' }), { from: -312, to: -1010, flare: 40, pleats: 16, deep: 6 }); belt(-306, 26, cloth('brown', { rough: 0.5 }), 6); buckle(-319, 10, 28, 22)
      tights(cloth('char'), true); shoe('boot', cloth('brown', { rough: 0.5 }), { sole: 'ink', lace: 'sand', tall: 26 })
    },
    jersey() { // a team shirt and shorts over leggings
      const c = cloth('main', { rough: 0.6 }), w = cloth('accent')
      body(c, { off: 5, from: 4, to: -470, flare: 3 }); sleeves(c, { off: 11, fat: 1.12, wide: 8, to: 0.46 }); cuffs(w, 0.44, 3, 18, 1.12)
      band(w, { h: 9, fat: 3.2 }) // and a band across the chest
      { const A = tAt(-200), B = tAt(-262); sheet(10, 104, (u, v) => torso(mix(A, B, u), turn(v), 6.2), w) }
      { const pts = [[-26, -110], [26, -110], [-2, -184]]; for (let i = 1; i < pts.length; i++) cord(list(12, t => chest(mix(pts[i - 1][0], pts[i][0], t), mix(pts[i - 1][1], pts[i][1], t), 6)), w, 5.5) } // a 7
      tights(cloth('char')); shorts(cloth('accent', { rough: 0.6 }), { to: 0.5, wide: 1.2, trim: c }); shoe('sneaker', c, { sole: 'white', lace: 'white' })
    },
    braces() { // rolled shirt, braces and a bow tie
      const c = cloth('accent', { mark: 'stripes', markRole: 'white' }), dark = cloth('brown', { rough: 0.5 })
      body(c, { loose: 0.8, off: 0, to: -350 }); collar(cloth('white'), cloth('white', { k: 0.84 })); sleeves(c, { off: 5, fat: 1.06, to: 0.58 }); armband(cloth('white'), 0.5, 0.59, 9, 1.06)
      cord(list(40, t => chest(6, mix(-54, -330, t), 1)), cloth('white', { k: 0.8 }), 1); every(-90, -300, 56, y => button(0, y, cloth('white'), { off: 1.5, r: 4.6 }))
      kit.strap(dark, { x0: 62, x1: 78, w: 9, y: -318, off: 5, edge: dark }); for (const s of [-1, 1]) inside(chest(s * 62, -300, 8), facing(s * 62, -300), () => solid(new RoundedBoxGeometry(22, 15, 4, 2, 1.5), metal()))
      const [, , z] = chest(0, -50, 8); for (const s of [-1, 1]) solid(new T.ConeGeometry(15, 32, 20).scale(1, 1, 0.45).rotateZ(s * PI / 2), rib(0.9), [s * 15, -48, z + 8]); solid(new T.SphereGeometry(7, 14, 10), rib(0.75), [0, -48, z + 11])
      trousers(cloth('main'), { hip: 1.02, ankle: 0.98, waist: -312, seat: 3, belt: cloth('main', { k: 0.8 }) }); shoe('sneaker', cloth('brown', { rough: 0.4 }), { sole: 'sand', lace: 'white' })
    },
    bomber() { // a satin bomber with a patch
      tee('white'); const c = cloth('main', { rough: 0.34 }), gap = y => mix(16, 38, step(-160, 4, y))
      padded(2.5, () => { shell(c, gap, { off: 12, to: -424, edge: rib(0.6), r: 2.2 }); sleeves(c, { off: 10, fat: 1.12, cuff: rib(0.66) }) }); hem(rib(0.66), -420, 40, 11)
      sheet(14, 300, (u, v) => { const a = mix(0.5, 2 * PI - 0.5, v), k = u * PI, f = front(a); return [(66 + 9 * f + 7 * u + 5 * sin(k) + 0.6 * cos(a * 70)) * sin(a), 24 - 22 * f - 22 * u + 5 * sin(k), (64 + 14 * f + 8 * u + 5 * sin(k)) * cos(a) - 8] }, rib(0.66), (u, v) => 0.88 + 0.12 * cos(mix(0.5, 2 * PI - 0.5, v) * 70))
      badge(72, -124, 16, 21, cloth('accent'), metal(0.8)); for (const s of [-1, 1]) cord([chest(s * 70, -308, 14), chest(s * 98, -376, 14)], cloth('accent'), 3); both('arm', s => { if (s > 0) sheet(4, 3, (u, v) => sleeve(s, mix(0.24, 0.34, u), mix(-0.4, 0.4, v), 14, 1.12), cloth('accent')) })
      inside([0, -150, -96 * width(-150) - 16], [0, PI, 0], () => { solid(new T.CylinderGeometry(58, 58, 2, 48).rotateX(PI / 2), cloth('accent')); star(50, rib(0.9), [0, 0, 1]) })
      trousers(cloth('char'), { hip: 1.04, ankle: 0.98, cuff: cloth('char', { k: 1.3 }) }); both('leg', s => { solid(new RoundedBoxGeometry(16, 88, 72, 3, 7), cloth('char', { k: 1.2 }), [s * (legOut(-640) + 5), -640, 2]) }); shoe('sneaker', cloth('white', { k: 0.97 }), { cap: 'main', lace: 'main' })
    },
    dress() { // a flowing dotted dress with a cardigan-weight wrap
      const c = cloth('main', { mark: 'dots', markRole: 'white' })
      body(c, { off: 1, from: 6, to: -330 }); band(cloth('accent'), { h: 9, fat: 3 }); sleeves(c, { off: 9, fat: 1.12, wide: 6, to: 0.6 }); cuffs(cloth('accent'), 0.585, 3, 16, 1.12)
      skirt(c, { from: -290, to: -1060, flare: 58, deep: 11, trim: cloth('accent') }); belt(-284, 24, cloth('accent'), 5); bow(-296, 8, cloth('accent'), 0.8); every(-70, -250, 56, y => button(0, y, cloth('accent'), { off: 3, r: 5 }))
      tights(cloth('char')); shoe('sneaker', cloth('accent', { rough: 0.5 }), { sole: 'white', lace: 'white' })
    },
    // ---- for the adventure ----
    lab() { // a professor's coat
      const c = cloth('white', { k: 0.98 }), dark = cloth('white', { k: 0.72 }), gap = y => mix(36, 50, step(-200, 0, y)) + 22 * down(-250, -480, y)
      body(cloth('main', { bump: 'knit', deep: 1.8 }), { off: -1, loose: 0.6, to: -446 }); collar(cloth('accent'), cloth('accent', { k: 0.8 }), -4)
      on('skirt', () => shell(c, gap, { off: 9, to: -800, flare: 14, edge: dark, r: 1.5 })); facingStrip(gap, 2, -230, y => 4 + 36 * step(-236, -90, y) * (1 - 0.3 * step(-80, 0, y)), c, 11.5, { edge: dark }); nape(c, 70, 18)
      sleeves(c, { off: 8, fat: 1.08, wide: 2 }); panel(t => [66, mix(-128, -196, t)], t => [116, mix(-128, -196, t)], c, 14); cord(list(10, u => chest(mix(66, 116, u), -128, 15)), dark, 1.4)
      for (const [x, m] of [[80, 'main'], [92, 'metal']]) cord([chest(x, -112, 16), chest(x, -150, 15)], cloth(m), 3)
      patch(84, 138, -410, -500, c, 26, dark); trousers(cloth('slate'), { hip: 1, ankle: 0.98 }); shoe('sneaker', cloth('brown', { rough: 0.5 }), { sole: 'ink', lace: 'ink' })
    },
    ranger() { // a field uniform with a neckerchief
      const c = cloth('main', { bump: 'denim', deep: 0.5 }), t = cloth('accent'), dark = rib(0.66)
      body(c, { off: 3, loose: 0.8, to: -446 }); collar(c, dark, 2); sleeves(c, { off: 6, fat: 1.08, to: 0.6 }); armband(rib(0.8), 0.52, 0.61, 9.5, 1.08); armband(t, 0.24, 0.31, 7.5, 1.08)
      cord(list(40, q => chest(8, mix(-60, -440, q), 4)), dark, 1.3); every(-96, -270, 58, y => button(0, y, metal(), { off: 4.5, r: 5 }))
      for (const s of [-1, 1]) { panel(q => [s * 36, mix(-112, -180, q)], q => [s * 92, mix(-112, -180, q)], c, 8); panel(q => [s * 34, mix(-108, -132, q)], q => [s * 94, mix(-108, -132, q)], rib(0.8), 11); button(s * 64, -124, metal(), { off: 12.5, r: 4.5, holes: false }) }
      band(t, { w: 68, d: 68, y: 10, dip: 16, h: 20, fat: 8 }); solid(new T.TorusGeometry(9, 4, 10, 24), metal(), chest(0, -46, 16)); for (const s of [-1, 1]) sheet(16, 6, (q, u) => chest(s * (3 + 16 * q) + mix(-1, 1, u) * mix(4, 13, q) * (1 - 0.5 * step(0.7, 1, q)), mix(-48, -104, q), 14 - 6 * q), t)
      belt(-318, 34, cloth('brown', { rough: 0.5 }), 7); buckle(-335, 11, 38, 30); for (const x of [-104, -72, 78, 110]) inside(chest(x, -350, 12), facing(x, -350), () => { solid(new RoundedBoxGeometry(28, 42, 20, 3, 5), cloth('brown', { k: 1.25 })); solid(new RoundedBoxGeometry(30, 16, 23, 3, 4), cloth('brown'), [0, 14, 0]) })
      const p = cloth('sand', { k: 0.8 }); trousers(p, { hip: 1.04, ankle: 0.8, to: TUCK }); both('leg', s => solid(new RoundedBoxGeometry(16, 90, 74, 3, 7), p, [s * (legOut(-640) + 5), -650, 2])); shoe('boot', cloth('brown', { rough: 0.6 }), { sole: 'ink', lace: 'accent', tall: 28 })
    },
    cloak() { // a traveler's cloak over a belted tunic
      const c = cloth('main'), t = cloth('accent', { bump: 'fleece', deep: 1.4 }), wool = cloth('main', { bump: 'fleece', deep: 1.8 })
      on('skirt', () => { body(t, { off: 3, to: -600, flare: 14 }); const B = tAt(-596); cord(list(80, v => torso(B, v * 2 * PI, 18)).slice(0, -1), cloth('metal', { rough: 0.6 }), 3, true) }); sleeves(t, { off: 5, fat: 1.08, cuff: cloth('brown', { rough: 0.6 }) }); band(cloth('white'), { h: 9, fat: 3 })
      belt(-296, 34, cloth('brown', { rough: 0.5 }), 8); buckle(-313, 12, 40, 32); inside(chest(-88, -350, 22), facing(-88, -350), () => solid(new RoundedBoxGeometry(56, 60, 30, 3, 9), cloth('brown', { k: 1.2 })))
      on('skirt', () => sheet(90, 90, (u, v) => { const a = mix(1.12, 2 * PI - 1.12, v), q = mix(tAt(2), tAt(-1060), u), y = side.getPoint(q).y; return torso(q, a, 14 + 40 * down(-60, -1060, y) + 7 * sin(a * 10) * down(-40, -500, y), 0) }, wool, (u, v) => 0.86 + 0.14 * sin(mix(1.12, 2 * PI - 1.12, v) * 10)))
      hood(wool, c, rib(0.7)); inside(chest(0, -66, 16), facing(0, -66), () => { solid(new T.CylinderGeometry(15, 15, 4, 36).rotateX(PI / 2), metal()); star(12, cloth('ink'), [0, 0, 2]) })
      trousers(cloth('char'), { hip: 0.98, ankle: 0.78, to: TUCK }); shoe('boot', cloth('brown', { rough: 0.6 }), { sole: 'ink', lace: 'sand', tall: 26 })
    },
    gym() { // a leader's jacket with a sash
      const c = cloth('main', { rough: 0.5 }), t = cloth('accent'), gap = () => 0.2
      body(cloth('char'), { off: -2, loose: 0.3, to: -440 }); shell(c, gap, { off: 6, to: -400, edge: t, r: 3 }); standCollar(c, 36, 65, 0.16); standCollar(t, 7, 69, 0.16)
      sleeves(c, { off: 5, fat: 1.06 }); armband(t, 0.86, 0.985, 8, 1.06); for (const s of [-1, 1]) sheet(20, 20, (u, v) => { const a = mix(-1.5, 1.5, v), q = mix(0.02, 0.16, u); return sleeve(s, q, a, 11 + 4 * sin(u * PI), 1.06) }, t)
      for (const y of [-90, -160, -230, -300]) for (const s of [-1, 1]) cord([chest(s * 6, y, 9), chest(s * 34, y + 8, 9), chest(s * 62, y + 8, 8)], metal(), 2.6)
      for (const k of [0, 14, 28]) belt(-338 - k, 15, k === 14 ? cloth('accent', { k: 0.86 }) : t, 10 + (k === 14 ? 1 : 0)); bow(-360, 14, t, 1.25)
      trousers(cloth('white', { k: 0.97 }), { hip: 1.08, ankle: 1.16 }); legStripe(t, 1.12, 0.1); shoe('sneaker', cloth('char'), { sole: 'accent', lace: 'accent' })
    },
    breeder() { // an apron over a rolled gingham shirt
      const shirt = cloth('accent', { mark: 'plaid', markRole: 'white' }), c = cloth('main', { bump: 'denim', deep: 0.6 }), dark = rib(0.7), half = y => mix(54, 108, step(-80, -250, y))
      body(shirt, { loose: 0.8, off: 0, to: -446 }); collar(shirt, cloth('accent', { k: 0.7 })); sleeves(shirt, { off: 5, fat: 1.06, to: 0.6 }); armband(shirt, 0.51, 0.61, 9, 1.06)
      panel(t => [-half(mix(-76, -300, t)), mix(-76, -300, t)], t => [half(mix(-76, -300, t)), mix(-76, -300, t)], c, 6); kit.strap(c, { x0: 46, x1: 74, w: 9, y: -84, off: 8, edge: dark })
      on('skirt', () => { const A = tAt(-286), B = tAt(-760); sheet(50, 60, (u, v) => torso(mix(A, B, u), mix(-1.75, 1.75, v), 7 + 14 * u + 3 * sin(v * 20) * u, 0.2), c); for (const v of [0, 1]) cord(list(40, u => torso(mix(A, B, u), mix(-1.75, 1.75, v), 7 + 14 * u, 0.2)), dark, 1.6) })
      belt(-284, 22, rib(0.8), 8); panel(q => [-78, mix(-380, -470, q)], q => [78, mix(-380, -470, q)], c, 21); cord(list(20, u => chest(mix(-78, 78, u), -380, 22)), dark, 1.8); cord([chest(0, -382, 22), chest(0, -466, 23)], dark, 1.2)
      inside(chest(0, -168, 8), facing(0, -168), () => { const m = cloth('accent'); solid(new T.SphereGeometry(15, 20, 12).scale(1.15, 0.9, 0.2), m, [0, -6, 0]); for (const x of [-19, -7, 7, 19]) solid(new T.SphereGeometry(6.4, 14, 10).scale(1, 1.25, 0.35), m, [x, 15 - abs(x) * 0.45, 0]) }) // a paw
      trousers(cloth('denim', { bump: 'denim', deep: 0.9 }), { hip: 1, ankle: 0.8, to: TUCK }); shoe('boot', cloth('moss', { rough: 0.4 }), { sole: 'sand', tall: 24 })
    },
    wizard() { // star-covered robes
      const c = cloth('main', { mark: 'stars' }), t = cloth('accent'), gap = y => mix(26, 46, step(-200, 0, y)) + 26 * down(-300, -900, y)
      body(cloth('ink'), { off: 0, from: 8, to: -330, loose: 0.5 }); band(cloth('ink'), { w: 56, d: 57, y: 22, dip: 5, h: 26, fat: 3 }); skirt(cloth('ink'), { from: -300, to: -1080, flare: 14, deep: 4 })
      on('skirt', () => { shell(c, gap, { off: 11, to: -1110, flare: 34 }); facingStrip(gap, 4, -1106, () => 16, t, 13, { flare: 34 }) }); nape(t, 71, 16)
      sleeves(c, { off: 8, fat: 1.12, wide: 24 }); cuffs(t, 0.975, 3.4, 33, 1.12); belt(-290, 26, t, 14); bow(-303, 16, t, 1)
      trousers(cloth('ink'), { hip: 0.9, ankle: 0.78, to: TUCK, seat: -14, waist: -360 }); shoe('boot', cloth('plum', { rough: 0.5 }), { sole: 'ink', lace: 'accent', tall: 24 })
    }
  }

  // a jacket collar lying open to both sides
  function collar2(c, edge) {
    for (const s of [-1, 1]) {
      const at = (t, u) => { const a = mix(PI, 0.62, t), f = front(a), k = u * PI; const w = mix(66, 100, u) + 6 * f, d = mix(64, 92, u) + 14 * f; return [s * (w * sin(a) + 4 * sin(k)), mix(26 - 24 * f, 2 - 46 * f, u) + 9 * sin(k), d * cos(a) - 8 + 9 * f * u] }
      sheet(50, 14, at, c, (t, u) => mix(0.88, 1, u)); cord(list(48, t => at(t, 1)), edge, 1.5); cord(list(16, u => at(1, u)), edge, 1.5)
    }
  }
  // a waistband that stops at the opening of a jacket
  function belt2(y, h, mat, gap, off) {
    const A = tAt(y), B = tAt(y - h)
    for (const s of [-1, 1]) sheet(8, 60, (u, v) => { const T0 = mix(A, B, u); return torso(T0, s * mix(angle(gap(y), y), PI, v), off + 1.5 * sin(u * PI), 0) }, mat)
  }
}
