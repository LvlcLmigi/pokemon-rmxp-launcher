'use strict'
// Pokemon Infinite Fusion's own sprite layout. Fusions live as 96 pixel cells on
// big sheets, one sheet for each head, with single files that take priority.
const fs = require('fs/promises')
const path = require('path')
const D = require('./gamedata')

const SIZE = 96
const SHEETS = 'CustomBattlers/spritesheets'
const LOCAL = 'CustomBattlers/local_sprites/indexed'
const cell = (cols, i) => ({ x: (i % cols) * SIZE, y: Math.floor(i / cols) * SIZE, size: SIZE })
const letters = i => { let s = ''; while (i > 0) { i--; s = String.fromCharCode(97 + i % 26) + s; i = Math.floor(i / 26) } return s }
const index = s => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 96, 0)
const G = (game, rel) => path.join(game.dir, 'Graphics', rel)
const ls = (game, rel) => fs.readdir(G(game, rel)).catch(() => [])

const detect = game => D.isFusionGame(game)

// The game's own list of which drawings exist, such as "25.6a.png".
const lists = new Map()
async function listed(game, name) {
  const file = path.join(game.dir, 'Data', 'sprites', name)
  const st = await fs.stat(file).catch(() => null)
  if (!st) return new Map()
  const old = lists.get(file)
  if (old?.mtime === st.mtimeMs) return old.map
  const map = new Map()
  for (const l of (await fs.readFile(file, 'utf8')).split(/\r?\n/)) {
    const m = l.match(/^([\d.]+?)([a-z]*)\.png$/)
    if (m) (map.get(m[1]) || map.set(m[1], []).get(m[1])).push(m[2])
  }
  lists.set(file, { map, mtime: st.mtimeMs })
  return map
}

const label = (what, alt) => (alt ? `${what}, drawing ${alt.toUpperCase()}` : what)

const folders = new Map()
async function names(game, rel) { // remembers a folder for a moment, since a Pokedex asks hundreds of times
  const key = G(game, rel), old = folders.get(key)
  if (old && Date.now() - old.at < 3000) return old.set
  const p = ls(game, rel).then(l => new Set(l))
  folders.set(key, { at: Date.now(), set: p })
  return p
}

async function basePics(game, F, num) {
  const out = []
  if (num > F.max) {
    const n = F.special.get(num)
    for (const dir of ['Battlers/special', 'Battlers/Special']) {
      if (n && !out.length && (await names(game, dir)).has(`${n}.png`)) out.push({ rel: `${dir}/${n}.png`, label: 'Front' })
    }
  } else {
    const sheet = `${SHEETS}/spritesheets_base`
    if ((await names(game, sheet)).has(`${num}.png`)) {
      const alts = (await listed(game, 'BASE_SPRITES')).get(String(num)) || ['']
      for (const a of alts) out.push({ rel: `${sheet}/${num}.png`, label: label('Front', a), cell: cell(10, index(a)) })
    }
    for (const [dir, file] of [['CustomBattlers/local_sprites/BaseSprites', `${num}.png`], [`Battlers/${num}`, `${num}.png`], ['Battlers', `${num}.png`]]) {
      if (!out.length && (await names(game, dir)).has(file)) out.push({ rel: `${dir}/${file}`, label: 'Front' })
    }
  }
  return out.map(p => ({ ...p, path: G(game, p.rel) }))
}

// Every drawing of one fusion, in the order the game would pick them.
async function pics(game, head, body, originals) {
  const out = [], key = `${head}.${body}`
  const add = (rel, l, c, kind) => out.push({ rel, path: G(game, rel), label: l, cell: c, kind })
  const loose = new RegExp(`^${head}\\.${body}([a-z]*)\\.png$`)
  for (const dir of [`${LOCAL}/${head}`, `CustomBattlers/indexed/${head}`, 'CustomBattlers']) {
    for (const f of await names(game, dir)) { const m = f.match(loose); if (m) add(`${dir}/${f}`, label('Your own file', m[1]), null, 'local') }
  }
  const alts = (await listed(game, 'CUSTOM_SPRITES')).get(key) || []
  const have = await names(game, `${SHEETS}/spritesheets_custom/${head}`)
  for (const a of alts) if (have.has(`${head}${a}.png`)) add(`${SHEETS}/spritesheets_custom/${head}/${head}${a}.png`, label('Custom', a), cell(20, body), 'sheet')
  if ((await names(game, 'Battlers/spritesheets_autogen')).has(`${head}.png`)) add(`Battlers/spritesheets_autogen/${head}.png`, 'Made by the game', cell(10, body), 'sheet')
  else if ((await names(game, `Battlers/${head}`)).has(`${key}.png`)) add(`Battlers/${head}/${key}.png`, 'Made by the game', null, 'file')
  if (originals) for (const p of out) if (p.kind === 'local') p.changed = true
  const missing = alts.filter(a => !have.has(`${head}${a}.png`)).length
  return { pics: out, missing }
}

// Where a player's own drawing of a fusion belongs, so that the game finds it first.
async function ownFile(game, head, body, alt = '') {
  const modern = await fs.access(G(game, SHEETS)).then(() => true, () => false)
  return `${modern ? LOCAL : 'CustomBattlers/indexed'}/${head}/${head}.${body}${alt}.png`
}

async function make(game, head, body, originals) {
  const data = await D.load(game)
  const f = data && D.fuse(data, Number(head), Number(body))
  if (!f) throw new Error('Those two cannot be fused in this game')
  const { pics: p, missing } = await pics(game, f.head.num, f.body.num, originals)
  const own = await ownFile(game, f.head.num, f.body.num, p.find(x => x.label.startsWith('Custom'))?.label.match(/drawing (\w+)/)?.[1].toLowerCase() || '')
  return { key: f.id, head: f.head.num, body: f.body.num, name: f.name, types: f.types, base: f.base, abilities: [...new Set([...f.abilities, ...f.hidden].filter(Boolean))], pics: p, missing, own }
}

// Names and first pictures for a list of fusions that a save has met.
async function many(game, keys) {
  const data = await D.load(game), out = []
  for (const k of keys.slice(0, 3000)) {
    const h = D.halves(k), f = h && D.fuse(data, h.head, h.body)
    if (f) out.push({ key: k, name: f.name, head: h.head, body: h.body, pic: (await pics(game, h.head, h.body)).pics[0] || null })
  }
  return out
}

module.exports = { detect, many, basePics, pics, make, ownFile, SIZE, letters }
