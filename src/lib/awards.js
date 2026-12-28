'use strict'
// Achievements. Each game gets its own set, made from what is in that game: its
// places, its Pokemon, its number of gym badges. Progress is read from its saves.
const fs = require('fs/promises')
const path = require('path')
const M = require('./marshal')
const saves = require('./saves')
const { dataFile } = require('./gamefiles')

const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0; return h }

// What one save says about the journey so far.
function facts(buf) {
  const { roots, trainer, info } = saves.read(buf), r = roots[0]
  const world = r.t === '{' ? M.get(r, 'global_metadata') || M.get(r, 'global') : roots.find(n => n?.t === 'o' && /GlobalMetadata/.test(n.cls))
  const went = M.iv(world, '@visitedMaps'), stats = r.t === '{' ? M.get(r, 'stats') : null
  const visited = !went ? [] : went.t === '[' ? went.v.flatMap((n, i) => (n.v === true ? [i] : [])) : (went.v || []).filter(([, v]) => v.v === true).map(([k]) => k.v)
  if (info.map) visited.push(info.map)
  const champion = (M.num(M.iv(world, '@hallOfFameLastNumber')) || 0) > 0 || (M.num(M.iv(stats, '@hall_of_fame_entry_count')) || 0) > 0
  const party = info.party.filter(p => !p.egg)
  return { badges: info.badges, slots: M.list(M.iv(trainer, '@badges')).length, seconds: info.seconds || 0, money: info.money || 0, party: party.length, level: Math.max(0, ...party.map(p => p.level || 0)), shiny: party.some(p => p.shiny), champion, visited }
}

// Places worth a badge: named after what they are, each counted once.
const KINDS = [['town', /\b(town|city|village|hamlet|metropolis|port|harbou?r)\b/i], ['cave', /\b(cave|cavern|tunnel|mine|grotto|den|ruins?|crypt|temple|tomb)\b/i], ['forest', /\b(forest|woods?|jungle|grove|garden|marsh|swamp)\b/i], ['tower', /\b(tower|castle|palace|mansion|lighthouse|fortress|citadel)\b/i], ['sea', /\b(island|isle|beach|bay|sea|coast|lake|falls|cove|reef)\b/i], ['peak', /\b(mount|mt\.?|mountain|peak|summit|volcano|canyon|cliffs?|desert)\b/i]]
async function places(game) {
  const b = await dataFile(game, 'MapInfos.rxdata').catch(() => null)
  if (!b) return []
  const [root] = M.parseAll(b), by = new Map()
  for (const [k, n] of root.t === '{' ? root.v : []) {
    const name = (M.text(M.iv(n, '@name')) || '').replace(/\\[a-z]+\[[^\]]*\]/gi, '').trim(), kind = KINDS.find(([, re]) => re.test(name))?.[0]
    if (!kind || name.length > 30 || /\d|[()[\]{}_]|test|debug|copy|template|old|unused|interior|inside|house|gym|mart|cent(er|re)|gate|floor|room|basement/i.test(name)) continue
    const key = name.toLowerCase(); if (!by.has(key)) by.set(key, { name, kind, ids: [] }); by.get(key).ids.push(k.v)
  }
  return [...by.values()]
}
function spread(list, n) { // evenly through the game, first and last included
  if (list.length <= n) return list
  return Array.from({ length: n }, (_, i) => list[Math.round(i * (list.length - 1) / (n - 1))])
}

const HOUR = 3600
const most = (all, k) => Math.max(0, ...all.map(s => s[k] || 0))
const step = (n, max) => (n > 0 && n <= max)

// g: the game on the shelf. dex: what dex.read returned. all: facts of each save.
function make(g, { dex = { entries: [], saves: [] }, all = [], land = [] } = {}) {
  const out = [], add = (id, name, how, glyph, tier, have, need, more) => out.push({ id, name, how, glyph, tier, have: Math.min(have, need), need, ...more })
  const secs = Math.max(g.playSeconds || 0, most(all, 'seconds'))
  add('start', 'First steps', 'Play for the first time', 'boot', 0, g.sessions || secs ? 1 : 0, 1)
  for (const [i, h, name] of [[0, 1, 'Settling in'], [0, 5, 'On the road'], [1, 20, 'Seasoned traveler'], [2, 60, 'A second home']]) add(`time${h}`, name, `Play for ${h} hour${h > 1 ? 's' : ''}`, 'clock', i, Math.floor(secs / HOUR * 10) / 10, h)
  if (g.system) { add('again', 'Back for more', 'Play on 10 different occasions', 'heart', 1, g.sessions || 0, 10); if (!dex.entries.length) return out }

  const slots = g.system ? most(all, 'slots') : Math.min(40, Math.max(8, most(all, 'slots'))), won = most(all, 'badges')
  if (slots) for (const [n, name, t] of [[1, 'First victory', 0], [Math.round(slots / 2), 'Halfway there', 1], [slots, 'Every last leader', 2]]) add(`gym${n}`, name, n === 1 ? 'Win a gym badge' : `Win ${n} gym badges`, 'gym', t, won, n)
  if (!g.system) add('champion', 'Hall of Fame', 'Finish the Pokémon League', 'crown', 2, all.some(s => s.champion) ? 1 : 0, 1)

  const total = dex.entries.length, own = new Set(dex.saves.flatMap(s => s.owned)), met = new Set(dex.saves.flatMap(s => s.seen)), has = (set, e) => set.has(e.key) || set.has(e.internal)
  const caught = dex.entries.filter(e => has(own, e)).length, seen = dex.entries.filter(e => has(met, e) || has(own, e)).length
  if (total) {
    for (const [n, name, t] of [[10, 'Good start', 0], [50, 'Collector', 1], [150, 'Curator', 1]]) if (step(n, total * 0.7)) add(`own${n}`, name, `Catch ${n} different Pokémon`, 'ball', t, caught, n)
    const half = Math.ceil(total / 2)
    add('seenhalf', 'Field researcher', `See half of this game's Pokémon (${half})`, 'eye', 1, seen, half)
    add('ownall', 'Living encyclopedia', `Catch all ${total}`, 'ball', 3, caught, total)
    // Three Pokemon of this game to look for, always the same three.
    const r = hash(g.iniTitle || g.title), part = Math.floor(total / 3) || 1
    for (let i = 0; i < 3 && i < total; i++) {
      const e = dex.entries[Math.min(total - 1, i * part + (r >>> (i * 7)) % part)]
      if (!e || out.some(a => a.id === `mon${e.key}`)) continue
      const p = e.pics?.[e.main]
      add(`mon${e.key}`, e.name, `Catch ${e.name}`, 'mon', i, has(own, e) ? 1 : 0, 1, { secret: !has(met, e) && !has(own, e), pic: p && (/^Front/.test(p.label) || !p.label) ? p : p || null })
    }
  }
  if (dex.fusion) { const n = new Set(dex.saves.flatMap(s => s.fusedOwned || [])).size; for (const [k, name, t] of [[1, 'Two in one', 0], [25, 'Splicer', 1], [100, 'Mad scientist', 2]]) add(`fuse${k}`, name, k === 1 ? 'Catch or make a fusion' : `Own ${k} different fusions`, 'fuse', t, n, k) }
  const walked = new Set(all.flatMap(s => s.visited))
  for (const [i, p] of spread(land, 6).entries()) { const been = p.ids.some(k => walked.has(k)); add(`map${p.ids[0]}`, p.name, `Reach ${p.name}`, p.kind, i < 2 ? 0 : i < 4 ? 1 : 2, been ? 1 : 0, 1, { secret: !been, place: true }) }
  add('team', 'Full house', 'Travel with six Pokémon', 'team', 0, most(all, 'party'), 6)
  add('lv50', 'Growing strong', 'Raise a Pokémon to level 50', 'up', 1, most(all, 'level'), 50); add('lv100', 'As far as it goes', 'Raise a Pokémon to level 100', 'up', 2, most(all, 'level'), 100)
  add('rich', 'Money bags', 'Hold $100,000', 'coin', 1, most(all, 'money'), 100000)
  add('shiny', 'A different color', 'Travel with a shiny Pokémon', 'spark', 2, all.some(s => s.shiny) ? 1 : 0, 1)
  add('trade', 'Far from home', 'Trade a Pokémon with another game', 'trade', 1, g.trades || 0, 1)
  return out
}

async function read(g, saveDir, dex) {
  const all = dex?.facts ? [{ visited: [], ...dex.facts }] : []
  for (const f of !g.system && saveDir ? await saves.saveFiles(saveDir) : []) try { all.push(facts(await fs.readFile(path.join(saveDir, f.file)))) } catch {}
  return make(g, { dex, all, land: g.system ? [] : await places(g).catch(() => []) })
}
// Writes down when something was earned. It stays earned, even if the save is gone.
function settle(g, list, now = Date.now()) {
  const had = g.awards || {}, fresh = list.filter(a => a.have >= a.need && !had[a.id])
  if (fresh.length) g.awards = { ...had, ...Object.fromEntries(fresh.map(a => [a.id, now])) }
  return fresh
}
module.exports = { read, make, facts, places, settle }
