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
  %w[Player Pokemon GameStats Game_Map PokemonMapFactory].each { |c| Object.const_set(c, Class.new) }; Player.const_set(:Pokedex, Class.new)
  class Tone; def self._load(s) new end; end
  s = Marshal.load(File.binread(ARGV[0])); pl = s[:player]; pt = pl.instance_variable_get(:@party)
  ${code}`, file], { encoding: 'utf8' })
const dex = require('../src/lib/dex')
const installer = require('../src/lib/install')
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

// A stored (uncompressed) RAR5 archive, written by hand because RAR has no free packer.
function rar(files) {
  const zlib = require('zlib')
  const v = n => { const o = []; do { o.push((n & 127) | (n > 127 ? 128 : 0)); n >>>= 7 } while (n); return Buffer.from(o) }
  const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b }
  const block = body => { const h = Buffer.concat([v(body.length), body]); return Buffer.concat([u32(zlib.crc32(h)), h]) }
  const out = [Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 7, 1, 0]), block(Buffer.concat([v(1), v(0), v(0)]))]
  for (const [name, d] of files) {
    const n = Buffer.from(name)
    out.push(block(Buffer.concat([v(2), v(2), v(d.length), v(4), v(d.length), v(0x20), u32(zlib.crc32(d)), v(0), v(0), v(n.length), n])), d)
  }
  out.push(block(Buffer.concat([v(5), v(0), v(0)])))
  return Buffer.concat(out)
}
const tree = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(d, path.join(e.parentPath, e.name))).sort()
const seven = (...a) => execFileSync(path.join(__dirname, '../node_modules/7z-bin/bin/linux/x64/7zz'), a, { stdio: 'ignore' })
fs.chmodSync(path.join(__dirname, '../node_modules/7z-bin/bin/linux/x64/7zz'), 0o755)

for (const type of ['zip', '7z', 'rar']) {
  test(`installs a game from .${type}`, async () => {
    const src = path.join(root, 'games/Harbor Light')
    const file = path.join(root, `Harbor download.${type}`)
    if (type === 'rar') fs.writeFileSync(file, rar(tree(src).map(f => [`wrap/Harbor/${f}`, fs.readFileSync(path.join(src, f))])))
    else seven('a', file, src)
    const lib = path.join(root, 'lib-' + type)
    const [g, ...more] = await installer.unpack(file, lib)
    assert.equal(more.length, 0)
    assert.equal(g.dir, path.join(lib, 'Pokémon Harbor Light'))
    assert.deepEqual(tree(g.dir), tree(src))
    assert.deepEqual(fs.readdirSync(lib), ['Pokémon Harbor Light'])
    if (type === 'zip') assert.equal((await installer.unpack(file, lib))[0].dir, path.join(lib, 'Pokémon Harbor Light (2)'))
  })
}

test('asks for a password, and turns away archives without a game', async () => {
  const lib = path.join(root, 'lib-pw')
  const locked = path.join(root, 'locked.7z')
  seven('a', '-psecret', '-mhe=on', locked, path.join(root, 'games/old'))
  await assert.rejects(installer.unpack(locked, lib), { code: 'PASSWORD' })
  await assert.rejects(installer.unpack(locked, lib, { password: 'wrong' }), { code: 'PASSWORD' })
  const lockedZip = path.join(root, 'locked.zip')
  seven('a', '-psecret', lockedZip, path.join(root, 'games/old'))
  await assert.rejects(installer.unpack(lockedZip, lib), { code: 'PASSWORD' })
  assert.equal((await installer.unpack(lockedZip, lib, { password: 'secret' }))[0].title, 'Pokemon Cinder Peak')
  const empty = path.join(root, 'nothing.zip')
  seven('a', empty, maker)
  await assert.rejects(installer.unpack(empty, lib), /No RPG Maker XP game/)
  fs.writeFileSync(path.join(root, 'bad.zip'), 'not a zip at all')
  await assert.rejects(installer.unpack(path.join(root, 'bad.zip'), lib), /damaged/)
  const evil = path.join(root, 'evil.rar')
  fs.writeFileSync(evil, rar([['../../escaped.txt', Buffer.from('x')]]))
  await assert.rejects(installer.unpack(evil, lib), /outside its own folder/)
  assert.deepEqual(fs.readdirSync(lib), ['Pokemon Cinder Peak'])
})

test('moves a folder in, on the same drive or by checked copy', async () => {
  const src = path.join(root, 'moving')
  fs.cpSync(path.join(root, 'games/Harbor Light'), src, { recursive: true })
  const want = tree(src), lib = path.join(root, 'lib-move')
  const a = await installer.move(src, 'Game: One?', lib)
  assert.equal(path.basename(a.dir), 'Game One'); assert.deepEqual(tree(a.dir), want); assert.equal(fs.existsSync(src), false)
  const other = path.join(root, 'lib-other')
  const b = await installer.move(a.dir, 'Two', other, { forceCopy: true, discard: d => fs.rmSync(d, { recursive: true }) })
  assert.deepEqual(tree(b.dir), want); assert.equal(fs.existsSync(a.dir), false)
  const c = await installer.move(b.dir, 'Three', lib, { forceCopy: true, discard: () => { throw new Error('in use') } })
  assert.equal(c.kept, b.dir); assert.deepEqual(tree(c.dir), want)
  await assert.rejects(installer.move(root, 'x', lib), /inside this game/)
})

test('fills the Pokedex from a new save, an old save and a packed game', async () => {
  const keep = path.join(root, 'orig2')
  const g = await detect.inspect(path.join(root, 'games/Harbor Light'))
  const d = await dex.read(g, await saves.locate(g, roots), keep)
  assert.equal(d.entries.length, 26)
  const eevee = d.entries.find(e => e.key === 'EEVEE')
  assert.deepEqual(eevee.pics.map(p => p.label), ['Front', 'Front, form 1', 'Front, shiny', 'Back', 'Icon'])
  assert.equal(d.saves.length, 1)
  assert.equal(d.saves[0].seen.length, 11); assert.ok(d.saves[0].owned.includes('EMBER'))

  const o = await detect.inspect(path.join(root, 'games/old/Cinder Peak v1.2'))
  const e = await dex.read(o, o.dir, keep)
  assert.deepEqual([e.entries[0].key, e.entries[0].name, e.entries[0].pics[0].label], ['25', 'Pikachu', 'Icon'])
  assert.deepEqual([e.saves[0].seen, e.saves[0].owned], [['1', '25'], ['25']])

  const p = await detect.inspect(path.join(root, 'games/Moss Hollow'))
  const m = await dex.read(p, null, keep)
  assert.equal(m.entries[0].name, 'Mossy')
  assert.equal((await dex.packedFile(p, m.entries[0].pics[0].packed)).readUInt32BE(0), 0x89504e47)
})

test('sorts sprite files of both naming styles', () => {
  const known = new Map([['1', '1'], ['BULBASAUR', '1'], ['MR_MIME', 'MR_MIME']])
  const id = f => dex.identify(f, known)?.label
  assert.equal(id('Battlers/001.png'), 'Front'); assert.equal(id('Battlers/001sb_2.png'), 'Back, shiny, form 2')
  assert.equal(id('Battlers/001f.png'), 'Front, female'); assert.equal(id('Battlers/trainer001.png'), undefined)
  assert.equal(id('Icons/icon001.png'), 'Icon'); assert.equal(id('Icons/item001.png'), undefined)
  assert.equal(id('Pokemon/Front/MR_MIME.png'), 'Front'); assert.equal(id('Pokemon/Back shiny/MR_MIME_1_female.png'), 'Back, shiny, form 1, female')
})
