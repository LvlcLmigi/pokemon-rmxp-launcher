'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
const M = require('../src/lib/marshal')
const saves = require('../src/lib/saves')
const detect = require('../src/lib/detect')
const sprites = require('../src/lib/sprites')
const { match, norm } = require('../src/lib/scrape')
const { inside } = require('../src/lib/library')

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'shelf-'))
const maker = path.join(__dirname, 'make-games.rb')
execFileSync('ruby', [maker, root])
const roots = { appData: path.join(root, 'appdata'), savedGames: path.join(root, 'saved') }
const ruby = (file, code) => execFileSync('ruby', ['-e', `
  %w[Player Pokemon GameStats Game_Map PokemonMapFactory].each { |c| Object.const_set(c, Class.new) }
  class Tone; def self._load(s) new end; end
  s = Marshal.load(File.binread(ARGV[0])); pl = s[:player]; pt = pl.instance_variable_get(:@party)
  ${code}`, file], { encoding: 'utf8' })
test.after(() => fs.rmSync(root, { recursive: true, force: true }))

test('finds every Essentials game and sets others apart', async () => {
  const f = await detect.scan(path.join(root, 'games'))
  assert.deepEqual(f.filter(x => x.essentials).map(x => x.title).sort(), ['Pokemon Cinder Peak', 'Pokemon Moss Hollow', 'Pokémon Harbor Light'])
  assert.deepEqual(f.filter(x => !x.essentials).map(x => x.title), ['Knight Tale'])
  assert.equal(f.find(x => /Harbor/.test(x.title)).dataPathApp, null)
})

test('finds title pictures, including in a packed game', async () => {
  assert.match((await detect.titleArt(path.join(root, 'games/Harbor Light'))).path, /title\.png$/)
  const t = await detect.titleArt(path.join(root, 'games/Moss Hollow'))
  assert.equal(t.data.readUInt32BE(0), 0x89504e47)
  assert.equal(t.data.subarray(-8, -4).toString(), 'IEND')
})

test('reads a v19+ save', async () => {
  const g = await detect.inspect(path.join(root, 'games/Harbor Light'))
  const dir = await saves.locate(g, roots)
  const { info } = saves.read(fs.readFileSync(path.join(dir, 'Game.rxdata')))
  assert.equal(info.name, 'Marina'); assert.equal(info.money, 12450); assert.equal(info.badges, 3)
  assert.equal(info.seconds, 45296.5); assert.equal(await saves.mapName(g.dir, info.map), 'Gull Point')
  assert.deepEqual(info.party.map(p => [p.species, p.name, p.level, p.shiny]), [['MUDKIP', 'MUDDY', 18, false], ['EEVEE', null, 16, true], ['TORCHIC', 'Ember', 17, false]])
})

test('reads a v18 or earlier save', async () => {
  const g = await detect.inspect(path.join(root, 'games/old/Cinder Peak v1.2'))
  const { info } = saves.read(fs.readFileSync(path.join(await saves.locate(g, roots), 'Game.rxdata')))
  assert.equal(info.name, 'Red'); assert.equal(info.seconds, 3600); assert.equal(info.map, 7)
  assert.equal((await saves.speciesNames(g.dir))[info.party[0].species], 'Pikachu')
})

test('an edited save loads in real Ruby with everything else intact', () => {
  const src = path.join(roots.appData, 'Pokémon Harbor Light/Game.rxdata')
  const out = path.join(root, 'edited.rxdata')
  fs.writeFileSync(out, saves.edit(fs.readFileSync(src), { name: 'José', money: 999999, coins: 0, party: [{ index: 0, name: 'Bog', happiness: 255 }] }))
  const r = ruby(out, `iv = ->(o, k) { o.instance_variable_get(k) }
    puts [iv[pl, :@name], iv[pl, :@money], iv[pl, :@coins], iv[pt[0], :@name], iv[pt[0], :@happiness], iv[pt[1], :@pid], iv[pt[2], :@name],
      s[:big] == 2**70, s[:f], s[:sj].encoding, s[:again].equal?(iv[pt[0], :@name]), s[:tail][0].equal?(pt[0])].join('|')`)
  assert.equal(r.trim(), 'José|999999|0|Bog|255|4294967290|Ember|true|1.25|ISO-8859-1|true|true')
})

test('refuses bad edits and damaged files', () => {
  const b = fs.readFileSync(path.join(roots.appData, 'Pokémon Harbor Light/Game.rxdata'))
  assert.throws(() => saves.edit(b, { money: 1e7 }), /whole number/)
  assert.throws(() => saves.edit(b, { name: '' }), /1 to 12/)
  assert.throws(() => saves.edit(b, { party: [{ index: 1, name: 'X' }] }), /does not store/)
  assert.throws(() => saves.read(b.subarray(0, 60)))
  assert.throws(() => saves.read(Buffer.from('hello')), /not a Ruby save/)
})

test('integers survive a round trip through Ruby', () => {
  const vals = [0, 1, 122, 123, 255, 256, 65535, 65536, 999999, 2 ** 30 - 1, -1, -123, -124, -256, -257, -70000]
  const f = path.join(root, 'n')
  const one = Buffer.from([4, 8, 0x69, 0])
  for (const v of vals) {
    fs.writeFileSync(f, M.splice(one, [{ node: M.parseAll(one)[0], value: v }]))
    assert.equal(M.parseAll(fs.readFileSync(f))[0].v, v)
  }
  fs.writeFileSync(f, Buffer.concat(vals.map(v => M.splice(one, [{ node: M.parseAll(one)[0], value: v }]))))
  const got = execFileSync('ruby', ['-e', 'File.open(ARGV[0],"rb"){|f| a=[]; a << Marshal.load(f) until f.eof?; print a.join(",")}', f], { encoding: 'utf8' })
  assert.equal(got, vals.join(','))
})

test('swaps a sprite and puts the original back', async () => {
  const g = { dir: path.join(root, 'games/Harbor Light') }
  const keep = path.join(root, 'orig')
  const rel = 'Pokemon/Front/EEVEE.png'
  const before = fs.readFileSync(path.join(g.dir, 'Graphics', rel))
  const r = await sprites.replace(g, rel, path.join(g.dir, 'Graphics/Pokemon/Icons/MUDKIP.png'), keep)
  assert.equal(r.sameSize, false)
  assert.equal((await sprites.list(g, 'Pokemon/Front', keep)).find(s => s.name === 'EEVEE.png').changed, true)
  await sprites.restore(g, rel, keep)
  assert.deepEqual(fs.readFileSync(path.join(g.dir, 'Graphics', rel)), before)
  await assert.rejects(sprites.replace(g, '../../../x.png', maker, keep), /not one of/)
  await assert.rejects(sprites.replace(g, rel, maker, keep), /not a picture/)
})

test('matches only clear titles', () => {
  const items = ['Pokémon Harbor Light [v2.1 Released]', 'Pokémon Harbor Light Zero', 'Pokemon Cinder', 'Pokémon Moss Hollow: Roots', 'Pokemon Sol Version'].map((title, i) => ({ title, url: 'u' + i }))
  assert.equal(match('Pokemon Harbor Light', items).url, 'u0')
  assert.equal(match('Pokémon Moss Hollow v1.2', items).url, 'u3')
  assert.equal(match('Pokemon Cinder Peak', items), null)
  assert.equal(match('Pokemon', items), null)
  assert.equal(norm('Pokémon Sol Version'), 'sol')
  assert.equal(inside('/a/b', '/a/bc'), false)
})
