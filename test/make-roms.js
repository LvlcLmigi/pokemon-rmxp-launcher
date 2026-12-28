'use strict'
// Tiny programs of our own for each system, so the emulators can be tried
// without anyone's game. Each counts its starts in its save memory and paints
// the screen; the GBA one turns from green to red while A is held, and the DS one's lower screen from
// blue to red while it is touched.
const fs = require('fs')
const path = require('path')
const words = (b, at, list) => list.forEach((w, i) => b.writeUInt32LE(w >>> 0, at + i * 4))

function gb(color) {
  const b = Buffer.alloc(32768)
  Buffer.from([0x00, 0xc3, 0x50, 0x01]).copy(b, 0x100)
  b.write('TEST CART', 0x134, 'latin1'); b[0x143] = color ? 0x80 : 0; b[0x147] = 0x03; b[0x149] = 0x02
  let sum = 0; for (let i = 0x134; i < 0x14d; i++) sum = (sum - b[i] - 1) & 255; b[0x14d] = sum
  Buffer.from([0x3e, 0x0a, 0xea, 0x00, 0x00, 0xfa, 0x00, 0xa0, 0x3c, 0xea, 0x00, 0xa0, // count a start
    0x3e, 0x55, 0xe0, 0x47, ...(color ? [0x3e, 0x80, 0xe0, 0x68, 0x3e, 0x1f, 0xe0, 0x69, 0x3e, 0x00, 0xe0, 0x69] : []), 0x18, 0xfe]).copy(b, 0x150)
  return b
}
function gba() {
  const b = Buffer.alloc(65536)
  words(b, 0, [0xea00002e]); b.write('TEST CART', 0xa0, 'latin1'); b.write('ZTSE01', 0xac, 'latin1'); b[0xb2] = 0x96
  let sum = 0; for (let i = 0xa0; i < 0xbd; i++) sum = (sum - b[i]) & 255; b[0xbd] = (sum - 0x19) & 255
  words(b, 0xc0, [0xe3a00301, 0xe3a01b01, 0xe3811003, 0xe1c010b0, 0xe3a0240e, 0xe5d23000, 0xe2833001, 0xe5c23000,
    0xe2804e13, 0xe1d450b0, 0xe3150001, 0xe3a06e3e, 0x03a0601f, 0xe3a07406, 0xe3a08c96, 0xe0c760b2, 0xe2588001, 0x1afffffc, 0xeafffff4])
  b.write('SRAM_V113', 0x200, 'latin1')
  return b
}
function nds() {
  const b = Buffer.alloc(0x10000), at9 = 0x8000, at7 = 0xa000
  b.write('TESTCART', 0, 'latin1'); b.write('CPUE01', 0xc, 'latin1')
  words(b, 0x20, [at9, 0x02000000, 0x02000000, 0x200, at7, 0x02380000, 0x02380000, 0x100])
  b.writeUInt32LE(0x10000, 0x80); b.writeUInt32LE(0x4000, 0x84)
  let crc = 0xffff; for (let i = 0; i < 0x15e; i++) { crc ^= b[i]; for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1 } b.writeUInt16LE(crc, 0x15e)
  words(b, at9, [
    0xe59f0044, 0xe59f1044, 0xe5801000, // screens and graphics on
    0xe3a00301, 0xe3a01802, 0xe5801000, // upper screen shows video memory
    0xe3a01080, 0xe5c01240, //            which this program may write to
    0xe59f0030, 0xe59f1030, 0xe3a02c60, 0xe4801004, 0xe2522001, 0x1afffffc, // orange
    0xe59f0020, 0xe3a01801, 0xe5801000, // lower screen
    0xe59f0000, 0xe59f6000, // blue, or red while the pen is down
    0xe5963000, 0xe3130040, 0x03a0101f, 0x13a01b1f, 0xe5801000, 0xeafffff9,
    0x04000304, 0x0000820f, 0x06800000, 0x823f823f, 0x04001000, 0x05000400, 0x02300000
  ])
  // the loads above are relative to where they stand
  const pool = { 0: 25, 1: 26, 8: 27, 9: 28, 14: 29, 17: 30, 18: 31 }
  for (const [i, k] of Object.entries(pool)) { const w = b.readUInt32LE(at9 + i * 4); b.writeUInt32LE(((w & 0xfffff000) | ((k - i - 2) * 4)) >>> 0, at9 + i * 4) }
  words(b, at7, [0xe59f000c, 0xe59f200c, 0xe1d013b6, 0xe5821000, 0xeafffffc, 0x04000100, 0x02300000]) // the second processor passes the pen on
  return b
}
function n64() { // plain purple, drawn by the program itself
  const b = Buffer.alloc(0x101000), code = [0x3c08a440, 0x3c09a010, 0x3c0a8c3f, 0x354a8c3f, 0x340b9600, 0xad2a0000, 0x25290004, 0x256bffff, 0x1560fffc, 0]
  for (const [reg, v] of [[0, 0x3202], [4, 0x100000], [8, 320], [12, 2], [20, 0x03e52239], [24, 525], [28, 3093], [32, 0x0c150c15], [36, 0x006c02ec], [40, 0x002501ff], [44, 0x000e0204], [48, 0x200], [52, 0x400]]) code.push(0x3c0c0000 | (v >>> 16), 0x358c0000 | (v & 0xffff), 0xad0c0000 | reg)
  code.push(0x1000ffff, 0)
  b.writeUInt32BE(0x80371240, 0); b.writeUInt32BE(0x0000000f, 4); b.writeUInt32BE(0x80000400, 8); b.write('TEST CART           ', 0x20, 'latin1'); b.write('NZTE', 0x3b, 'latin1')
  code.forEach((w, i) => b.writeUInt32BE(w >>> 0, 0x40 + i * 4))
  return b
}
module.exports = dir => {
  fs.mkdirSync(dir, { recursive: true })
  const all = { 'Pokemon - Test Mono (World).gb': gb(false), 'Pokemon - Test Color (World).gbc': gb(true), 'Pokemon - Test Advance (USA) (Rev 1).gba': gba(), 'Pokemon - Test Dual (Europe).nds': nds(), 'Pokemon - Test Console (USA).z64': n64() }
  for (const [n, d] of Object.entries(all)) fs.writeFileSync(path.join(dir, n), d)
  return Object.keys(all).map(n => path.join(dir, n))
}
if (require.main === module) module.exports(path.resolve(process.argv[2]))
// The same tiny programs under the name an official cartridge gives itself, so
// the launcher will read the (made-up) saves put beside them.
module.exports.named = dir => {
  fs.mkdirSync(dir, { recursive: true })
  const a = gba(), r = gb(false)
  a.write('POKEMON EMER', 0xa0, 'latin1'); a.write('BPEE01', 0xac, 'latin1')
  let sum = 0; for (let i = 0xa0; i < 0xbd; i++) sum = (sum - a[i]) & 255; a[0xbd] = (sum - 0x19) & 255
  r.fill(0, 0x134, 0x143); r.write('POKEMON RED', 0x134, 'latin1')
  sum = 0; for (let i = 0x134; i < 0x14d; i++) sum = (sum - r[i] - 1) & 255; r[0x14d] = sum
  return [['Pokemon - Stand-in Green (USA).gba', a], ['Pokemon - Stand-in Red (USA).gb', r]].map(([n, d]) => { fs.writeFileSync(path.join(dir, n), d); return path.join(dir, n) })
}
