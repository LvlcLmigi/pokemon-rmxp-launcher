'use strict'
const fs = require('fs/promises')
const path = require('path')
const M = require('./marshal')
const saves = require('./saves')
const { pack, packedFile, dataFile } = require('./gamefiles')
const D = require('./gamedata')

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

// v18 and earlier: the species list is whichever message table has the starters in
// it, or the one that agrees with the game's own list of internal names.
const bare = s => String(s || '').normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
function fromMessages(buf, internal) {
  const [root] = M.parseAll(buf)
  for (const t of M.list(root)) {
    const get = i => (t.t === '[' ? M.text(t.v[i]) : M.text(M.get(t, i)))
    const agrees = internal?.size && [...internal].filter(([n, k]) => bare(get(n)) === bare(k)).length > internal.size / 2
    if (!agrees && !/^bulbasaur$/i.test(get(1) || '') && !/^pikachu$/i.test(get(25) || '')) continue
    const all = t.t === '[' ? t.v.map((n, i) => [i, n]) : t.v.map(([k, n]) => [k.v, n])
    return all.filter(([i, n]) => i > 0 && M.text(n)).map(([i, n]) => ({ key: String(i), num: i, name: M.text(n), internal: internal?.get(i) }))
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
    async () => { const b = await dataFile(game, 'messages.dat'); return b ? fromMessages(b, (await D.constants(game).catch(() => ({}))).PBSpecies) : [] }
  ]
  for (const t of tries) { const r = await t().catch(() => []); if (r.length) return r }
  return []
}

// Every folder that may hold Pokemon pictures, and how far down to look.
const PLACES = { Pokemon: 1, Battlers: 1, Icons: 0, 'EBDX/Battlers': 2 }
const PLACE = /^Graphics\/((Pokemon|Battlers|Icons|EBDX\/Battlers)\/.+\.(png|gif))$/i

async function pictures(game) {
  const out = []
  const root = path.join(game.dir, 'Graphics')
  const walk = async (dir, depth) => {
    for (const e of await fs.readdir(path.join(root, dir), { withFileTypes: true }).catch(() => [])) {
      const rel = `${dir}/${e.name}`
      if (e.isDirectory()) { if (depth) await walk(rel, depth - 1) } else if (/\.(png|gif)$/i.test(e.name)) out.push({ rel, path: path.join(root, rel) })
    }
  }
  for (const [d, depth] of Object.entries(PLACES)) await walk(d, depth)
  const p = await pack(game)
  if (p) {
    const have = new Set(out.map(o => o.rel.toLowerCase()))
    for (const e of p.map.values()) {
      const m = e.name.match(PLACE)
      if (m && !have.has(m[1].toLowerCase())) out.push({ rel: m[1], packed: e.name })
    }
  }
  return out
}

// Games that keep sprites somewhere of their own: any folder whose pictures are
// mostly named after this game's Pokemon counts.
async function elsewhere(game, known, taken) {
  const root = path.join(game.dir, 'Graphics'), out = []
  const walk = async (dir, depth) => {
    const all = await fs.readdir(path.join(root, dir), { withFileTypes: true }).catch(() => [])
    const pics = all.filter(e => e.isFile() && /\.(png|gif)$/i.test(e.name) && !taken.has(`${dir}/${e.name}`))
    const likely = /front|back|battler|pok[eé]mon|sprite|icon|shiny/i.test(dir) && !/trainer|item|tile|anim|egg|foot|shadow/i.test(dir)
    const hits = dir ? pics.map(e => [e, plainName(e.name, known, likely)]).filter(h => h[1]) : []
    if (hits.length >= 5 && hits.length > pics.length / 2) {
      for (const [e, h] of hits) out.push({ rel: `${dir}/${e.name}`, path: path.join(root, dir, e.name), hit: { key: h.key, label: `${/back/i.test(dir) ? 'Back' : /icon/i.test(dir) ? 'Icon' : 'Front'}${/shiny/i.test(dir) ? ', shiny' : ''}${h.extra ? `, ${h.extra}` : ''}, ${dir.split('/').at(-1)}` } })
    }
    if (depth) for (const e of all) if (e.isDirectory()) await walk(dir ? `${dir}/${e.name}` : e.name, depth - 1)
  }
  await walk('', 4)
  return out
}
function plainName(file, known, numbers) {
  const m = file.replace(/\.\w+$/, '').match(/^(\d{3,4}|[A-Z][A-Z0-9_]*?)(?:_(\d+|shiny|female|shadow))?$/i)
  if (!m || (/^\d/.test(m[1]) && !numbers)) return null
  const key = known.get(/^\d/.test(m[1]) ? String(Number(m[1])) : m[1].toUpperCase())
  return key ? { key, extra: /^\d+$/.test(m[2] || '') ? `form ${m[2]}` : m[2] || '' } : null
}

const NEW = { front: 'Front', 'front shiny': 'Front, shiny', back: 'Back', 'back shiny': 'Back, shiny', icons: 'Icon', 'icons shiny': 'Icon, shiny' }

// Which Pokemon a file shows, and which of its pictures it is.
function identify(rel, known) {
  const [top, ...rest] = rel.split('/')
  const base = rest.at(-1).replace(/\.\w+$/, '')
  if (/^ebdx$/i.test(top)) {
    const kind = { front: 'Front', frontshiny: 'Front, shiny', back: 'Back', backshiny: 'Back, shiny' }[rest[1]?.toLowerCase()]
    const m = kind && base.match(/^(\d+|[A-Z][A-Z0-9_]*?)(?:_(\d+|shadow))?$/i)
    const key = m && (known.get(base.toUpperCase()) || known.get(/^\d/.test(m[1]) ? String(Number(m[1])) : m[1].toUpperCase()))
    if (!key) return null
    const form = known.has(base.toUpperCase()) ? '' : /^\d+$/.test(m[2] || '') ? `form ${m[2]}` : m[2]
    return { key, label: [kind, ...rest.slice(2, -1).map(d => d.toLowerCase()), form, 'EBDX'].filter(Boolean).join(', ') }
  }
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

// Infinite Fusion counts by number, and keeps fusions as lists inside lists.
function fusionFlags(dex) {
  const pick = n => M.list(n).flatMap((x, i) => (x.v === true ? [i] : []))
  const pairs = n => M.list(n).flatMap((row, head) => pick(row).map(body => `B${body}H${head}`))
  const triples = n => flags(n) || []
  if (!M.iv(dex, '@seen_standard')) return null
  return {
    seen: [...pick(M.iv(dex, '@seen_standard')).map(String), ...triples(M.iv(dex, '@seen_triple'))], owned: [...pick(M.iv(dex, '@owned_standard')).map(String), ...triples(M.iv(dex, '@owned_triple'))],
    fusedSeen: pairs(M.iv(dex, '@seen_fusion')), fusedOwned: pairs(M.iv(dex, '@owned_fusion'))
  }
}

function progress(buf) {
  const { trainer, info } = saves.read(buf)
  const src = M.iv(trainer, '@pokedex')
  const f = fusionFlags(src)
  if (f) return { name: info.name, ...f }
  const seen = flags(M.iv(src, '@seen')) || flags(M.iv(trainer, '@seen'))
  const owned = flags(M.iv(src, '@owned')) || flags(M.iv(trainer, '@owned'))
  if (!seen && !owned) return null
  return { name: info.name, seen: seen || [], owned: owned || [] }
}

const order = l => ['Front', 'Back', 'Icon'].findIndex(k => l.startsWith(k)) * 100 + l.replace(', EBDX', '').split(',').length * 2 - l.endsWith('EBDX')
function arrange(e) {
  e.pics.sort((a, b) => order(a.label) - order(b.label) || a.label.localeCompare(b.label, undefined, { numeric: true }))
  e.main = e.pics.findIndex(p => /^Front(, EBDX)?$/.test(p.label))
  if (e.main < 0) e.main = e.pics.length ? 0 : -1
  return e
}

async function read(game, saveDir, originals) {
  const list = await species(game)
  const known = new Map()
  for (const s of list) for (const k of [s.key, s.internal]) if (k) known.set(k.toUpperCase(), s.key)
  // Numbered files belong to named species too, as long as nothing else claims the number.
  for (const s of list) if (!known.has(String(s.num))) known.set(String(s.num), s.key)
  const by = new Map(list.map(s => [s.key, { ...s, pics: [] }]))
  const fused = await fusion.detect(game)
  const changedIn = new Map(), taken = new Set()
  const put = async (p, hit) => {
    const dir = path.posix.dirname(p.rel)
    if (!changedIn.has(dir)) changedIn.set(dir, new Set(await fs.readdir(path.join(originals, dir)).catch(() => [])))
    taken.add(p.rel)
    by.get(hit.key).pics.push({ rel: p.rel, path: p.path, packed: p.packed, label: hit.label, changed: changedIn.get(dir).has(path.posix.basename(p.rel)) })
  }
  for (const p of await pictures(game)) {
    if (fused && /^Battlers\//i.test(p.rel)) continue
    const hit = identify(p.rel, known)
    if (hit) await put(p, hit)
  }
  const extra = {}
  if (fused) {
    const F = (await D.load(game)).fusion
    for (const e of by.values()) for (const p of await fusion.basePics(game, F, e.num)) await put(p, { key: e.key, label: p.label }).then(() => Object.assign(by.get(e.key).pics.at(-1), { cell: p.cell }))
    extra.fusion = { max: F.max }
  } else if (![...by.values()].some(e => e.pics.some(p => p.label.startsWith('Front')))) {
    for (const p of await elsewhere(game, known, taken)) await put(p, p.hit)
  }
  for (const e of by.values()) arrange(e)
  const files = []
  for (const f of saveDir ? await saves.saveFiles(saveDir) : []) {
    try { const p = progress(await fs.readFile(path.join(saveDir, f.file))); if (p) files.push({ file: f.file, ...p }) } catch {}
  }
  if (fused) for (const e of by.values()) e.internal ??= String(e.num)
  return { entries: [...by.values()].sort((a, b) => a.num - b.num), saves: files, ...extra }
}

module.exports = { read, packedFile, species, identify, progress, fromMessages, arrange }
const fusion = require('./fusion')
