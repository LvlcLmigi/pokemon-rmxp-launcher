'use strict'
const fs = require('fs/promises')
const path = require('path')
const M = require('./marshal')
const rgssad = require('./rgssad')
const saves = require('./saves')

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
const dataFile = async (game, name) => {
  try { return await fs.readFile(path.join(game.dir, 'Data', name)) } catch { return packedFile(game, `Data/${name}`) }
}

// v19 and later keep every species as an object in species.dat.
function fromSpecies(buf) {
  const [root] = M.parseAll(buf)
  if (root.t !== '{') return []
  const seen = new Set(), out = []
  for (const [, n] of root.v) {
    if (n.t !== 'o') continue
    const id = M.text(M.iv(n, '@id')) ?? M.num(M.iv(n, '@id'))
    if (id == null || seen.has(id) || (M.num(M.iv(n, '@form')) || 0) > 0) continue
    seen.add(id)
    out.push({ key: String(id), num: M.num(M.iv(n, '@id_number')) || out.length + 1, name: M.text(M.iv(n, '@real_name')) || String(id) })
  }
  return out
}

function fromPBS(texts) {
  const out = [], keys = new Set()
  for (const t of texts) {
    let cur = null
    for (const line of t.replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const h = line.match(/^\s*\[\s*([^\],]+?)\s*(,[^\]]*)?\]/)
      if (h) {
        cur = h[2] || keys.has(h[1]) ? null : { key: h[1], num: /^\d+$/.test(h[1]) ? Number(h[1]) : out.length + 1, name: h[1] }
        if (cur) { out.push(cur); keys.add(h[1]) }
        continue
      }
      const m = cur && line.match(/^\s*(Name|InternalName)\s*=\s*(.*?)\s*$/)
      if (m?.[1] === 'Name') cur.name = m[2]
      if (m?.[1] === 'InternalName') cur.internal = m[2]
    }
  }
  return out
}

// v18 and earlier: the species list is whichever message table has the starters in it.
function fromMessages(buf) {
  const [root] = M.parseAll(buf)
  for (const t of M.list(root)) {
    const get = i => (t.t === '[' ? M.text(t.v[i]) : M.text(M.get(t, i)))
    if (!/^bulbasaur$/i.test(get(1) || '') && !/^pikachu$/i.test(get(25) || '')) continue
    const all = t.t === '[' ? t.v.map((n, i) => [i, n]) : t.v.map(([k, n]) => [k.v, n])
    return all.filter(([i, n]) => i > 0 && M.text(n)).map(([i, n]) => ({ key: String(i), num: i, name: M.text(n) }))
  }
  return []
}

async function species(game) {
  const tries = [
    async () => { const b = await dataFile(game, 'species.dat'); return b ? fromSpecies(b) : [] },
    async () => {
      const d = path.join(game.dir, 'PBS')
      const files = (await fs.readdir(d)).filter(f => /^pokemon(_base)?(_(?!forms|metrics)[^.]*)?\.txt$/i.test(f) && !/forms|metrics/i.test(f)).sort()
      return fromPBS(await Promise.all(files.map(f => fs.readFile(path.join(d, f), 'utf8'))))
    },
    async () => { const b = await dataFile(game, 'messages.dat'); return b ? fromMessages(b) : [] }
  ]
  for (const t of tries) { const r = await t().catch(() => []); if (r.length) return r }
  return []
}

async function pictures(game) {
  const out = []
  const root = path.join(game.dir, 'Graphics')
  const walk = async (dir, depth) => {
    for (const e of await fs.readdir(path.join(root, dir), { withFileTypes: true }).catch(() => [])) {
      const rel = `${dir}/${e.name}`
      if (e.isDirectory()) { if (depth) await walk(rel, depth - 1) } else if (/\.(png|gif)$/i.test(e.name)) out.push({ rel, path: path.join(root, rel) })
    }
  }
  for (const d of ['Pokemon', 'Battlers', 'Icons']) await walk(d, 1)
  const p = await pack(game)
  if (p) {
    const have = new Set(out.map(o => o.rel.toLowerCase()))
    for (const e of p.map.values()) {
      const m = e.name.match(/^Graphics\/((Pokemon|Battlers|Icons)\/.+\.(png|gif))$/i)
      if (m && !have.has(m[1].toLowerCase())) out.push({ rel: m[1], packed: e.name })
    }
  }
  return out
}

const NEW = { front: 'Front', 'front shiny': 'Front, shiny', back: 'Back', 'back shiny': 'Back, shiny', icons: 'Icon', 'icons shiny': 'Icon, shiny' }

// Which Pokemon a file shows, and which of its pictures it is.
function identify(rel, known) {
  const [top, ...rest] = rel.split('/')
  const base = rest.at(-1).replace(/\.\w+$/, '')
  if (/^pokemon$/i.test(top)) {
    const kind = rest.length > 1 && NEW[rest[0].toLowerCase()]
    if (!kind) return null
    let id = base, extra = []
    while (!known.has(id.toUpperCase())) {
      const m = id.match(/^(.+)_([^_]+)$/)
      if (!m) return null
      id = m[1]; extra.unshift(/^\d+$/.test(m[2]) ? `form ${m[2]}` : m[2])
    }
    return { key: known.get(id.toUpperCase()), label: [kind, ...extra].join(', ') }
  }
  let b = base, icon = false
  if (/^icons$/i.test(top)) { if (!/^icon/i.test(b)) return null; b = b.slice(4); icon = true }
  if (rest.length !== 1) return null
  const m = b.match(/^(\d{3,}|[A-Z][A-Z0-9]*)(f?)(s?)(b?)(?:_(.+))?$/)
  const key = m && known.get(/^\d+$/.test(m[1]) ? String(Number(m[1])) : m[1])
  if (!key) return null
  const label = [icon ? 'Icon' : m[4] ? 'Back' : 'Front', m[3] && 'shiny', m[2] && 'female', m[5] && (/^\d+$/.test(m[5]) ? `form ${m[5]}` : m[5])]
  return { key, label: label.filter(Boolean).join(', ') }
}

function flags(node) {
  if (!node) return null
  if (node.t === '[') return node.v.map((n, i) => (n.v === true ? String(i) : null)).filter(Boolean)
  if (node.t === '{' || node.t === '}') return node.v.filter(([, v]) => v.v === true).map(([k]) => String(M.text(k) ?? k.v))
  return null
}

function progress(buf) {
  const { trainer, info } = saves.read(buf)
  const src = M.iv(trainer, '@pokedex')
  const seen = flags(M.iv(src, '@seen')) || flags(M.iv(trainer, '@seen'))
  const owned = flags(M.iv(src, '@owned')) || flags(M.iv(trainer, '@owned'))
  if (!seen && !owned) return null
  return { name: info.name, seen: seen || [], owned: owned || [] }
}

async function read(game, saveDir, originals) {
  const list = await species(game)
  const known = new Map()
  for (const s of list) for (const k of [s.key, s.internal]) if (k) known.set(k.toUpperCase(), s.key)
  const by = new Map(list.map(s => [s.key, { ...s, pics: [] }]))
  const changedIn = new Map()
  for (const p of await pictures(game)) {
    const hit = identify(p.rel, known)
    if (!hit) continue
    const dir = path.posix.dirname(p.rel)
    if (!changedIn.has(dir)) changedIn.set(dir, new Set(await fs.readdir(path.join(originals, dir)).catch(() => [])))
    by.get(hit.key).pics.push({ ...p, label: hit.label, changed: changedIn.get(dir).has(path.posix.basename(p.rel)) })
  }
  const order = l => ['Front', 'Back', 'Icon'].findIndex(k => l.startsWith(k)) * 100 + l.split(',').length
  for (const e of by.values()) {
    e.pics.sort((a, b) => order(a.label) - order(b.label) || a.label.localeCompare(b.label, undefined, { numeric: true }))
    e.main = e.pics.findIndex(p => p.label === 'Front')
    if (e.main < 0) e.main = e.pics.length ? 0 : -1
  }
  const files = []
  for (const f of saveDir ? await saves.saveFiles(saveDir) : []) {
    try { const p = progress(await fs.readFile(path.join(saveDir, f.file))); if (p) files.push({ file: f.file, ...p }) } catch {}
  }
  return { entries: [...by.values()].sort((a, b) => a.num - b.num), saves: files }
}

module.exports = { read, packedFile, species, identify, progress }
