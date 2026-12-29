// Sol's body types. Clothes are cut to these, and the arms and joints are set to match.
// chest, waist, hip and deep scale the figure; belly is extra depth in mm; shoulder moves the arms out in mm;
// spread lets the arms hang wider; height scales everything and head keeps the face from growing with it.
const { min, max, exp } = Math
const step = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const mix = (a, b, t) => a + (b - a) * t
const type = (name, o = {}) => ({ name, chest: 1, waist: 1, hip: 1, deep: 1, belly: 0, arm: 1, leg: 1, shoulder: 0, spread: 0, height: 1, head: 1, ...o })
export const BODIES = {
  classic: type('Classic'),
  slim: type('Slim', { chest: 0.92, waist: 0.86, hip: 0.89, deep: 0.88, arm: 0.86, leg: 0.85, shoulder: -6 }),
  athletic: type('Athletic', { chest: 1.14, waist: 0.98, hip: 0.98, deep: 1.04, arm: 1.16, leg: 1.05, shoulder: 15, spread: 0.05, height: 1.04, head: 0.97 }),
  broad: type('Broad', { chest: 1.25, waist: 1.18, hip: 1.1, deep: 1.14, arm: 1.27, leg: 1.12, shoulder: 28, spread: 0.07, height: 1.07, head: 0.95 }),
  soft: type('Soft', { chest: 1.1, waist: 1.18, hip: 1.14, deep: 1.1, belly: 14, arm: 1.16, leg: 1.13, shoulder: 9, spread: 0.1 }),
  round: type('Round', { chest: 1.2, waist: 1.38, hip: 1.28, deep: 1.2, belly: 36, arm: 1.3, leg: 1.24, shoulder: 19, spread: 0.2 }),
  tall: type('Tall', { chest: 0.98, waist: 0.93, hip: 0.95, deep: 0.94, arm: 0.94, leg: 0.93, shoulder: 0, height: 1.13, head: 0.89 }),
  short: type('Short', { chest: 1.03, waist: 1.06, hip: 1.05, deep: 1.03, arm: 1.05, leg: 1.06, shoulder: 3, spread: 0.02, height: 0.9, head: 1.07 })
}
// y is in millimetres below the neck. The neck itself stays as it is, so collars fit everyone.
export function width(b, y) {
  const k = y > -290 ? mix(b.chest, b.waist, step(-110, -290, y)) : mix(b.waist, b.hip, step(-290, -430, y))
  return mix(1, k, step(2, -30, y))
}
export function depth(b, y, f, k) {
  const d = mix(1, b.deep, step(2, -60, y)), low = y < -310 ? mix(1, 0.45, step(-310, -520, y)) : exp(-(((y + 310) / 120) ** 2))
  return [f * d + b.belly * low, k * d - b.belly * 0.2 * low]
}
export const thick = (b, y) => mix(b.leg, 1 + (b.leg - 1) * 0.35, step(-560, -1180, y))
