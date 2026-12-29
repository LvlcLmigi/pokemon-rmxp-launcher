const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const src = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8')
const motions = import('data:text/javascript;base64,' + Buffer.from(src('room/idles.js')).toString('base64'))

test('Sol rotates through all gestures without adjacent repeats, including across cycles', async () => {
  const { rotation } = await motions
  const pick = rotation(() => .4)
  let last
  for (const [mode, count] of [['varied',17], ['varied',17], ['quiet',7], ['varied',17]]) {
    const seen = new Set()
    for (let i = 0; i < count; i++) {
      const name = pick(mode)
      assert.notEqual(name, last)
      seen.add(name)
      last = name
    }
    assert.equal(seen.size, count)
  }
})

test('new clips ease into and out of neutral with finite pose targets', async () => {
  const { idles } = await motions
  function valid(x) {
    if (typeof x === 'number') assert.ok(Number.isFinite(x))
    else Object.values(x).forEach(valid)
  }
  for (const clip of Object.values(idles)) {
    assert.equal(clip.at(0).k, 0)
    assert.equal(clip.at(1).k, 0)
    for (let i = 0; i <= 120; i++) valid(clip.at(i/120))
  }
})

test('outfit dyes and layered selections survive changing sets and returning', () => {
  const S = { settings: { trainer:{} } }
  const editor = vm.runInNewContext(src('ui/trainer.js') + '\n;({solChange, solLook, solOutfits, solOptions})', {
    S, addEventListener() {}
  })
  const wear = patch => { S.settings.trainer = editor.solChange(patch) }
  for (const outfit of Object.keys(editor.solOutfits)) {
    wear({outfit})
    wear({jacket:'#aa5511',lining:'#abc123'})
  }
  wear({outfit:'layers',top:'sundress',bottom:'shorts',outer:'cardi',cut:'curly',shoeDye:'#bbccee'})
  wear({outfit:'trail'})
  wear({jacket:'#ffeeaa'})
  wear({outfit:'layers'})
  const look = editor.solLook()
  assert.equal(look.jacket,'#aa5511')
  assert.equal(look.shoeDye,'#bbccee')
  assert.equal(look.top,'sundress')
  assert.equal(look.bottom,'shorts')
  assert.equal(look.cut,'curly')
  assert.ok(Object.keys(S.settings.trainer).length <= 104)
  assert.ok(Object.keys(S.settings.trainer).every(k=>k.length <= 14))
})
