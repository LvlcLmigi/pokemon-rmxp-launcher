'use strict'
// The list of known games: names, other names, and the address of each one's own
// page. It comes with the launcher, and a newer copy is fetched about once a week.
const fs = require('fs/promises')
const path = require('path')
const { norm } = require('./scrape')

const HOME = 'https://raw.githubusercontent.com/LvlcLmigi/pokemon-rmxp-launcher/main/catalogue/'
const FILES = ['known.json', 'expo.json'], WEEK = 7 * 864e5

const address = u => typeof u === 'string' && /^https:\/\/[\w.-]+\//.test(u)
const usable = g => g && typeof g.t === 'string' && g.t.length < 300 && address(g.u) && (!g.m || (Array.isArray(g.m) && g.m.every(address))) && (!g.a || (Array.isArray(g.a) && g.a.every(a => typeof a === 'string')))
function read(text) {
  const d = JSON.parse(text)
  if (d.v !== 1 || !Array.isArray(d.games)) throw new Error('Not a game list')
  return d.games.filter(usable)
}

// "PokemonInfiniteFusion_v6.6-Windows" and "Pokémon Infinite Fusion" should meet.
const EXTRA = /\b(windows|win|win32|win64|x64|x86|pc|mac|linux|english|eng|spanish|french|german|full|final|patched|patch|update|updated|setup|release|build|fan|rpgxp|joiplay|android|preloaded|usa|europe|world|rev|gba|gbc|nds|rom|hack|edition|complete|fixed|hotfix|new|ver|v)\b/g
function key(s) {
  const spaced = String(s || '').replace(/\bversion ([23])$/i, '$1').replace(/[_+]+/g, ' ').replace(/([a-zé])([A-Z])/g, '$1 $2').replace(/([A-Za-z])-(?=[A-Za-z])/g, '$1 ')
  return norm(norm(spaced).replace(EXTRA, ' ')).replace(/^(pokemon|pkmn)(?=.{3})/, '').replace(/ /g, '')
}
const pairs = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1) } return m }
function alike(a, b) {
  if (a === b) return 1
  if (a.length < 3 || b.length < 3) return 0
  const x = pairs(a), y = pairs(b); let same = 0
  for (const [k, n] of x) same += Math.min(n, y.get(k) || 0)
  return 2 * same / (a.length + b.length - 2)
}

function prepare(games) {
  return games.map(g => {
    const names = [[key(g.t), 1]], head = g.t.replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').split(/\s*[:|–—~]\s*|\s+-\s+/)[0]
    if (head.length < g.t.length) names.push([key(head), 0.93])
    if (/ \/ /.test(head)) for (const part of head.split(' / ')) names.push([key(part), 0.93])
    const codes = []
    for (const a of g.a || []) if (a.startsWith('code:')) codes.push(a.slice(5)); else names.push([key(a), 1])
    return { g, codes, names: names.filter(n => n[0].length > (g.o ? 0 : 1)) }
  })
}

// What a shelved game may be called, surest first.
function clues(game) {
  const base = p => String(p || '').split(/[\\/]/).filter(Boolean).pop() || ''
  const file = base(game.exe).replace(/\.[^.]+$/, '')
  const all = game.system ? [[game.title, 1], [file, 1], [base(game.dir), 0.8]] : [[game.title, 1], [game.windowTitle, 1], [game.iniTitle, 1], [base(game.dir), 0.97], [/^game/i.test(file) ? '' : file, 0.95]]
  const out = new Map()
  for (const [s, w] of all) { const k = key(s); if (k && (out.get(k) || 0) < w) out.set(k, w) }
  return [...out]
}

// { hit } when there is no doubt, otherwise the closest few in { close }.
function find(game, ready) {
  const names = clues(game), code = game.romCode?.slice(0, 3), best = new Map()
  for (const e of ready) {
    if (e.g.o && !game.system) continue // an original game is never an RPG Maker game
    let score = 0
    for (const [mine, w] of names) for (const [theirs, v] of e.names) {
      let s = alike(mine, theirs)
      if (s < 1 && Math.min(mine.length, theirs.length) >= 5 && (mine.startsWith(theirs) || theirs.startsWith(mine))) s = Math.max(s, 0.72)
      if (s < 1) s = Math.min(s, 0.88)
      score = Math.max(score, s * w * v)
    }
    if (code && e.codes.includes(code)) score = Math.max(score, 0.6) // hacks keep the code of the game they were made from
    if (game.system && !e.g.o) score *= 0.99
    if (score >= 0.5 && score > (best.get(e.g.u + e.g.t)?.score || 0)) best.set(e.g.u + e.g.t, { score, g: e.g })
  }
  const list = [...best.values()].sort((a, b) => b.score - a.score || !!b.g.a - !!a.g.a || a.g.t.length - b.g.t.length), [top, next] = list
  const plain = ({ g }) => ({ t: g.t, u: g.u })
  // The hand-written list wins over a second page about the same game.
  if (top?.score >= 0.92 && (!next || next.g.u === top.g.u || next.score < top.score - 0.03 || (top.g.a && !next.g.a && key(next.g.t) === key(top.g.t)))) return { hit: plain(top), close: [] }
  return { hit: null, close: list.slice(0, 5).map(plain) }
}

class Catalogue {
  constructor(dir) { this.dir = path.join(dir, 'catalogue'); this.ready = null; this.at = 0 }
  async load() {
    if (this.ready) return this.ready
    const games = []
    for (const f of FILES) { // the fetched copy if there is one, or the one that came with the launcher
      for (const p of [path.join(this.dir, f), path.join(__dirname, '../../catalogue', f)]) try { games.push(...read(await fs.readFile(p, 'utf8'))); break } catch {}
    }
    return (this.ready = prepare(games))
  }
  // get: a function that fetches an address and gives back its text
  async refresh(get) {
    const mark = path.join(this.dir, 'fetched')
    try { if (Date.now() - (await fs.stat(mark)).mtimeMs < WEEK) return false } catch {}
    if (Date.now() - this.at < 36e5) return false
    this.at = Date.now()
    await fs.mkdir(this.dir, { recursive: true })
    for (const f of FILES) {
      const text = await get(HOME + f)
      if (text.length > 5e6 || !read(text).length) throw new Error('The game list looks wrong')
      await fs.writeFile(path.join(this.dir, f + '.tmp'), text); await fs.rename(path.join(this.dir, f + '.tmp'), path.join(this.dir, f))
    }
    await fs.writeFile(mark, ''); this.ready = null
    return true
  }
  async find(game) { return find(game, await this.load()) }
  // Every page of the game with this address, best first, or null if it is not listed.
  async pages(url) { const e = (await this.load()).find(e => e.g.u === url); return e ? [e.g.u, ...e.g.m || []] : null }
}
module.exports = { Catalogue, find, prepare, key, alike }
