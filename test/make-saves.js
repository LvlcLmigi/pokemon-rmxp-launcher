'use strict'
// Empty saves in the layout of the Game Boy Advance and DS games, for the tests.
const layouts = { // general block, storage block: size, start and length of the closing note
  DP: [0xc100, 0x121e0, 0xc100, 20], Pt: [0xcf2c, 0x121e4, 0xcf2c, 20], HGSS: [0xf628, 0x12310, 0xf700, 16]
}
exports.gba = kind => {
  const b = Buffer.alloc(0x20000)
  for (let half = 0; half < 2; half++) for (let i = 0; i < 14; i++) {
    const o = half * 0xe000 + i * 0x1000
    b.writeUInt16LE(i, o + 0xff4); b.writeUInt32LE(0x08012025, o + 0xff8); b.writeUInt32LE(half + 1, o + 0xffc)
    if (i === 0 && kind === 'FRLG') b.writeUInt32LE(1, o + 0xac)
    if (i === 0 && kind === 'E') { b.writeUInt32LE(0x1234, o + 0xac); b[o + 0x900] = 1 }
  }
  return b
}
exports.nds = kind => {
  const [g, st, at, foot] = layouts[kind], b = Buffer.alloc(0x80000, 0xff)
  for (const part of [0, 0x40000]) for (const [o, n] of [[part, g], [part + at, st]]) {
    b.fill(0, o, o + n); const f = o + n - foot; if (foot === 20) b.writeUInt32LE(part ? 1 : 2, f); b.writeUInt32LE(part ? 1 : 2, f + foot - 16); b.writeUInt32LE(n, f + foot - 12); b.writeUInt32LE(0x20060623, f + foot - 8)
  }
  return b
}
// A save of each for the two stand-in cartridges of make-roms.
const mon = (id, o = {}) => ({ id, name: id, level: 30, form: 0, exp: 0, growth: 'Parabolic', pid: 12345, gender: 0, shiny: false, egg: false, steps: 0, ot: { id: 0x12345678, name: 'Red', gender: 0, language: 2 }, nature: 'MODEST', ability: 0, moves: [{ id: 'TACKLE', name: 'Tackle', pp: 5, up: 1 }], iv: { HP: 31, ATTACK: 20, DEFENSE: 10, SPECIAL_ATTACK: 31, SPECIAL_DEFENSE: 5, SPEED: 30 }, ev: { HP: 4, SPEED: 252 }, item: null, ball: 'ULTRABALL', ...o })
module.exports.pair = async () => {
  const R = require('../src/lib/romsaves')
  return [await R.blank({ game: 'E', save: module.exports.gba('E').toString('base64'), party: [mon('PIKACHU', { shiny: true }), mon('TREECKO')], box: [mon('MUDKIP')] }),
    await R.blank({ game: 'RD', party: [mon('KADABRA', { nickname: 'BENDY' }), mon('SQUIRTLE')], box: [mon('ABRA')] })]
}
module.exports.mon = mon
