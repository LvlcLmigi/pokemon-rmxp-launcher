'use strict'
const fs = require('fs/promises')
const path = require('path')
const { inside, imageExt } = require('./library')

const IMG = /\.(png|gif|jpe?g|bmp)$/i
const exists = p => fs.access(p).then(() => true, () => false)

function resolve(game, rel) {
  const root = path.join(game.dir, 'Graphics')
  const p = path.resolve(root, rel)
  if (!inside(root, p) || p === root || !IMG.test(p)) throw new Error('That is not one of this game\'s pictures')
  return p
}

async function folders(game) {
  const root = path.join(game.dir, 'Graphics')
  const out = []
  const walk = async (d, depth) => {
    const entries = await fs.readdir(d, { withFileTypes: true }).catch(() => [])
    const n = entries.filter(e => e.isFile() && IMG.test(e.name)).length
    if (n) out.push({ dir: path.relative(root, d).replace(/\\/g, '/') || '.', count: n })
    if (depth) for (const e of entries) if (e.isDirectory()) await walk(path.join(d, e.name), depth - 1)
  }
  await walk(root, 4)
  const first = /^(Pokemon|Battlers|Characters|Trainers|Titles)/i
  return out.sort((a, b) => first.test(b.dir) - first.test(a.dir) || a.dir.localeCompare(b.dir))
}

async function list(game, dir, originals) {
  const root = path.join(game.dir, 'Graphics')
  const d = path.resolve(root, dir)
  if (!inside(root, d)) throw new Error('That folder is outside the game')
  const names = (await fs.readdir(d)).filter(f => IMG.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const changed = new Set(await fs.readdir(path.join(originals, dir)).catch(() => []))
  return names.map(n => ({ name: n, rel: path.posix.join(dir, n), path: path.join(d, n), changed: changed.has(n) }))
}

function pngSize(b) {
  return imageExt(b) === '.png' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null
}

async function replace(game, rel, from, originals) {
  const target = resolve(game, rel)
  const data = await fs.readFile(from)
  const ext = imageExt(data)
  const want = path.extname(target).toLowerCase().replace('.jpeg', '.jpg')
  if (!ext) throw new Error('That file is not a picture')
  if (ext !== want) throw new Error(`This sprite is a ${want.slice(1).toUpperCase()} file, so its replacement must be one too`)
  const keep = path.join(originals, rel)
  if (!(await exists(keep))) {
    await fs.mkdir(path.dirname(keep), { recursive: true })
    await fs.copyFile(target, keep)
  }
  const old = pngSize(await fs.readFile(target))
  await fs.writeFile(target, data)
  const now = pngSize(data)
  return { old, now, sameSize: !old || !now || (old.w === now.w && old.h === now.h) }
}

// Adds a picture the game did not have before, such as a player's own fusion.
async function add(game, rel, data) {
  const target = resolve(game, rel)
  if (await exists(target)) throw new Error('There is already a picture there')
  await fs.mkdir(path.dirname(target), { recursive: true })
  await fs.writeFile(target, data)
}
// Writes a changed sheet, keeping the first original.
async function put(game, rel, data, originals) {
  const target = resolve(game, rel), keep = path.join(originals, rel)
  if (!(await exists(keep))) { await fs.mkdir(path.dirname(keep), { recursive: true }); await fs.copyFile(target, keep) }
  await fs.writeFile(target, data)
}

async function restore(game, rel, originals) {
  const target = resolve(game, rel)
  const keep = path.join(originals, rel)
  if (!inside(originals, keep) || !(await exists(keep))) throw new Error('No original is stored for this sprite')
  await fs.copyFile(keep, target)
  await fs.rm(keep)
}

async function icon(game, species, form = 0) {
  if (species == null) return null
  const root = path.join(game.dir, 'Graphics')
  const s = String(species)
  const tries = typeof species === 'number'
    ? [`Icons/icon${s.padStart(3, '0')}.png`, `Pokemon/Icons/${s}.png`]
    : [...(form ? [`Pokemon/Icons/${s}_${form}.png`] : []), `Pokemon/Icons/${s}.png`, `Icons/icon${s}.png`]
  for (const t of tries) {
    const p = path.join(root, t)
    if (inside(root, p) && await exists(p)) return p
  }
  return null
}

module.exports = { folders, list, replace, add, put, restore, resolve, icon }
