'use strict'
// Reading a game's files, whether they sit in folders or inside Game.rgssad.
const fs = require('fs/promises')
const path = require('path')
const zlib = require('zlib')
const M = require('./marshal')
const rgssad = require('./rgssad')

const packs = new Map()
async function pack(game) {
  if (!game.packed) return null
  const file = path.join(game.dir, 'Game.rgssad')
  const st = await fs.stat(file).catch(() => null)
  if (!st) return null
  const old = packs.get(file)
  if (old?.mtime === st.mtimeMs) return old
  const map = new Map((await rgssad.index(file).catch(() => [])).map(e => [e.name.toLowerCase(), e]))
  const p = { file, map, mtime: st.mtimeMs }
  packs.set(file, p)
  return p
}
async function packedFile(game, name) {
  const p = await pack(game)
  const e = p?.map.get(name.toLowerCase())
  return e && e.size < 5e7 ? rgssad.extract(p.file, e) : null
}
async function rawFile(game, name) {
  try { return await fs.readFile(path.join(game.dir, 'Data', name)) } catch { return packedFile(game, `Data/${name}`) }
}

// Newer Infinite Fusion releases scramble their data files with a repeating key
// that sits in the game's own scripts. The key is read from the game each time.
const isRuby = b => b.length > 2 && b[0] === 4 && b[1] === 8
const keys = new Map()
function scrambleKey(game) {
  const old = keys.get(game.dir)
  if (old && Date.now() - old.at < 60000) return old.key
  const key = scripts(game).then(src => {
    const nums = src.match(/\bENCRYPTION_KEY\s*=\s*\[([^\]]+)\]/)?.[1].match(/0x[0-9a-f]+|\d+/gi)?.map(Number)
    return nums?.every(n => n < 256) ? Buffer.from(nums) : null
  }).catch(() => null)
  keys.set(game.dir, { at: Date.now(), key })
  return key
}
async function dataFile(game, name) {
  const b = await rawFile(game, name)
  if (!b || isRuby(b) || !/\.dat$/i.test(name)) return b
  const key = await scrambleKey(game)
  if (!key || (b[0] ^ key[0]) !== 4 || (b[1] ^ key[1 % key.length]) !== 8) return b
  const out = Buffer.allocUnsafe(b.length)
  for (let i = 0; i < b.length; i++) out[i] = b[i] ^ key[i % key.length]
  return out
}
const exists = p => fs.access(p).then(() => true, () => false)

// The game's own Ruby source as one text. It is only searched, never run.
async function scripts(game) {
  const loose = path.join(game.dir, 'Data', 'Scripts')
  const files = (await fs.readdir(loose, { recursive: true }).catch(() => [])).filter(f => /\.rb$/i.test(f))
  if (files.length > 20) return (await Promise.all(files.map(f => fs.readFile(path.join(loose, f), 'utf8').catch(() => '')))).join('\n')
  const b = await dataFile(game, 'Scripts.rxdata')
  if (!b) return ''
  const [root] = M.parseAll(b)
  return M.list(root).map(s => { try { return zlib.inflateSync(s.v[2].v).toString('utf8') } catch { return '' } }).join('\n')
}

module.exports = { pack, packedFile, dataFile, scripts, exists }
