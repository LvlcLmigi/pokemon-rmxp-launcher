'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
const M = require('../src/lib/marshal')
const D = require('../src/lib/gamedata')
const T = require('../src/lib/trade')
const dex = require('../src/lib/dex')
const fusion = require('../src/lib/fusion')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'trade-'))
execFileSync('ruby', [path.join(__dirname, 'make-trades.rb'), root])
test.after(() => fs.rmSync(root, { recursive: true, force: true }))
const file = g => path.join(root, g, 'Game.rxdata')
const side = async (g, box, slot) => ({ save: T.open(fs.readFileSync(file(g))), data: await D.load({ dir: path.join(root, g) }), title: `The ${g} game`, box, slot })

// Loads a save in real Ruby and prints what `code` asks for.
const ruby = (buf, code) => {
  const f = path.join(root, 'out.rxdata')
  fs.writeFileSync(f, buf)
  return JSON.parse(execFileSync('ruby', ['-rjson', '-e', `
    module GameData; class Species; end; end; class Pokemon; class Move; end; class Owner; end; end; class Player; class Pokedex; end; end
    class PokemonStorage; end; class PokemonBox; end; class PokeBattle_Trainer; end; class PokeBattle_Pokemon; end; class PBMove; end
    r = []; File.open(ARGV[0], 'rb') { |f| r << Marshal.load(f) until f.eof? }
    G = ->(o, *k) { k.reduce(o) { |x, y| y.is_a?(Integer) ? x[y] : x.instance_variable_get("@#{y}") } }
    P = ->(o, *k) { k.map { |y| v = G[o, y]; v.is_a?(Symbol) ? ":#{v}" : v } }
    s = r[0]; pl = s.is_a?(Hash) ? s[:player] : s
    puts JSON.generate(${code})`, f], { encoding: 'utf8' }))
}

test('files are written back exactly as they were', () => {
  for (const g of ['new', 'old', 'fusion']) { const b = fs.readFileSync(file(g)); assert.ok(M.writeAll(M.parseAll(b)).equals(b)) }
})

test('growth curves meet their known totals', () => {
  for (const [g, n] of Object.entries({ Medium: 1000000, Erratic: 600000, Fluctuating: 1640000, Parabolic: 1059860, Fast: 800000, Slow: 1250000 })) {
    assert.equal(D.expAt(g, 100), n); for (let l = 1; l <= 100; l++) assert.equal(D.levelAt(g, D.expAt(g, l)), l)
  }
})

test('trades between a newer and an older game, with a trade evolution each way', async () => {
  const a = await side('new', -1, 0), b = await side('old', -1, 0)
  const p = T.plan(a, b)
  assert.ok(p.go.ok && p.come.ok); assert.match(p.go.notes.join(), /Spark doesn't exist there/)
  const r = T.swap(a, b)
  assert.deepEqual([r.b.name, r.b.evolvedFrom, r.a.name], ['Forkcat', 'Spooncat', 'Pebblon'])
  // Forkcat at level 30, adamant: worked out by hand from its base stats
  const got = ruby(r.b.buf, `[P[G[pl, :party, 0], :species, :name, :exp, :personalID, :trainerID, :ot, :natureflag, :abilityflag, :ballused, :happiness, :obtainMode, :obtainText, :hp, :totalhp, :attack, :defense, :speed, :spatk, :spdef, :iv, :ev, :item], G[pl, :party, 0, :moves].map { |m| P[m, :id, :pp, :ppup] }, G[pl, :seen], G[pl, :owned], r.size, G[r[5], :boxes].size]`)
  const m = got[0]
  assert.deepEqual(m.slice(0, 2), [3, 'Zed']); assert.equal(D.levelAt('Parabolic', m[2]), 30)
  assert.deepEqual(m.slice(3, 12), [4000000001, 3000000123, 'Marína', 3, 1, 1, 90, 2, 'The new game'])
  const st = (base, iv, ev, k = 1) => Math.floor((Math.floor((2 * base + iv + Math.floor(ev / 4)) * 30 / 100) + 5) * k)
  assert.deepEqual(m.slice(12, 19), [82, 82, st(50, 30, 252, 1.1), st(45, 29, 0), st(120, 26, 252), st(135, 28, 0, 0.9), st(95, 27, 0)])
  assert.deepEqual(m.slice(19), [[31, 30, 29, 26, 28, 27], [4, 252, 0, 252, 0, 0], 0])
  assert.deepEqual(got[1], [[2, 3, 1], [0, 0, 0], [0, 0, 0], [0, 0, 0]])
  assert.deepEqual(got[2], [null, null, true, true, null, null, null]); assert.deepEqual(got[3], got[2]); assert.equal(got[4], 6); assert.equal(got[5], 2)

  const back = ruby(r.a.buf, `[P[G[pl, :party, 0], :species, :level, :exp, :name, :nature, :poke_ball, :shiny, :gender, :markings, :obtain_method, :ability, :first_moves], G[pl, :party, 0, :iv].to_a, P[G[pl, :party, 0, :owner], :id, :name, :gender], G[pl, :party, 0, :moves].map { |x| P[x, :id, :pp] }, G[pl, :pokedex, :owned].keys, G[s[:follower], :name], G[pl, :party].size]`)
  assert.deepEqual(back[0], [':PEBBLON', 20, 9000, null, ':BRAVE', ':POKEBALL', false, 1, [], 2, null, ['TACKLE']])
  assert.deepEqual(back[1], [['HP', 1], ['ATTACK', 2], ['DEFENSE', 3], ['SPECIAL_ATTACK', 5], ['SPECIAL_DEFENSE', 6], ['SPEED', 4]])
  assert.deepEqual(back.slice(2), [[500, 'Red', 0], [[':TACKLE', 20]], ['SPOONCAT', 'PEBBLON'], 'Zed', 3])
})

test('uses up the item that a trade evolution needs, and keeps other fields sound', async () => {
  const r = T.swap(await side('new', -1, 1), await side('old', -1, 1))
  assert.equal(r.b.name, 'Ironlon')
  assert.deepEqual(ruby(r.b.buf, 'P[G[pl, :party, 1], :species, :item, :name]'), [5, 0, 'Ironlon'])
  assert.deepEqual(ruby(r.a.buf, 'P[G[pl, :party, 1], :species, :totalhp, :level, :item, :gender]'), [':HUSKLET', 1, 50, null, 2])
})

test('fusions go only to a game with both halves', async () => {
  const f = await side('fusion', -1, 0), n = await side('new', 0, 0)
  assert.match(T.plan(f, n).go.reason, /doesn't exist in The new game/)
  const plainOne = await side('fusion', -1, 1)
  const r = T.swap(plainOne, n)
  assert.deepEqual(ruby(r.b.buf, 'P[G[s[:storage_system], :boxes, 0, :pokemon, 0], :species, :level]'), [':SPROUTLE', 12])
  assert.deepEqual(ruby(r.a.buf, '[P[G[pl, :party, 1], :species, :sprite_scale, :hat], G[pl, :pokedex, :owned_standard]]'), [[':HUSKLET', null, null], [null, true, null, null, null, null, null]])

  // Two copies of the fusion game trading a fusion
  const f2 = await side('fusion', -1, 1)
  const q = T.swap(f, f2)
  assert.deepEqual(ruby(q.b.buf, '[P[G[pl, :party, 1], :species, :hat, :totalhp, :gender], G[pl, :pokedex, :owned_fusion, 5], G[pl, :party, 1].instance_variables.include?(:@species_data)]'),
    [[':B3H5', 4, Math.floor((2 * (Math.floor(80 / 3) + 11) + 31 + 1) * 40 / 100) + 50, 2], [null, null, null, true, null, null, null], false])
})

test('says why something cannot be traded', async () => {
  const a = await side('new', -1, 0), b = await side('old', -1, 0)
  a.data = { ...a.data, species: new Map(a.data.species) }; b.data = { ...b.data, species: new Map(b.data.species) }
  b.data.species.delete('SPOONCAT')
  assert.throws(() => T.swap(a, b), /Spooncat doesn't exist in The old game/)
  assert.throws(() => T.open(fs.readFileSync(file('new')).subarray(0, 900)))
  const egg = T.view((await side('new', -1, 0)).save, a.data).party[2]
  assert.deepEqual([egg.name, egg.egg], ['Egg', true])
})

test('reads a fusion Pokedex and works out a fusion', async () => {
  const g = { dir: path.join(root, 'fusion') }
  const d = await dex.read(g, g.dir, path.join(root, 'keep'))
  assert.equal(d.fusion.max, 6)
  const f = await fusion.make(g, 5, 2)
  assert.deepEqual([f.key, f.name, f.base.HP, f.base.ATTACK], ['B2H5', 'Spoonlon', 26 + 25, 56 + 11])
})

test('finds EBDX sprites, and folders with their own layout', async () => {
  const dir = path.join(root, 'ebdx'), pic = Buffer.from('89504e470d0a1a0a', 'hex')
  fs.cpSync(path.join(root, 'new'), dir, { recursive: true })
  const add = f => { fs.mkdirSync(path.dirname(path.join(dir, 'Graphics', f)), { recursive: true }); fs.writeFileSync(path.join(dir, 'Graphics', f), pic) }
  for (const f of ['Front/001', 'Front/Female/001', 'Front/002_1', 'FrontShiny/001', 'Back/SPROUTLE', 'BackShiny/001']) add(`EBDX/Battlers/${f}.png`)
  add('Pokemon/Front/SPROUTLE.png')
  const e = (await dex.read({ dir }, null, root)).entries
  assert.deepEqual(e[0].pics.map(p => p.label), ['Front, EBDX', 'Front', 'Front, female, EBDX', 'Front, shiny, EBDX', 'Back, EBDX', 'Back, shiny, EBDX'])
  assert.equal(e[0].main, 0); assert.equal(e[1].pics[0].label, 'Front, form 1, EBDX')
  fs.rmSync(path.join(dir, 'Graphics'), { recursive: true })
  for (let i = 1; i < 7; i++) { add(`Monsters/Sprites Front/00${i}.png`); add(`Items/00${i}.png`) }
  const o = (await dex.read({ dir }, null, root)).entries
  assert.deepEqual(o[2].pics.map(p => p.rel), ['Monsters/Sprites Front/003.png'])
})

test('data files that a game scrambles with its own key are read', async () => {
  const dir = path.join(root, 'scrambled'), key = [0x11, 0x22, 0x33, 7, 250]
  fs.cpSync(path.join(root, 'new'), dir, { recursive: true })
  fs.mkdirSync(path.join(dir, 'Data/Scripts'), { recursive: true })
  for (let i = 0; i < 22; i++) fs.writeFileSync(path.join(dir, `Data/Scripts/${i}.rb`), i ? '# nothing' : `module Encryption\n  ENCRYPTION_KEY = [0x11, 0x22, 0x33,\n    7, 0xFA]\nend\n`)
  for (const f of ['species', 'items', 'moves', 'abilities']) { const p = path.join(dir, `Data/${f}.dat`); fs.writeFileSync(p, fs.readFileSync(p).map((b, i) => b ^ key[i % 5])) }
  const d = await D.load({ dir })
  assert.equal(d.species.get('SPOONCAT').name, 'Spooncat'); assert.ok(d.items.has('IRONCOAT'))
})

test('a Pokemon from another computer arrives like one from this computer', async () => {
  const a = await side('new', -1, 0), b = await side('old', -1, 0)
  const wa = JSON.parse(JSON.stringify(T.describe(a))), wb = JSON.parse(JSON.stringify(T.describe(b)))
  assert.ok(T.judge(a, wb).ok); assert.match(T.judge(b, wa).notes.join(), /Spark doesn't exist there/)
  const near = T.swap(await side('new', -1, 0), await side('old', -1, 0)), farA = T.receive(a, wb), farB = T.receive(b, wa)
  assert.deepEqual([farA.name, farB.name, farB.evolvedFrom], [near.a.name, near.b.name, near.b.evolvedFrom])
  const look = 'P[G[pl, :party, 0], :species, :name, :exp, :personalID, :ot, :natureflag, :obtainText, :totalhp, :attack, :iv, :ev]'
  assert.deepEqual(ruby(farB.buf, look), ruby(near.b.buf, look))
  const f = await side('fusion', -1, 0), wf = JSON.parse(JSON.stringify(T.describe(f)))
  assert.match(T.judge(await side('new', 0, 0), wf).reason, /doesn't exist/)
  assert.equal(T.receive(await side('fusion', -1, 1), wf).species, 'B3H5')
})

test('what another computer sends is checked, not trusted', async () => {
  const good = JSON.parse(JSON.stringify(T.describe(await side('old', -1, 0))))
  for (const w of [null, 5, [], {}, { ...good, id: '../x' }, { ...good, id: { a: 1 } }, { ...good, level: 101 }, { ...good, level: '5' }, { ...good, growth: 'constructor' }, { ...good, kind: '__proto__' }, { ...good, halves: ['A', 'B'] }, { ...good, name: '\\<>' }])
    assert.throws(() => T.accept(w), /could not be read/)
  const m = T.accept({ ...good, iv: { HP: 999, ATTACK: 31 }, ev: { HP: 252, ATTACK: 252, SPEED: 252 }, nature: 'GODLY', nickname: '\\me[x]<b>Bad\u0000'.padEnd(500, 'x'), pid: 2 ** 40, item: 'A B', moves: Array(90).fill({ id: 'TACKLE', pp: 1e9, up: 50 }), steps: 7, extra: 'no' }).m
  assert.deepEqual([m.iv.HP, m.iv.ATTACK, m.ev.HP, m.nature, m.pid, m.item, m.moves.length, m.moves[0].pp, m.moves[0].up, m.steps, m.extra], [0, 31, 0, 'HARDY', 0, null, 4, 0, 0, 0, undefined])
  assert.equal(m.nickname.length, 16); assert.doesNotMatch(m.nickname, /[\\<>\0]/)
})
