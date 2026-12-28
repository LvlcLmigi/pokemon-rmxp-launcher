'use strict'
const test = require('node:test'), assert = require('node:assert/strict'), { sheetOf } = require('../src/ui/sheets')
// A blob that bobs and swings a tail, drawn into every frame of a sheet.
function sheet(c, r, fw, fh, n = c * r, solid) {
  const w = c * fw, h = r * fh, px = new Uint8ClampedArray(w * h * 4)
  if (solid) for (let i = 0; i < w * h; i++) px.set([255, 255, 255, 255], i * 4)
  for (let k = 0; k < n; k++) for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const t = k / n * 6.28, dx = (x - fw * 0.5) / (fw * 0.33), dy = (y - fh * (0.6 + Math.sin(t) * 0.03)) / (fh * 0.3), tail = Math.hypot(x - fw * (0.8 + Math.cos(t) * 0.04), y - fh * 0.35) < fw * 0.09
    if (dx * dx + dy * dy < 1 || tail) px.set([200, 80, 60, 255], ((Math.floor(k / c) * fh + y) * w + k % c * fw + x) * 4)
  }
  return [px, w, h]
}
test('finds the frames of a sprite sheet', () => {
  for (const [c, r, fw, fh, n] of [[40, 1, 80, 80], [2, 1, 64, 64], [1, 12, 96, 96], [17, 1, 70, 94], [6, 5, 64, 64, 27], [4, 4, 96, 96]]) assert.deepEqual(sheetOf(...sheet(c, r, fw, fh, n)), { c, r, n: n || c * r }, `${c} by ${r}`)
  assert.deepEqual(sheetOf(...sheet(8, 1, 64, 64, 8, true)), { c: 8, r: 1, n: 8 })
})
test('leaves a single picture alone', () => {
  assert.equal(sheetOf(...sheet(1, 1, 192, 192)), null); assert.equal(sheetOf(...sheet(1, 1, 200, 100)), null); assert.equal(sheetOf(...sheet(1, 1, 90, 190)), null)
})
