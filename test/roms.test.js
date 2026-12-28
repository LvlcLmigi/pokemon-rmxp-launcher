'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
const roms = require('../src/lib/roms')
const installer = require('../src/lib/install')
const { Library } = require('../src/lib/library')
const { Catalogue, find, prepare } = require('../src/lib/catalogue')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-roms-')), files = require('./make-roms')(path.join(root, 'roms'))
test.after(() => fs.rmSync(root, { recursive: true, force: true }))

test('knows each kind of ROM by its contents, not only its name', async () => {
  const found = await roms.scan(path.join(root, 'roms'))
  assert.deepEqual(found.map(f => [f.system, f.title]).sort(), [['gb', 'Pokemon Test Mono'], ['gba', 'Pokemon Test Advance'], ['gbc', 'Pokemon Test Color'], ['n64', 'Pokemon Test Console'], ['nds', 'Pokemon Test Dual']])
  assert.equal(found.find(f => f.system === 'gba').romCode, 'ZTSE')
  const odd = path.join(root, 'odd'); fs.mkdirSync(odd)
  for (const n of ['linux.iso', 'text.gba', 'other.n64', 'x.3ds']) fs.writeFileSync(path.join(odd, n), Buffer.alloc(70000, 7))
  assert.deepEqual(await roms.scan(odd), [])
  const n64 = Buffer.alloc(8192); n64.writeUInt32BE(0x80371240); n64.write('POKEMON STADIUM     ', 0x20); n64.swap16(); fs.writeFileSync(path.join(odd, 'Pokemon Stadium (USA).v64'), n64)
  const gc = Buffer.alloc(8192); gc.write('GXXE01'); gc.writeUInt32BE(0xc2339f3d, 0x1c); fs.writeFileSync(path.join(odd, 'xd.iso'), gc)
  assert.deepEqual((await roms.scan(odd)).map(f => [f.system, f.romTitle || f.romCode]).sort(), [['gc', 'GXXE01'], ['n64', 'POKEMON STADIUM']])
})

test('cleans up file names', () => {
  const t = n => roms.cleanTitle(n)
  assert.equal(t('1986 - Pokemon - Emerald Version (USA, Europe) [!].gba'), 'Pokemon Emerald Version')
  assert.equal(t('Pokemon_Unbound_v2.1.gba'), 'Pokemon Unbound v2.1'); assert.equal(t('(USA).gba'), '(USA)')
})

test('several ROMs in one folder are separate games, and each moves by itself', async () => {
  const lib = new Library(path.join(root, 'data'))
  for (const f of files) assert.ok(lib.add(await roms.inspect(f)))
  assert.equal(lib.add(await roms.inspect(files[0])), null); assert.equal(lib.data.games.length, 5)
  const r = await installer.moveFile(files[0], 'Pokemon Test Mono', path.join(root, 'library'), {})
  assert.ok(fs.existsSync(r.file) && !fs.existsSync(files[0]) && fs.existsSync(files[1])); assert.equal(r.kept, null)
  const zip = path.join(root, 'one.zip'); execFileSync(installer.sevenZip(), ['a', zip, files[2]], { stdio: 'ignore' })
  const [got] = await installer.unpack(zip, path.join(root, 'library'), {})
  assert.equal(got.system, 'gba'); assert.equal(path.basename(got.dir), 'Pokemon Test Advance')
})

test('keeps cartridge saves, and refuses names that lead elsewhere', async () => {
  const dir = path.join(root, 'saves')
  await roms.writeSaves(dir, [{ ext: 'main', data: Buffer.from('abc') }, { ext: 'rtc', data: Buffer.from('1') }])
  assert.deepEqual((await roms.readSaves(dir)).map(s => [s.ext, s.data.toString()]).sort(), [['main', 'abc'], ['rtc', '1']])
  await assert.rejects(roms.writeSaves(dir, [{ ext: '../x', data: Buffer.from('1') }])); await assert.rejects(roms.writeSaves(dir, [{ ext: 'main', data: Buffer.alloc(0) }]))
})

test('takes saves from other emulators', () => {
  const eep = roms.foreign('n64', 'eep', Buffer.from('EEPROM')), fla = roms.foreign('n64', 'fla', Buffer.alloc(0x20000, 5))
  assert.equal(eep.length, 0x48800); assert.equal(eep.toString('latin1', 0, 6), 'EEPROM'); assert.equal(fla[0x28800], 5); assert.equal(fla[0x287ff], 0)
  assert.throws(() => roms.foreign('n64', 'sav', Buffer.alloc(99)))
  assert.equal(roms.foreign('nds', 'dsv', Buffer.concat([Buffer.from('SAVE'), Buffer.from('|<--Snip above here to create a raw sav')])).toString(), 'SAVE')
})

test('serves only the emulator, its cores and the ROM being played', () => {
  const s = p => roms.serve(p, id => (id === 'abc' ? 'THE ROM' : null))
  assert.equal(s('/rom/abc/game.gba'), 'THE ROM'); assert.equal(s('/rom/zzz/game.gba'), null)
  for (const p of ['/index.html', '/player.js', '/data/emulator.css', '/data/src/emulator.js', '/data/compression/extractzip.js', ...['gambatte', 'mgba', 'melonds', 'mupen64plus_next', 'parallel_n64'].flatMap(c => [`/data/cores/${c}-wasm.data`, `/data/cores/${c}-legacy-wasm.data`, `/data/cores/reports/${c}.json`])]) assert.ok(fs.existsSync(s(p)), p)
  for (const p of ['/', '/data/src/%2e%2e/%2e%2e/package.json', '/data/src/..%2f..%2fx', '/../main.js', '/data/cores/..%2f..%2fx.json']) assert.equal(s(p), null, p)
})

test('finds a game in the catalogue under the names it is really given', async () => {
  const C = new Catalogue(path.join(root, 'none')), is = async (title, dir, more) => { const r = await C.find({ title, dir, exe: `${dir}/Game.exe`, ...more }); return r.hit ? r.hit.t : r.close.map(c => c.t) }
  const rom = (title, system, romCode) => is(title, '/roms', { system, romCode, exe: `/roms/${title}.x` })
  assert.equal(await is('Pokemon Infinite Fusion', '/g/InfiniteFusion_v6.6'), 'Pokémon Infinite Fusion')
  assert.equal(await is('Game', '/g/Pokemon Reborn 19.5 Windows'), 'Pokémon Reborn')
  assert.equal(await is('PokemonRejuvenation', '/g/new folder'), 'Pokémon Rejuvenation')
  assert.ok((await is('Pokemon Desolaton', '/g/stuff')).includes('Pokémon Desolation'), 'a misspelled name should be asked about')
  assert.equal(await rom('Pokemon Black Version 2', 'nds', 'IREO'), 'Pokémon Black 2'); assert.equal(await rom('Pokemon Black Version', 'nds', 'IRBO'), 'Pokémon Black')
  assert.equal(await rom('Pokemon Unbound', 'gba', 'BPRE'), 'Pokémon Unbound')
  assert.ok((await rom('Some Hack', 'gba', 'BPRE')).includes('Pokémon FireRed'), 'an unknown hack is a question, not an answer')
  assert.deepEqual(await is('Pokemon Emerald', '/g/x').then(r => [r].flat().includes('Pokémon Emerald')), false)
})

test('does not trust a game list that is broken', async () => {
  const dir = path.join(root, 'cat'), C = new Catalogue(dir), before = (await C.load()).length
  await assert.rejects(C.refresh(async () => '<html>')); assert.equal((await C.load()).length, before)
  C.at = 0; assert.equal(await C.refresh(async () => '{"v":1,"games":[{"t":"Pokemon Zed","u":"https://a.example/z"},{"t":"Bad","u":"file:///etc"}]}'), true)
  assert.deepEqual((await C.load()).map(e => e.g.t), ['Pokemon Zed', 'Pokemon Zed']); assert.equal(await C.refresh(async () => { throw new Error('too soon') }), false)
  assert.equal(find({ title: 'Zed', dir: '/z', exe: '/z/Game.exe' }, prepare([{ t: 'Pokemon Zed', u: 'https://a.example/z' }])).hit.t, 'Pokemon Zed')
})
