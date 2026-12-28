'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
const R = require('../src/lib/romsaves'), K = require('./make-saves'), T = require('../src/lib/trade'), D = require('../src/lib/gamedata'), M = require('../src/lib/marshal'), roms = require('../src/lib/roms'), awards = require('../src/lib/awards')
const skip = !R.program() && !process.env.CI && 'romsaves is not built'

const mon = (id, o = {}) => ({ id, name: id, level: 30, form: 0, exp: 0, growth: 'Parabolic', pid: 12345, gender: 0, shiny: false, egg: false, steps: 0, ot: { id: 0x12345678, name: 'Red', gender: 0, language: 2 }, nature: 'MODEST', ability: 0, moves: [{ id: 'TACKLE', name: 'Tackle', pp: 5, up: 1 }, { id: 'FAINTATTACK', name: 'Faint Attack' }], iv: { HP: 31, ATTACK: 20, DEFENSE: 10, SPECIAL_ATTACK: 31, SPECIAL_DEFENSE: 5, SPEED: 30 }, ev: { HP: 4, SPEED: 252, SPECIAL_ATTACK: 252 }, item: null, ball: 'ULTRABALL', ...o })
const START = { RD: null, C: null, R: K.gba('RS'), E: K.gba('E'), FR: K.gba('FRLG'), D: K.nds('DP'), Pt: K.nds('Pt'), HG: K.nds('HGSS'), W: null, B2: null, X: null, OR: null, SN: null, US: null }
const saves = {}
const make = async g => (saves[g] ||= await R.blank({ game: g, save: START[g]?.toString('base64'), party: [mon('KADABRA', { nickname: 'Bendy' }), mon('PIKACHU', { shiny: true, item: 'LEFTOVERS' })], box: [mon('NIDORANfE', { gender: 1 }), mon('MRMIME', { moves: [] })] }))
const at = (buf, slot = 0, box = -1) => ({ buf, box, slot, title: 'Test' })

test('saves of every generation are read: party, boxes and Pokédex', { skip }, async () => {
  await Promise.all(Object.keys(START).map(async g => {
    const v = await R.view(await make(g))
    assert.deepEqual(v.party.map(m => m.species), ['KADABRA', 'PIKACHU'], g); assert.equal(v.party[0].nickname, 'Bendy'); assert.equal(v.party[1].shiny, true, g)
    assert.deepEqual(v.boxes[0].mons.map(m => m.species), ['NIDORANfE', 'MRMIME']); assert.ok(v.owned.includes('PIKACHU') && v.owned.includes('MRMIME') && !v.seen.includes('MEW'), g)
    assert.ok(v.entries.length >= 151); assert.equal(v.facts.party, 2)
  }))
})

test('Pokémon cross between generations, and Kadabra evolves on the way', { skip }, async () => {
  const pairs = [['RD', 'C'], ['C', 'RD'], ['RD', 'E'], ['E', 'FR'], ['R', 'Pt'], ['FR', 'RD'], ['D', 'HG'], ['HG', 'B2'], ['W', 'E'], ['B2', 'X'], ['OR', 'D'], ['X', 'US'], ['US', 'C'], ['SN', 'OR']]
  await Promise.all(pairs.map(async ([a, b]) => {
    const w = await R.describe(at(await make(a))), j = await R.judge(at(await make(b), 1), w), what = `${a} to ${b}`
    assert.equal(j.ok, true, `${what}: ${j.reason}`)
    const r = await R.receive(at(await make(b), 1), w), v = await R.view(r.buf), x = await R.describe(at(r.buf, 1))
    assert.equal(r.buf.length, (await make(b)).length); assert.deepEqual([r.species, r.evolvedFrom], ['ALAKAZAM', 'Kadabra'], what)
    assert.deepEqual([x.level, x.nickname, x.ot.name, x.gender, x.shiny], [30, 'Bendy', 'Red', 0, false], what)
    assert.equal(v.party[0].species, 'KADABRA'); assert.ok(v.owned.includes('ALAKAZAM'), what)
    if (!['RD', 'C'].includes(a) && !['RD', 'C'].includes(b)) assert.deepEqual([x.nature, x.iv, x.ev.SPEED], [w.nature, w.iv, 252], what)
  }))
})

test('what cannot live in a game is refused with a reason', { skip }, async () => {
  const no = async (g, m, why) => { const j = await R.judge(at(await make(g)), m); assert.equal(j.ok, false); assert.match(j.reason, why) }
  await no('RD', mon('LUCARIO', { name: 'Lucario' }), /Lucario doesn't exist/); await no('E', mon('B3H5', { name: 'Fusion' }), /doesn't exist/); await no('RD', mon('PIKACHU', { egg: true }), /Eggs/)
  await no('E', mon('MEOWTH', { form: 1 }), /form/)
  const j = await R.judge(at(await make('RD')), mon('PIKACHU', { item: 'ORANBERRY', itemName: 'Oran Berry', moves: [{ id: 'AURASPHERE', name: 'Aura Sphere' }] }))
  assert.equal(j.ok, true); assert.match(j.notes.join(), /Oran Berry.*Aura Sphere/)
  await assert.rejects(R.view(Buffer.alloc(131072, 255)), /no save yet/); await assert.rejects(R.view(Buffer.alloc(5000, 7)), /laid out/)
  const broken = Buffer.from(await make('Pt')); broken[0x90] ^= 255; await assert.rejects(R.view(broken), /add up|laid out/)
})

test('an RPG Maker game and a ROM trade with each other', { skip }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'romtrade-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  execFileSync('ruby', [path.join(__dirname, 'make-trades.rb'), root])
  const data = await D.load({ dir: path.join(root, 'new') })
  for (const id of ['KADABRA', 'PIKACHU']) data.species.set(id, { ...data.species.get('PEBBLON'), id, name: id[0] + id.slice(1).toLowerCase(), evos: [] })
  const side = { save: T.open(fs.readFileSync(path.join(root, 'new/Game.rxdata'))), data, title: 'Mine', box: -1, slot: 0 }
  T.spot(side.save, -1, 0).node.ivars['@species'] = M.make.sym('KADABRA')
  const e = at(await make('E'), 1), mine = T.clean(T.describe(side)), theirs = await R.describe(e)
  assert.equal((await R.judge(e, mine)).ok, true); assert.equal(T.judge(side, theirs).ok, true)
  const r = await R.receive(e, mine), x = await R.describe(at(r.buf, 1))
  assert.deepEqual([r.species, x.level, x.nickname, x.nature, x.ot.id, x.gender], ['ALAKAZAM', 30, 'Zed', 'ADAMANT', 3000000123, x.gender])
  const back = T.receive(side, theirs), got = T.read(T.spot(T.open(back.buf), -1, 0).node, data)
  assert.deepEqual([got.id, got.level, got.shiny, got.ot.name], ['PIKACHU', 30, true, 'Red'])
})

test('only official cartridges are touched', () => {
  const ok = g => { try { roms.official({ exe: '', ...g }); return true } catch { return false } }
  assert.ok(ok({ system: 'gba', romCode: 'BPEE' })); assert.ok(ok({ system: 'gbc', romTitle: 'PM_CRYSTAL' })); assert.ok(ok({ system: 'gb', romTitle: 'POKEMON RED' })); assert.ok(ok({ system: 'nds', romCode: 'CPUE' })); assert.ok(ok({ system: '3ds' }))
  assert.ok(!ok({ system: 'gba', romCode: 'ZTSE' })); assert.ok(!ok({ system: 'gbc', romTitle: 'PKPCRYSTAL' })); assert.ok(!ok({ system: 'n64' }))
})

test('ROM badges follow the save when it can be read', { skip }, async () => {
  const v = await R.view(await make('E')), entries = v.entries.map(e => ({ ...e, pics: [], main: 0 }))
  const l = await awards.read({ system: 'gba', title: 'E', sessions: 1 }, null, { entries, saves: [{ seen: v.seen, owned: v.owned }], facts: v.facts })
  assert.ok(l.some(a => a.glyph === 'gym') && l.some(a => a.id.startsWith('mon')) && !l.some(a => a.id === 'champion')); assert.equal(l.find(a => a.id === 'shiny').have, 1)
  assert.equal((await awards.read({ system: 'n64', title: 'S', sessions: 1 }, null, { entries: [], saves: [] })).length, 6)
})
