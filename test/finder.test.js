'use strict'
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path')
const dex = require('../src/lib/dex'), { look, names } = require('../src/lib/finder')
const LIST = [['BULBASAUR', 'Bulbasaur'], ['IVYSAUR', 'Ivysaur'], ['VENUSAUR', 'Venusaur'], ['MRMIME', 'Mr. Mime'], ['NIDORANfE', 'Nidoran♀'], ['HOOH', 'Ho-Oh']].map(([key, name], i) => ({ key, name, num: i + 1 }))

test('names a sprite however its file is called', () => {
  const N = names(LIST), say = f => { const h = look(f, N); return h && [h.key, h.kind, ...h.extra].join(' ') }
  assert.equal(say('Battlers/Front/001.png'), 'BULBASAUR Front')
  assert.equal(say('Battlers/001sb.png'), 'BULBASAUR Back shiny')
  assert.equal(say('Sprites/animated/back-shiny/mr-mime.png'), 'MRMIME Back shiny')
  assert.equal(say('Mons/002_Ivysaur_front.png'), 'IVYSAUR Front')
  assert.equal(say('Mons/Mr. Mime.png'), 'MRMIME ')
  assert.equal(say('Mons/ho-oh-shiny.gif'), 'HOOH  shiny')
  assert.equal(say('Pokemon Icons/iconVENUSAUR_1.png'), 'VENUSAUR Icon form 1')
  assert.equal(say('Mons/venusaur-mega.png'), 'VENUSAUR  mega')
  assert.equal(say('Characters/BULBASAUR.png'), null); assert.equal(say('Trainers/001.png'), null); assert.equal(say('Mons/oak.png'), null)
})

test('looks past the icons for the full sprites', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finder-')), png = (w, h) => { const b = Buffer.alloc(40); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b }
  const put = (f, d) => { const p = path.join(dir, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d) }
  put('PBS/pokemon.txt', LIST.map(s => `[${s.key}]\nName = ${s.name}`).join('\n'))
  for (const s of LIST) put(`Graphics/Pokemon/Icons/${s.key}.png`, png(128, 64))
  put('Graphics/Pokemon/Front/001.png', png(96, 96)) // only one is where it should be
  for (const s of LIST) { put(`Graphics/New Sprites/Animated/${s.name.replace(/[^\w]/g, '')}.png`, png(2400, 80)); put(`Graphics/New Sprites/Menu/${s.key}.png`, png(64, 64)) }
  const d = await dex.read({ dir }, null, path.join(dir, 'keep')), of = k => d.entries.find(e => e.key === k)
  assert.equal(of('BULBASAUR').pics[of('BULBASAUR').main].rel, 'Pokemon/Front/001.png')
  assert.equal(of('IVYSAUR').pics[of('IVYSAUR').main].rel, 'New Sprites/Animated/Ivysaur.png')
  assert.deepEqual(of('IVYSAUR').pics.map(p => p.label), ['Front', 'Icon'])
  fs.rmSync(dir, { recursive: true })
})
