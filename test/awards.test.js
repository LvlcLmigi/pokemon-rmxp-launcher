'use strict'
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path')
const { execFileSync } = require('child_process'), awards = require('../src/lib/awards')
const RUBY = `class Player; end; class Pokemon; end; class PokemonGlobalMetadata; end; module RPG; class MapInfo; end; end
def ob(c, h) o = c.new; h.each { |k, v| o.instance_variable_set("@#{k}", v) }; o end
mon = ob(Pokemon, species: :A, level: 52, shiny: true)
File.binwrite(ARGV[0] + '/Game.rxdata', Marshal.dump({ player: ob(Player, name: 'Ann', money: 120000, badges: [true] * 5 + [false] * 7, party: [mon] * 6), global_metadata: ob(PokemonGlobalMetadata, visitedMaps: { 3 => true, 9 => true }, hallOfFameLastNumber: 1), frame_count: 40 * 3600 * 6 }))
Dir.mkdir(ARGV[0] + '/Data')
names = { 1 => 'Intro', 3 => 'Gull Harbor', 4 => 'Gull Harbor', 5 => 'Player House', 9 => 'Whisper Cave', 12 => 'Route 1', 14 => 'Ash Forest', 20 => 'Test Town' }
File.binwrite(ARGV[0] + '/Data/MapInfos.rxdata', Marshal.dump(names.to_h { |k, n| [k, ob(RPG::MapInfo, name: n)] }))`
test('makes achievements from what is in the game, and reads progress from its save', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'awards-')); execFileSync('ruby', ['-e', RUBY, dir])
  const entries = Array.from({ length: 30 }, (_, i) => ({ key: `K${i}`, name: `Mon ${i}`, num: i + 1, pics: [], main: -1 })), dex = { entries, saves: [{ seen: entries.slice(0, 20).map(e => e.key), owned: entries.slice(0, 12).map(e => e.key) }] }
  const g = { dir, title: 'Pokemon Test', sessions: 3, playSeconds: 60 }, list = await awards.read(g, dir, dex), at = id => list.find(a => a.id === id), done = id => at(id).have >= at(id).need
  assert.ok(done('time5')); assert.ok(!done('time20')); assert.ok(done('gym1')); assert.equal(at('gym12').have, 5); assert.ok(done('champion') && done('team') && done('lv50') && done('rich') && done('shiny') && done('own10') && done('seenhalf')); assert.ok(!done('ownall') && !done('trade'))
  assert.deepEqual(list.filter(a => a.place).map(a => [a.name, a.glyph, a.have, !!a.secret]), [['Gull Harbor', 'town', 1, false], ['Whisper Cave', 'cave', 1, false], ['Ash Forest', 'forest', 0, true]])
  assert.equal(list.filter(a => a.glyph === 'mon').length, 3); assert.equal(new Set(list.map(a => a.id)).size, list.length)
  const first = awards.settle(g, list, 5); assert.ok(first.length > 8); assert.equal(g.awards.champion, 5); assert.equal(awards.settle(g, list, 9).length, 0)
  assert.ok((await awards.read({ system: 'gba', title: 'R', sessions: 1, playSeconds: 7200 }, null)).length >= 5)
  fs.rmSync(dir, { recursive: true })
})
