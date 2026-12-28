'use strict'
// Trades one Pokemon for another between two saves, whichever games they come from.
// Each arrival is built in the layout of the save it enters: the Pokemon leaving
// that save shows the layout, and the game's own data gives the numbers.
const M = require('./marshal')
const saves = require('./saves')
const D = require('./gamedata')
const { make } = M

const BALLS = 'POKEBALL GREATBALL SAFARIBALL ULTRABALL MASTERBALL NETBALL DIVEBALL NESTBALL REPEATBALL TIMERBALL LUXURYBALL PREMIERBALL DUSKBALL HEALBALL QUICKBALL CHERISHBALL FASTBALL LEVELBALL LUREBALL HEAVYBALL LOVEBALL FRIENDBALL MOONBALL SPORTBALL'.split(' ')
const nice = s => String(s).toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
const yes = n => n?.v === true

// ---- reading -----------------------------------------------------------------

function open(buf) {
  const s = saves.read(buf)
  if (!M.writeAll(s.roots).equals(buf)) throw new Error('This save has something in it that can\'t be rewritten safely, so it can\'t be used for trading')
  const storage = M.get(s.roots[0], 'storage_system') || M.get(s.roots[0], 'storage') || s.roots.find(n => n.cls === 'PokemonStorage')
  const boxes = M.list(M.iv(storage, '@boxes'))
  return { ...s, boxes, party: M.iv(s.trainer, '@party'), utf8: !!M.iv(s.trainer, '@name')?.wrapped }
}
const spot = (s, box, slot) => { const l = box < 0 ? s.party : M.iv(s.boxes[box], '@pokemon'); const n = M.list(l)[slot]; return n?.t === 'o' ? { list: l, node: n } : null }

// One Pokemon in plain terms, whichever version wrote it.
function read(n, data) {
  const g = k => M.iv(n, k)
  const old = data.kind === 'old'
  const word = (node, table) => M.text(node) || (old && M.num(node) ? data.numbers[table].get(M.num(node)) || null : null)
  const id = word(g('@species'), 'species')
  const form = M.num(g('@forced_form')) ?? M.num(g('@form')) ?? 0
  const sp = id && D.species(data, id, form)
  const pid = M.num(g('@personalID')) || 0
  const exp = M.num(g('@exp'))
  const level = M.num(g('@level')) ?? (sp && exp != null ? D.levelAt(sp.growth, exp) : null)
  const six = (k, names) => { const a = g(k); return a?.t === '[' ? Object.fromEntries(D.OLD_STATS.map((s, i) => [s, M.num(a.v[i]) || 0])) : Object.fromEntries(names.map(s => [s, a?.t === '{' ? M.num(M.get(a, s)) || 0 : 0])) }
  const owner = g('@owner')
  const ot = owner?.ivars
    ? { id: M.num(M.iv(owner, '@id')) || 0, name: M.text(M.iv(owner, '@name')) || '', gender: M.num(M.iv(owner, '@gender')) ?? 2, language: M.num(M.iv(owner, '@language')) ?? 2 }
    : { id: M.num(g('@trainerID')) || 0, name: M.text(g('@ot')) || '', gender: M.num(g('@otgender')) ?? 2, language: M.num(g('@language')) ?? 2 }
  let gender = M.num(g('@gender')) ?? M.num(g('@genderflag'))
  const chance = D.FEMALE[sp?.gender]
  if (gender == null) gender = chance === null ? 2 : chance === undefined ? null : (pid & 255) < chance ? 1 : 0
  const nat = g('@nature') ? M.text(g('@nature')) : null
  const flag = M.num(g('@natureflag'))
  let shiny = g('@shiny')?.v ?? g('@shinyflag')?.v
  if (typeof shiny !== 'boolean') { const x = Number((BigInt(pid) ^ BigInt(ot.id)) & 0xffffffffn); shiny = ((x & 0xffff) ^ (x >>> 16)) < (old ? 8 : 16) }
  const name = M.text(g('@name'))
  return {
    id, sp, form, pid, level, exp, gender, shiny, ot,
    egg: (M.num(g('@steps_to_hatch')) ?? M.num(g('@eggsteps')) ?? 0) > 0, steps: M.num(g('@steps_to_hatch')) ?? M.num(g('@eggsteps')) ?? 0,
    nature: nat || D.NATURES[flag ?? pid % 25], natureForStats: M.text(g('@nature_for_stats')),
    ability: M.num(g('@ability_index')) ?? M.num(g('@abilityflag')) ?? pid & 1, abilityId: M.text(g('@ability')),
    nickname: name && name !== sp?.name && name !== '' ? name : null, item: word(g('@item'), 'item'),
    ball: M.text(g('@poke_ball')) || BALLS[M.num(g('@ballused')) ?? 0] || 'POKEBALL',
    moves: M.list(g('@moves')).map(m => ({ id: word(M.iv(m, '@id'), 'move'), pp: M.num(M.iv(m, '@pp')) || 0, up: M.num(M.iv(m, '@ppup')) || 0 })).filter(m => m.id),
    iv: six('@iv', D.STATS), ev: six('@ev', D.STATS), maxed: g('@ivMaxed')?.t === '{' ? D.STATS.filter(s => yes(M.get(g('@ivMaxed'), s))) : [],
    fused: !!g('@fused') && g('@fused').t !== '0', mail: !!g('@mail') && g('@mail').t !== '0',
    shadow: yes(g('@shadow')) || (M.num(g('@heart_gauge')) || 0) > 0 || (M.num(g('@heartgauge')) || 0) > 0
  }
}

function view(s, data) {
  const one = (n, slot) => {
    if (n?.t !== 'o') return null
    const m = read(n, data)
    return { slot, species: m.id, form: m.form, name: m.egg ? 'Egg' : m.sp?.name || nice(m.id || 'Unknown'), nickname: m.egg ? null : m.nickname, level: m.level, shiny: m.shiny, gender: m.gender, egg: m.egg, item: m.item && (data.items.get(m.item)?.name || nice(m.item)), known: !!m.sp }
  }
  return {
    trainer: s.info.name,
    party: M.list(s.party).map(one).filter(Boolean),
    boxes: s.boxes.map((b, i) => ({ index: i, name: M.text(M.iv(b, '@name')) || `Box ${i + 1}`, mons: M.list(M.iv(b, '@pokemon')).map(one).filter(Boolean) }))
  }
}

// ---- can it go? --------------------------------------------------------------

// The species' name in the other game, or null when it does not exist there.
function counterpart(m, from, to) {
  const h = D.halves(m.id)
  if (h && from.fusion) {
    if (!to.fusion) return null
    const there = n => { const k = from.fusion.byNum.get(n)?.id; const t = k && to.species.get(k); return t && !t.form && t.num <= to.fusion.max ? t.num : null }
    const body = there(h.body), head = there(h.head)
    return body && head ? `B${body}H${head}` : null
  }
  return to.species.has(m.id) ? m.id : null
}

function check(m, from, to, toTitle) {
  const what = m.sp?.name || nice(m.id || 'This Pokémon')
  const no = reason => ({ ok: false, reason })
  if (!m.sp) return no('The launcher can\'t tell which Pokémon this is')
  if (m.shadow) return no('Shadow Pokémon can\'t be traded')
  if (m.fused) return no(`${what} has another Pokémon joined to it. Separate them in the game first`)
  const id = counterpart(m, from, to)
  if (!id) return no(`${what} doesn't exist in ${toTitle}`)
  if (m.form && !D.halves(id)) {
    const here = from.species.has(`${m.id}_${m.form}`), there = to.species.has(`${m.id}_${m.form}`)
    if (!there && (here || to.kind === 'old' || from.kind === 'old')) return no(`This form of ${what} doesn't exist in ${toTitle}`)
  }
  const sp = D.species(to, id, m.form)
  if (!sp?.base) return no(`${toTitle}'s data for ${what} can't be read`)
  if (!m.level || m.level > 100) return no(`${what}'s level can't be carried over`)
  if (D.expAt(sp.growth, 5) == null) return no(`${toTitle} uses its own experience rules for ${what}`)
  const notes = []
  if (m.item && !to.items.has(m.item)) notes.push(`${from.items.get(m.item)?.name || nice(m.item)} doesn't exist there, so ${what} arrives without it. Take it off in the game first if you want to keep it`)
  if (m.mail) notes.push('Its mail is lost')
  const gone = m.moves.filter(x => !to.moves.has(x.id))
  if (gone.length) notes.push(`${gone.map(x => from.moves.get(x.id)?.name || nice(x.id)).join(', ')} ${gone.length > 1 ? 'don\'t' : 'doesn\'t'} exist there and will be forgotten`)
  if (gone.length === m.moves.length && !learnable(sp, m.level, to).length) return no(`None of ${what}'s moves exist in ${toTitle}`)
  return { ok: true, id, notes }
}
const learnable = (sp, level, to) => [...new Set(sp.moves.filter(([l, id]) => l <= level && to.moves.has(id)).map(x => x[1]))].slice(-4)

// ---- building the arrival ----------------------------------------------------

function stats(sp, m, nature, data) {
  const up = [1, 1, 1, 1, 1].map(() => 100), n = Math.max(0, D.NATURES.indexOf(nature))
  if (Math.floor(n / 5) !== n % 5) { up[Math.floor(n / 5)] = 110; up[n % 5] = 90 }
  const out = {}
  D.OLD_STATS.forEach((s, i) => {
    const iv = m.maxed.includes(s) && data.kind === 'new' ? 31 : m.iv[s]
    const core = Math.floor((sp.base[s] * 2 + iv + Math.floor(m.ev[s] / 4)) * m.level / 100)
    out[s] = s === 'HP' ? (sp.base.HP === 1 ? 1 : core + m.level + 10) : Math.floor((core + 5) * up[i - 1] / 100)
  })
  return out
}

function evolution(m, sp, other, data) {
  if (m.egg || m.item === 'EVERSTONE') return null
  const h = new Date().getHours(), day = h >= 5 && h < 20
  for (const e of sp.evos) {
    if (!e.to || !data.species.has(e.to)) continue
    const go = { Trade: true, TradeMale: m.gender === 0, TradeFemale: m.gender === 1, TradeDay: day, TradeNight: !day, TradeItem: m.item && m.item === e.with, TradeSpecies: other.id === e.with && other.item !== 'EVERSTONE' }[e.how]
    if (go) return { to: e.to, eats: e.how === 'TradeItem' }
  }
  return null
}

// A copy of plain data (numbers, words and lists). Anything richer is left behind.
function plain(n, depth = 0) {
  if (!n || depth > 5) return null
  if (['0', 'T', 'F', 'i', ':', 'l', 'f'].includes(n.t)) return { ...n }
  if (n.t === '"') return { ...n, ivars: { ...n.ivars } }
  const all = l => { const c = l.map(x => plain(x, depth + 1)); return c.some(x => !x) ? null : c }
  if (n.t === '[' && !n.sub) { const v = all(n.v); return v && make.arr(v) }
  if (n.t === '{' && !n.sub) { const v = n.v.map(p => all(p)); return v.some(x => !x) ? null : make.hash(v) }
  return null
}
const empty = n => (n.t === 'i' ? make.int(0) : n.t === 'T' || n.t === 'F' ? make.bool(false) : n.t === '[' ? make.arr([]) : n.t === '{' ? make.hash([]) : make.nil())

// `shape` is the Pokemon being given up; `n` and `m` are the one arriving.
function build({ n, m, id, shape, other, from, to, save, fromTitle }) {
  const old = to.kind === 'old'
  let sp = D.species(to, id, m.form), item = to.items.has(m.item) ? m.item : null
  const evo = evolution({ ...m, item }, sp, other, to)
  if (evo) { sp = D.species(to, evo.to, m.form) || sp; if (evo.eats) item = null }
  const finalId = evo ? evo.to : id
  const str = s => make.str(s, save.utf8)
  const word = (table, w) => (old ? make.int(to[table].get(w)?.num || 0) : make.sym(w))

  const iv = {}
  const sameLayout = from.kind === to.kind
  for (const [k, v] of Object.entries(shape.ivars)) {
    if (k === '@species_data') continue // a cached copy that the game makes again
    const theirs = sameLayout && plain(n.ivars[k])
    iv[k] = theirs || (/scale/i.test(k) ? make.nil() : empty(v))
  }
  const set = (k, v, always) => { if (always || k in shape.ivars) iv[k] = v }
  const nature = D.NATURES.includes(m.nature) || (!old && from.kind === 'new') ? m.nature : 'HARDY'
  const lone = { AlwaysMale: 0, AlwaysFemale: 1, Genderless: 2 }[sp.gender]
  const gender = lone ?? (m.gender === 2 || m.gender == null ? null : m.gender)
  const s = stats(sp, m, (!old && m.natureForStats) || nature, to)
  if (to.fusion && m.abilityId === 'WONDERGUARD') s.HP = 1

  // Experience: the same share of the way to the next level.
  const share = m.exp != null && m.sp.growth && D.expAt(m.sp.growth, m.level + 1) ? (m.exp - D.expAt(m.sp.growth, m.level)) / (D.expAt(m.sp.growth, m.level + 1) - D.expAt(m.sp.growth, m.level)) : 0
  const floor = D.expAt(sp.growth, m.level), next = D.expAt(sp.growth, m.level + 1)
  const exp = m.level >= 100 ? floor : m.sp.growth === sp.growth && m.exp != null ? Math.max(floor, Math.min(next - 1, m.exp)) : Math.min(next - 1, floor + Math.floor(Math.max(0, Math.min(1, share || 0)) * (next - floor)))

  set('@species', word('species', finalId), true)
  set('@form', make.int(m.form)); set('@forced_form', make.nil()); set('@time_form_set', make.nil()); set('@formTime', make.nil())
  set('@exp', make.int(exp), true); set('@level', make.int(m.level))
  set('@personalID', make.int(m.pid), true)
  set('@name', m.nickname ? str(m.nickname) : old ? str(sp.name) : make.nil(), true)
  set('@item', item ? word('items', item) : old ? make.int(0) : make.nil(), true)
  set('@mail', make.nil()); set('@fused', make.nil())
  set('@happiness', make.int(m.egg ? M.num(n.ivars['@happiness']) || 70 : sp.happiness), true)

  // Moves, in the way this save writes them
  const sample = findMove(save) || { cls: old ? 'PBMove' : 'Pokemon::Move', ivars: { '@id': 0, '@ppup': 0, '@pp': 0 } }
  const move = (w, pp, up) => {
    const o = {}
    for (const k of Object.keys(sample.ivars)) o[k] = k === '@id' ? (w ? word('moves', w) : make.int(0)) : k === '@pp' ? make.int(pp) : k === '@ppup' ? make.int(up) : empty(sample.ivars[k])
    return { t: 'o', cls: sample.cls, ivars: o }
  }
  let keep = m.moves.filter(x => to.moves.has(x.id))
  if (!keep.length) keep = learnable(sp, m.level, to).map(x => ({ id: x, pp: to.moves.get(x).pp || 5, up: 0 }))
  keep = keep.slice(0, 4).map(x => { const full = to.moves.get(x.id).pp; return move(x.id, full ? full + Math.floor(full / 5) * x.up : x.pp, x.up) })
  while (old && keep.length < 4) keep.push(move(null, 0, 0))
  set('@moves', make.arr(keep), true)
  const first = k => { if (k in shape.ivars) iv[k] = make.arr(m.moves.filter(x => to.moves.has(x.id)).map(x => word('moves', x.id))) }
  first('@first_moves'); first('@firstmoves')

  // IVs and EVs: a list in fixed order, or a table by name
  const six = (k, v) => set(k, shape.ivars[k]?.t === '{' ? make.hash(D.STATS.map(x => [make.sym(x), make.int(v[x])])) : make.arr(D.OLD_STATS.map(x => make.int(v[x]))))
  six('@iv', m.iv); six('@ev', m.ev)
  if (shape.ivars['@ivMaxed']?.t === '{') iv['@ivMaxed'] = make.hash(m.maxed.map(x => [make.sym(x), make.bool(true)]))

  // Who caught it stays the same, so it counts as traded there
  if (shape.ivars['@owner']?.ivars) {
    const o = {}
    for (const k of Object.keys(shape.ivars['@owner'].ivars)) o[k] = { '@id': make.int(m.ot.id), '@name': str(m.ot.name), '@gender': make.int(m.ot.gender), '@language': make.int(m.ot.language) }[k] || make.nil()
    iv['@owner'] = { t: 'o', cls: shape.ivars['@owner'].cls, ivars: o }
  }
  set('@trainerID', make.int(m.ot.id), old); set('@ot', str(m.ot.name), old); set('@otgender', make.int(m.ot.gender), old); set('@language', make.int(m.ot.language))
  for (const k of ['@obtain_method', '@obtainMode']) set(k, make.int(2))
  for (const k of ['@obtain_map', '@obtainMap', '@hatched_map', '@hatchedMap']) set(k, make.int(0))
  for (const k of ['@obtain_text', '@obtainText']) set(k, str(fromTitle))
  for (const k of ['@obtain_level', '@obtainLevel']) set(k, make.int(m.level))
  set('@timeReceived', make.int(Math.floor(Date.now() / 1000)))

  set('@gender', gender == null ? make.nil() : make.int(gender)); set('@genderflag', gender === 0 || gender === 1 ? make.int(gender) : make.nil(), old)
  set('@shiny', make.bool(m.shiny)); set('@shinyflag', make.bool(m.shiny), old)
  set('@nature', make.sym(nature)); set('@natureflag', make.int(D.NATURES.indexOf(nature)), old)
  set('@nature_for_stats', !old && m.natureForStats ? make.sym(m.natureForStats) : make.nil())
  set('@ability_index', make.int(m.ability)); set('@abilityflag', make.int(m.ability), old)
  const fits = m.abilityId && !evo && to.abilities.has(m.abilityId) && [...sp.abilities, ...sp.hidden].includes(m.abilityId)
  set('@ability', fits ? make.sym(m.abilityId) : make.nil())
  if (!old) set('@poke_ball', make.sym(to.items.has(m.ball) ? m.ball : 'POKEBALL'))
  set('@ballused', make.int(Math.max(0, BALLS.indexOf(m.ball))))
  if (shape.ivars['@ribbons'] && (!iv['@ribbons'] || iv['@ribbons'].t !== '[' || !old)) iv['@ribbons'] = make.arr(M.list(iv['@ribbons']).filter(r => to.ribbons.has(r.v)))
  for (const k of ['@markings', '@pokerus']) if (iv[k] && iv[k].t !== shape.ivars[k].t && iv[k].t !== '0') iv[k] = empty(shape.ivars[k])

  set('@steps_to_hatch', make.int(m.steps)); set('@eggsteps', make.int(m.steps), old)
  set('@status', old || shape.ivars['@status']?.t === 'i' ? make.int(0) : make.sym('NONE')); set('@statusCount', make.int(0))
  for (const [k, v] of [['@hp', 'HP'], ['@totalhp', 'HP'], ['@attack', 'ATTACK'], ['@defense', 'DEFENSE'], ['@spatk', 'SPECIAL_ATTACK'], ['@spdef', 'SPECIAL_DEFENSE'], ['@speed', 'SPEED']]) set(k, make.int(s[v]), true)
  return { node: { t: 'o', cls: shape.cls, ivars: iv }, id: finalId, sp, evolvedFrom: evo ? D.species(to, id, m.form) : null, seen: evo ? [id, finalId] : [finalId] }
}

function findMove(s) {
  for (const n of [...M.list(s.party), ...s.boxes.flatMap(b => M.list(M.iv(b, '@pokemon')))]) { const x = M.list(M.iv(n, '@moves')).find(y => y.t === 'o'); if (x) return x }
  return null
}

// ---- the Pokedex of the game it arrives in -------------------------------------

function register(s, data, key) {
  const on = (list, i) => { if (list?.t !== '[') return; while (list.v.length <= i) list.v.push(make.nil()); list.v[i] = make.bool(true) }
  const mark = (table, k) => { const old = table?.t === '{' || table?.t === '}' ? table.v.find(p => p[0].v === k) : null; if (old) old[1] = make.bool(true); else if (table?.v) table.v.push([make.sym(k), make.bool(true)]) }
  const dex = M.iv(s.trainer, '@pokedex'), h = D.halves(key)
  const sp = D.species(data, key)
  if (data.kind === 'old') { on(M.iv(s.trainer, '@seen'), sp.num); on(M.iv(s.trainer, '@owned'), sp.num); return }
  if (M.iv(dex, '@seen_standard')) {
    for (const w of ['seen', 'owned']) {
      if (h) on(M.list(M.iv(dex, `@${w}_fusion`))[h.head], h.body)
      else if (sp.num > data.fusion.max) mark(M.iv(dex, `@${w}_triple`), key)
      else on(M.iv(dex, `@${w}_standard`), sp.num)
    }
    return
  }
  mark(M.iv(dex, '@seen'), key); mark(M.iv(dex, '@owned'), key)
}

// ---- the trade ---------------------------------------------------------------

// a and b: { save (from open), data, title, box, slot }
function plan(a, b) {
  const x = spot(a.save, a.box, a.slot), y = spot(b.save, b.box, b.slot)
  if (!x || !y) throw new Error('That Pokémon is no longer there')
  const mx = read(x.node, a.data), my = read(y.node, b.data)
  const go = check(mx, a.data, b.data, b.title), come = check(my, b.data, a.data, a.title)
  if (come.ok && strands(a.save, a.box, a.slot, my)) Object.assign(come, { ok: false, reason: 'The party would be left with only an Egg' })
  if (go.ok && strands(b.save, b.box, b.slot, mx)) Object.assign(go, { ok: false, reason: 'The party would be left with only an Egg' })
  return { x, y, mx, my, go, come }
}

function place(side, spotIn, r, egg) {
  spotIn.list.v[side.slot] = r.node
  if (!egg) for (const k of r.seen) register(side.save, side.data, k)
  const buf = M.writeAll(side.save.roots)
  const again = read(spot(open(buf), side.box, side.slot).node, side.data) // the new file must read back
  if (again.id !== r.id) throw new Error('The trade could not be written safely, so nothing was changed')
  return { buf, name: egg ? 'Egg' : r.sp.name, species: r.id, evolvedFrom: egg ? null : r.evolvedFrom?.name || null }
}

function swap(a, b) {
  const p = plan(a, b)
  if (!p.go.ok || !p.come.ok) throw new Error(p.go.reason || p.come.reason)
  const toB = build({ n: p.x.node, m: p.mx, id: p.go.id, shape: p.y.node, other: p.my, from: a.data, to: b.data, save: b.save, fromTitle: a.title })
  const toA = build({ n: p.y.node, m: p.my, id: p.come.id, shape: p.x.node, other: p.mx, from: b.data, to: a.data, save: a.save, fromTitle: b.title })
  return { a: place(a, p.x, toA, p.my.egg), b: place(b, p.y, toB, p.mx.egg) }
}

// ---- trading with someone else's computer ---------------------------------------
// Only plain facts about a Pokemon cross the line, never pieces of a save. The
// receiving side checks every one of them and builds the Pokemon itself.

const WORD = /^[A-Za-z0-9_]{1,40}$/
const label = (s, max) => String(s ?? '').normalize('NFC').replace(/[\p{C}\\<>]/gu, '').trim().slice(0, max)
const whole = (n, lo, hi, or) => (Number.isInteger(n) && n >= lo && n <= hi ? n : or)

// What to tell the other player about the Pokemon on offer.
function describe(side) {
  const x = spot(side.save, side.box, side.slot)
  if (!x) throw new Error('That Pokémon is no longer there')
  const m = read(x.node, side.data), d = side.data, what = m.sp?.name || nice(m.id || 'This Pokémon')
  if (!m.sp) throw new Error('The launcher can\'t tell which Pokémon this is')
  if (m.shadow) throw new Error('Shadow Pokémon can\'t be traded')
  if (m.fused) throw new Error(`${what} has another Pokémon joined to it. Separate them in the game first`)
  if (!m.level || m.level > 100) throw new Error(`${what}'s level can't be carried over`)
  const h = d.fusion && D.halves(m.id), half = n => d.fusion.byNum.get(n)?.id
  if (h && (!half(h.body) || !half(h.head))) throw new Error(`${what} can't be described to another game`)
  const { sp, ...rest } = m
  return {
    ...rest, kind: d.kind, name: sp.name, growth: sp.growth, halves: h ? [half(h.body), half(h.head)] : null,
    ownForm: !!m.form && d.species.has(`${m.id}_${m.form}`), itemName: m.item && (d.items.get(m.item)?.name || null),
    moves: m.moves.map(v => ({ ...v, name: d.moves.get(v.id)?.name || null })),
    happiness: M.num(x.node.ivars['@happiness']) ?? 70, title: side.title
  }
}

// Some names were spelled differently in older games, and Essentials kept whichever its version had.
const SAME = [['FAINTATTACK', 'FEINTATTACK'], ['VICEGRIP', 'VISEGRIP'], ['HIJUMPKICK', 'HIGHJUMPKICK'], ['SMELLINGSALT', 'SMELLINGSALTS'], ['PARLYZHEAL', 'PARALYZEHEAL'], ['XSPECIAL', 'XSPATK']]
function near(w, to) {
  if (!w || typeof w !== 'object') return w
  const as = (id, table) => (table.has(id) ? id : SAME.find(p => p.includes(id))?.find(x => table.has(x)) || id)
  return { ...w, item: as(w.item, to.items), moves: Array.isArray(w.moves) ? w.moves.map(m => (m && typeof m === 'object' ? { ...m, id: as(m.id, to.moves) } : m)) : w.moves }
}
// The same facts again, after checking, for a save that another program reads.
function clean(wire) {
  const { m, title } = accept(wire), t = label(wire.itemName, 30)
  const { sp, ...rest } = m
  return { ...rest, name: sp.name, growth: sp.growth, itemName: t || null, title }
}

// Turns what arrived into something safe, or throws.
function accept(w) {
  const bad = () => { throw new Error('The other player\'s Pokémon could not be read') }
  if (!w || typeof w !== 'object' || Array.isArray(w)) bad()
  const word = v => (typeof v === 'string' && WORD.test(v) ? v : null)
  const id = word(w.id), level = whole(w.level, 1, 100, 0)
  if (!id || !level || !['new', 'old'].includes(w.kind) || !D.GROWTH.includes(w.growth) || !label(w.name, 30)) bad()
  const pair = Array.isArray(w.halves) ? w.halves.slice(0, 2).map(word) : null
  if (pair && (pair.length < 2 || pair.includes(null))) bad()
  if (!!pair !== !!D.halves(id)) bad()
  const six = (o, max) => Object.fromEntries(D.STATS.map(s => [s, whole(o?.[s], 0, max, 0)]))
  const ev = six(w.ev, 252)
  if (Object.values(ev).reduce((a, b) => a + b, 0) > 510) for (const s of D.STATS) ev[s] = 0
  const nature = v => (D.NATURES.includes(v) ? v : null)
  const moves = (Array.isArray(w.moves) ? w.moves : []).slice(0, 4).filter(x => word(x?.id)).map(x => ({ id: x.id, name: label(x.name, 30) || null, pp: whole(x.pp, 0, 99, 0), up: whole(x.up, 0, 3, 0) }))
  const egg = w.egg === true, floor = D.expAt(w.growth, level), next = D.expAt(w.growth, Math.min(100, level + 1))
  const m = {
    id, level, form: whole(w.form, 0, 999, 0), pid: whole(w.pid, 0, 0xffffffff, 0), exp: whole(w.exp, floor, next, floor),
    gender: whole(w.gender, 0, 2, null), shiny: w.shiny === true, egg, steps: egg ? whole(w.steps, 1, 100000, 5000) : 0,
    ot: { id: whole(w.ot?.id, 0, 0xffffffff, 0), name: label(w.ot?.name, 16), gender: whole(w.ot?.gender, 0, 2, 2), language: whole(w.ot?.language, 0, 20, 2) },
    nature: nature(w.nature) || 'HARDY', natureForStats: nature(w.natureForStats), ability: whole(w.ability, 0, 5, 0), abilityId: word(w.abilityId),
    nickname: label(w.nickname, 16) || null, item: word(w.item), ball: word(w.ball) || 'POKEBALL', moves,
    iv: six(w.iv, 31), ev, maxed: Array.isArray(w.maxed) ? D.STATS.filter(s => w.maxed.includes(s)) : [], fused: false, shadow: false, mail: w.mail === true,
    sp: { name: label(w.name, 30), growth: w.growth }
  }
  // Just enough of the other game to answer the questions a trade asks of it
  const h = D.halves(id)
  const from = {
    kind: w.kind, items: new Map(m.item ? [[m.item, { name: label(w.itemName, 30) }]] : []), moves: new Map(moves.map(x => [x.id, { name: x.name }])),
    species: new Set(w.ownForm === true ? [`${id}_${m.form}`] : []), fusion: h ? { byNum: new Map([[h.body, { id: pair[0] }], [h.head, { id: pair[1] }]]) } : null
  }
  return { m, from, title: label(w.title, 60) || 'Another game', node: { t: 'o', ivars: { '@happiness': make.int(whole(w.happiness, 0, 255, 70)) } } }
}

const strands = (s, box, slot, arriving) => box < 0 && arriving.egg && !M.list(s.party).some((n, i) => i !== slot && n.t === 'o' && !((M.num(M.iv(n, '@steps_to_hatch')) ?? M.num(M.iv(n, '@eggsteps'))) > 0))

// Can what they offer come into this save, in place of the one chosen here?
function judge(side, wire) {
  const w = accept(near(wire, side.data)), r = check(w.m, w.from, side.data, side.title)
  if (r.ok && strands(side.save, side.box, side.slot, w.m)) return { ok: false, reason: 'The party would be left with only an Egg' }
  return r
}
function receive(side, wire) {
  const w = accept(near(wire, side.data)), v = judge(side, wire), x = spot(side.save, side.box, side.slot)
  if (!v.ok) throw new Error(v.reason)
  if (!x) throw new Error('That Pokémon is no longer there')
  const r = build({ n: w.node, m: w.m, id: v.id, shape: x.node, other: read(x.node, side.data), from: w.from, to: side.data, save: side.save, fromTitle: w.title })
  return place(side, x, r, w.m.egg)
}

module.exports = { counterpart, describe, accept, clean, judge, receive, open, view, read, check, plan, swap, spot }
