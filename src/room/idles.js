// Gestures use normalized time. Head, spine and foot offsets are additive.
// Arm targets are blended separately by the pose solver in sol.js.
const { sin, PI } = Math
function ramp(x) {
  const t = Math.max(0, Math.min(1, x))
  return t * t * t * (10 + t * (6 * t - 15))
}
const beat = (t, a, b, c, d) => ramp((t - a) / (b - a)) * ramp((d - t) / (d - c))
const clip = (ms, mood, sample) => ({ ms, mood, at(t) {
  const k = beat(t, 0, .26, .71, 1)
  return { k, ...sample(t, k) }
} })
const hand = (to, twist, side = 1) => ({ to, pole: [side, -.85, .05], twist, hand: [0, 0, side * .16] })

export const idles = {
  nod: clip(2850, 'fun', (t, k) => {
    const bob = beat(t,.12,.28,.32,.49) + .6 * beat(t,.46,.60,.62,.84)
    return { head:[.18 * bob - .05 * k, 0, -.04 * k], back:.025 * bob }
  }),
  search: clip(6100, '', (t, k) => ({
    head:[-.06*k, k*(.44 - .86*ramp((t-.36)/.25)), .05*k],
    rock:k * sin(t*2*PI), up:.22*k
  })),
  bow: clip(3600, 'blink', (t, k) => {
    const dip = beat(t,.1,.39,.54,.9)
    return { head:[.17*dip,0,.025*k], back:.18*dip, sink:.021*dip,
      L_UpperArm:[-.07,.09,1.32], R_UpperArm:[-.07,-.09,-1.32] }
  }),
  listen: clip(4300, '', (t, k) => ({
    head:[-.06*k, -.27*k, .16*k], up:.18*k, open:k,
    reach:{ R:hand([.16,1.39,-.06],1.9) }, rock:-.65*k
  })),
  heart: clip(4200, 'fun', (t, k) => ({
    reach:{ R:hand([.08,1.155,-.166],1.85) },
    head:[.105*k,.1*k,-.085*k], back:.035*k, open:k
  })),
  yawn: clip(4700, 'blink', (t, k) => ({
    reach:{ R:hand([.06,1.30,-.166],2.2) }, curl:.54*k,
    head:[-.13*k,0,-.07*k], back:-.045*k, mouth:.46*beat(t,.27,.44,.61,.77)
  })),
  tap: clip(3900, 'fun', (t, k) => ({
    toe:k*(.5-.5*Math.cos(t*PI*8)), rock:-.85*k, head:[.11*k, .15*k, .03*sin(t*PI*8)*k]
  })),
  shrug: clip(3200, 'wow', (t, k) => ({
    L_Shoulder:[0,0,-.21], R_Shoulder:[0,0,.21],
    L_UpperArm:[0,.1,1.14], R_UpperArm:[0,-.1,-1.14],
    L_LowerArm:[0,1.25,-.68], R_LowerArm:[0,-1.25,.68],
    head:[-.06*k,0,-.11*k], open:k
  })),
  balance: clip(5200, 'fun', (t, k) => {
    const s = k * sin(t*PI*2)
    return { rock:1.5*s, L_UpperArm:[.12,.14,.46-s*.23], R_UpperArm:[.12,-.14,-.46-s*.23],
      L_Hand:[0,0,.26], R_Hand:[0,0,-.26], head:[.08*k,-.2*s,-.095*s] }
  }),
  sky: clip(5400, '', (t, k) => ({
    head:[-.24*k, .27*sin(5*t)*k,.055*k], back:-.04*k, up:.55*k, tip:.42*k
  })),
  rhythm: clip(4800, 'fun', (t, k) => {
    const s = sin(6*PI*t), bounce = k*s*s
    return { rock:s*k, sink:.017*bounce, head:[.05*bounce,0,-.08*s*k],
      L_UpperArm:[0,.2,1.06], R_UpperArm:[0,-.2,-1.06],
      L_LowerArm:[0,1.09+.29*s,-.24], R_LowerArm:[0,-1.09+.29*s,.24], curl:.61*k }
  }),
  reach: clip(4900, 'blink', (t, k) => ({
    L_Shoulder:[0,0,-.2], L_UpperArm:[.13,.1,-1.04], L_LowerArm:[0,.3,-.59],
    R_UpperArm:[0,.2,-1.03], rock:.86*k, head:[-.09*k,.14*k,-.12*k], tip:.56*k
  }))
}

// A shuffled deck prevents clusters of the same gesture across cycle boundaries.
export function rotation(random = Math.random) {
  let deck = [], last = '', mode
  return setting => {
    if (setting !== mode || !deck.length) {
      mode = setting
      deck = mode === 'quiet' ? ['nod','search','heart','tap','sky','think','listen'] :
        [...Object.keys(idles), 'sway','think','stretch','wave','cheer']
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[deck[i], deck[j]] = [deck[j], deck[i]]
      }
      if (deck.at(-1) === last) deck.reverse()
    }
    last = deck.pop()
    return last
  }
}
