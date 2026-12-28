'use strict'
// What a game knows about its Pokemon, moves and items, in one shape for every
// Essentials version. Newer games name things with symbols, older ones with numbers.
const fs = require('fs/promises')
const path = require('path')
const zlib = require('zlib')
const M = require('./marshal')
const { dataFile, scripts, exists } = require('./gamefiles')

const STATS = ['HP', 'ATTACK', 'DEFENSE', 'SPECIAL_ATTACK', 'SPECIAL_DEFENSE', 'SPEED']
const OLD_STATS = ['HP', 'ATTACK', 'DEFENSE', 'SPEED', 'SPECIAL_ATTACK', 'SPECIAL_DEFENSE']
const GROWTH = ['Medium', 'Erratic', 'Fluctuating', 'Parabolic', 'Fast', 'Slow']
const NATURES = 'HARDY LONELY BRAVE ADAMANT NAUGHTY BOLD DOCILE RELAXED IMPISH LAX TIMID HASTY SERIOUS JOLLY NAIVE MODEST MILD QUIET BASHFUL RASH CALM GENTLE SASSY CAREFUL QUIRKY'.split(' ')
const FEMALE = { AlwaysMale: 0, FemaleOneEighth: 32, Female25Percent: 64, Female50Percent: 128, Female75Percent: 192, FemaleSevenEighths: 224, AlwaysFemale: 256, Genderless: null }

const id = n => M.text(n) ?? (n && n.t === 'i' ? String(n.v) : null)
const ids = n => M.list(n).map(id).filter(Boolean)

// The experience needed to be at a level.
function expAt(growth, n) {
  const c = n ** 3
  if (n <= 1) return 0
  switch (growth) {
    case 'Medium': return c
    case 'Fast': return Math.floor(c * 4 / 5)
    case 'Slow': return Math.floor(c * 5 / 4)
    case 'Parabolic': return Math.floor(c * 6 / 5) - 15 * n * n + 100 * n - 140
    case 'Erratic':
      return Math.floor(n <= 50 ? c * (100 - n) / 50 : n <= 68 ? c * (150 - n) / 100 : n < 98 ? c * Math.floor((1911 - 10 * n) / 3) / 500 : c * (160 - n) / 100)
    case 'Fluctuating':
      return Math.floor(n <= 15 ? c * (24 + Math.floor((n + 1) / 3)) / 50 : n <= 35 ? c * (14 + n) / 50 : c * (32 + Math.floor(n / 2)) / 50)
    default: return null
  }
}
function levelAt(growth, exp) {
  if (expAt(growth, 5) == null) return null
  let n = 1
  while (n < 100 && expAt(growth, n + 1) <= exp) n++
  return n
}

async function readNew(game) {
  const b = await dataFile(game, 'species.dat')
  if (!b) return null
  const [root] = M.parseAll(b)
  if (root.t !== '{' || !root.v.some(([, n]) => n.t === 'o')) return null
  const species = new Map()
  for (const [, n] of root.v) {
    if (n.t !== 'o') continue
    const key = id(M.iv(n, '@id'))
    if (!key || species.has(key)) continue
    const stats = M.iv(n, '@base_stats')
    const types = M.iv(n, '@types') ? ids(M.iv(n, '@types')) : [id(M.iv(n, '@type1')), id(M.iv(n, '@type2'))].filter(Boolean)
    species.set(key, {
      id: key, num: M.num(M.iv(n, '@id_number')) || species.size + 1, form: M.num(M.iv(n, '@form')) || 0,
      name: M.text(M.iv(n, '@real_name')) || key,
      base: stats ? Object.fromEntries(STATS.map(s => [s, M.num(M.get(stats, s)) || 1])) : null,
      types: [...new Set(types)], growth: id(M.iv(n, '@growth_rate')), gender: id(M.iv(n, '@gender_ratio')),
      happiness: M.num(M.iv(n, '@happiness')) ?? 70,
      abilities: ids(M.iv(n, '@abilities')), hidden: ids(M.iv(n, '@hidden_abilities')),
      moves: M.list(M.iv(n, '@moves')).map(m => [M.num(m.v[0]) || 0, id(m.v[1])]),
      evos: M.list(M.iv(n, '@evolutions')).filter(e => e.t === '[' && e.v[3]?.v !== true).map(e => ({ to: id(e.v[0]), how: id(e.v[1]), with: id(e.v[2]) }))
    })
  }
  const table = async name => {
    const t = await dataFile(game, name)
    const s = new Map()
    if (t) for (const [k, n] of M.parseAll(t)[0].v || []) if (k.t === ':') s.set(k.v, { name: M.text(M.iv(n, '@real_name')) || k.v, pp: M.num(M.iv(n, '@total_pp')) })
    return s
  }
  const [items, moves, abilities, ribbons] = await Promise.all(['items.dat', 'moves.dat', 'abilities.dat', 'ribbons.dat'].map(table))
  return { kind: 'new', species, items, moves, abilities, ribbons }
}

// Constants.rxdata holds the lists that give each number its internal name.
async function constants(game) {
  const b = await dataFile(game, 'Constants.rxdata')
  const out = {}
  if (!b) return out
  for (const s of M.list(M.parseAll(b)[0])) {
    const t = zlib.inflateSync(s.v[2].v).toString('latin1')
    const map = out[M.text(s.v[1])] ||= new Map()
    for (const m of t.matchAll(/^\s*([A-Za-z]\w*)\s*=\s*(\d+)\s*$/gm)) map.set(Number(m[2]), m[1])
  }
  return out
}

// v16 and v17 keep 76 bytes for each species; v18 keeps a list for each.
async function readOld(game) {
  const C = await constants(game)
  if (!C.PBSpecies?.size || !C.PBMoves?.size) return null
  const names = new Map()
  try {
    const { fromMessages } = require('./dex')
    for (const s of fromMessages(await dataFile(game, 'messages.dat'), C.PBSpecies)) names.set(s.num, s.name)
  } catch {}
  const species = new Map()
  const blank = (n, key) => ({ id: key, num: n, form: 0, name: names.get(n) || key, moves: [], evos: [], types: [], abilities: [], hidden: [] })
  const genderOf = g => (g === 255 ? 'Genderless' : g === 254 ? 'AlwaysFemale' : g === 0 ? 'AlwaysMale' : g < 50 ? 'FemaleOneEighth' : g < 100 ? 'Female25Percent' : g < 160 ? 'Female50Percent' : g < 210 ? 'Female75Percent' : 'FemaleSevenEighths')
  const bin = await dataFile(game, 'dexdata.dat')
  if (bin && bin[0] !== 4 && bin.length % 76 === 0) {
    for (const [n, key] of C.PBSpecies) {
      const o = (n - 1) * 76
      if (n < 1 || o + 76 > bin.length) continue
      const type = i => C.PBTypes?.get(bin[o + i])
      species.set(key, { ...blank(n, key), base: Object.fromEntries(OLD_STATS.map((s, i) => [s, bin[o + 10 + i]])), types: [...new Set([type(8), type(9)].filter(Boolean))],
        growth: GROWTH[bin[o + 20]], gender: genderOf(bin[o + 18]), happiness: bin[o + 19] })
    }
    const ev = await dataFile(game, 'evolutions.dat')
    for (const s of ev ? species.values() : []) {
      const o = (s.num - 1) * 8
      if (o + 8 > ev.length) continue
      const at = ev.readUInt32LE(o), len = ev.readUInt32LE(o + 4)
      for (let i = at; i + 5 <= at + len && i + 5 <= ev.length; i += 5) {
        if (ev[i] & 0xC0) continue
        const how = { 5: 'Trade', 6: 'TradeItem', 25: 'TradeSpecies' }[ev[i]], par = ev.readUInt16LE(i + 1)
        if (how) s.evos.push({ how, to: C.PBSpecies.get(ev.readUInt16LE(i + 3)), with: how === 'TradeItem' ? C.PBItems?.get(par) : how === 'TradeSpecies' ? C.PBSpecies.get(par) : null })
      }
    }
  } else {
    const b = await dataFile(game, 'species.dat')
    const rows = b && b[0] === 4 ? M.list(M.parseAll(b)[0]) : []
    for (const [n, key] of C.PBSpecies) {
      const r = M.list(rows[n]), base = M.list(r[2]).map(M.num)
      if (base.length !== 6 || base.some(x => x == null) || GROWTH[M.num(r[4])] == null) continue
      species.set(key, { ...blank(n, key), base: Object.fromEntries(OLD_STATS.map((s, i) => [s, base[i]])), types: [...new Set([C.PBTypes?.get(M.num(r[0])), C.PBTypes?.get(M.num(r[1]))].filter(Boolean))],
        growth: GROWTH[M.num(r[4])], gender: genderOf(M.num(r[3]) ?? 127), happiness: M.num(r[8]) ?? 70 })
    }
  }
  if (!species.size) return null
  const flip = m => new Map([...m || []].filter(([n]) => n > 0).map(([n, k]) => [k, { num: n, name: k }]))
  return { kind: 'old', species, items: flip(C.PBItems), moves: flip(C.PBMoves), abilities: flip(C.PBAbilities), ribbons: new Map(), numbers: { item: C.PBItems || new Map(), move: C.PBMoves, species: C.PBSpecies } }
}

// ---- Infinite Fusion ---------------------------------------------------------

const isFusionGame = async game => {
  for (const d of ['Graphics/Battlers/spritesheets_autogen', 'Graphics/CustomBattlers']) if (await exists(path.join(game.dir, d))) return true
  return false
}
async function readFusion(game, species) {
  const src = await scripts(game).catch(() => '')
  const nums = [...species.values()].filter(s => !s.form).map(s => s.num).sort((a, b) => a - b)
  let run = 0
  for (const n of nums) if (n === run + 1) run = n
  const said = Number(src.match(/^\s*NB_POKEMON\s*=\s*(\d+)/m)?.[1])
  const split = [], natural = new Map(), special = new Map()
  const list = src.match(/SPLIT_NAMES\s*=\s*\[([\s\S]*?)\n\s*\]\s*\n/)
  for (const m of (list?.[1] || '').matchAll(/\[\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*\]/g)) split.push([m[1], m[2]])
  const nat = src.match(/NAT_DEX_MAPPING\s*=\s*\{([\s\S]*?)\}/)
  for (const m of (nat?.[1] || '').matchAll(/(\d+)\s*=>\s*(\d+)/g)) natural.set(Number(m[1]), Number(m[2]))
  const first = Number(src.match(/ZAPMOLCUNO_NB\s*=\s*(\d+)/)?.[1])
  if (first) for (const m of src.matchAll(/when\s+(?:Settings::)?ZAPMOLCUNO_NB\s*(?:\+\s*(\d+))?[^\n]*\n\s*return\s+sprintf\(base_path\s*\+\s*"([^"]+)"\)/g)) if (!special.has(first + Number(m[1] || 0))) special.set(first + Number(m[1] || 0), m[2])
  const max = said || run
  const byNum = new Map()
  for (const s of species.values()) if (!s.form && s.num <= max && !byNum.has(s.num)) byNum.set(s.num, s)
  return { max, split, natural, special, byNum }
}

const halves = key => { const m = /^B(\d+)H(\d+)$/.exec(key || ''); return m && { body: Number(m[1]), head: Number(m[2]) } }

// Puts two species together the way Infinite Fusion does.
function fuse(D, head, body) {
  const F = D.fusion, h = F?.byNum.get(head), b = F?.byNum.get(body)
  if (!h || !b) return null
  const main = (x, y) => Math.max(1, Math.floor(2 * x / 3) + Math.floor(y / 3))
  const base = h.base && b.base && {
    HP: main(h.base.HP, b.base.HP), ATTACK: main(b.base.ATTACK, h.base.ATTACK), DEFENSE: main(b.base.DEFENSE, h.base.DEFENSE),
    SPECIAL_ATTACK: main(h.base.SPECIAL_ATTACK, b.base.SPECIAL_ATTACK), SPECIAL_DEFENSE: main(h.base.SPECIAL_DEFENSE, b.base.SPECIAL_DEFENSE), SPEED: main(b.base.SPEED, h.base.SPEED)
  }
  const t1 = h.types[0] === 'NORMAL' && h.types[1] === 'FLYING' ? 'FLYING' : h.types[0]
  const t2 = !b.types[1] || b.types[1] === t1 ? b.types[0] : b.types[1]
  const part = (n, i) => F.split[F.natural.get(n) || n]?.[i]
  let pre = part(head, 0), post = part(body, 1)
  if (pre && post && pre.at(-1) === post[0]) pre = pre.slice(0, -1)
  const ab = [b.abilities[0], h.abilities[0]], a1 = b.abilities[1] || ab[0], a2 = h.abilities[1] || ab[1]
  return {
    id: `B${body}H${head}`, num: body * F.max + head, form: 0, head: h, body: b, name: pre && post ? pre + post : `${h.name} / ${b.name}`, base,
    types: [...new Set([t1, t2].filter(Boolean))], growth: ['Fast', 'Medium', 'Parabolic', 'Fluctuating', 'Erratic', 'Slow'].find(g => g === h.growth || g === b.growth) || 'Medium', gender: 'Genderless', happiness: h.happiness,
    abilities: ab, hidden: [a1, a2, b.hidden[0] || a1, h.hidden[0] || a2], moves: [...b.moves, ...h.moves], evos: []
  }
}

// ---- one place to ask --------------------------------------------------------

const cache = new Map()
async function load(game) {
  const st = f => fs.stat(path.join(game.dir, f)).then(s => s.mtimeMs, () => 0)
  const mark = (await Promise.all(['Data/species.dat', 'Data/dexdata.dat', 'Data/Constants.rxdata', 'Data/Scripts.rxdata', 'Game.rgssad'].map(st))).join()
  const old = cache.get(game.dir)
  if (old?.mark === mark) return old.data
  const data = (async () => {
    const d = await readNew(game).catch(() => null) || await readOld(game).catch(() => null)
    if (d && d.kind === 'new' && await isFusionGame(game)) d.fusion = await readFusion(game, d.species)
    return d
  })()
  cache.set(game.dir, { mark, data })
  if (cache.size > 6) cache.delete(cache.keys().next().value)
  return data
}
function species(D, key, form = 0) {
  const h = D.fusion && halves(key)
  if (h) return fuse(D, h.head, h.body)
  return (form && D.species.get(`${key}_${form}`)) || D.species.get(key) || null
}

module.exports = { load, constants, species, fuse, halves, expAt, levelAt, isFusionGame, STATS, OLD_STATS, NATURES, GROWTH, FEMALE }
