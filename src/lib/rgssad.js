'use strict'
// Read-only access to Game.rgssad (RPG Maker XP's packed game files), used to
// find a packed game's own title picture for its box on the shelf.
const fs = require('fs/promises')

const next = k => (Math.imul(k, 7) + 3) >>> 0

async function index(file) {
  const fh = await fs.open(file)
  try {
    const { size } = await fh.stat()
    const at = async (p, n) => {
      const b = Buffer.alloc(n)
      const { bytesRead } = await fh.read(b, 0, n, p)
      if (bytesRead < n) throw new Error('Archive ends too early')
      return b
    }
    const head = await at(0, 8)
    if (head.toString('latin1', 0, 6) !== 'RGSSAD' || head[7] !== 1) throw new Error('Not an RPG Maker XP archive')
    let key = 0xdeadcafe
    let p = 8
    const out = []
    while (p + 8 <= size) {
      const len = ((await at(p, 4)).readUInt32LE() ^ key) >>> 0
      key = next(key); p += 4
      if (len === 0 || len > 1024) throw new Error('Archive index is damaged')
      const raw = await at(p, len + 4)
      for (let i = 0; i < len; i++) { raw[i] ^= key & 255; key = next(key) }
      const bytes = (raw.readUInt32LE(len) ^ key) >>> 0
      key = next(key); p += len + 4
      if (p + bytes > size) throw new Error('Archive index is damaged')
      out.push({ name: raw.toString('utf8', 0, len).replace(/\\/g, '/'), pos: p, size: bytes, key })
      p += bytes
    }
    return out
  } finally { await fh.close() }
}

async function extract(file, entry) {
  const fh = await fs.open(file)
  try {
    const b = Buffer.alloc(entry.size)
    await fh.read(b, 0, entry.size, entry.pos)
    let key = entry.key
    for (let i = 0; i < b.length; i++) {
      b[i] ^= (key >>> (8 * (i & 3))) & 255
      if ((i & 3) === 3) key = next(key)
    }
    return b
  } finally { await fh.close() }
}

module.exports = { index, extract }
