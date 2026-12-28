'use strict'
// Finds Pokemon pictures that a game keeps in folders, or under names, of its own.
const fs = require('fs/promises')
const { imageExt } = require('./library')

const bare = s => String(s ?? '').normalize('NFD').replace(/[♀]/g, 'f').replace(/[♂]/g, 'm').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
const NOT = /trainer|item|tile|character|follow|overworld|animation|(^|\/)eggs?(\/|$)|foot|shadow|panorama|fog|title|transition|window|picture|ball|type|weather|cry|cries|badge|map/i
const LIKELY = /front|back|battler|pok[eé]?mon|sprite|icon|shiny|(^|\/)mons?(\/|$)|dex/i
const KIND = { front: 'Front', fronts: 'Front', back: 'Back', backs: 'Back', icon: 'Icon', icons: 'Icon', mini: 'Icon', minis: 'Icon', party: 'Icon', box: 'Icon', menu: 'Icon' }
const MORE = { shiny: 'shiny', s: 'shiny', shinies: 'shiny', frontshiny: 'shiny', backshiny: 'shiny', female: 'female', f: 'female' }
const NOISE = new Set(['sprite', 'sprites', 'battler', 'battlers', 'anim', 'animated', 'normal', 'default', 'male', 'm', 'pokemon', 'pkmn', 'img', 'static', 'regular', 'idle', 'n', 'base'])

// Every spelling a file may use for a Pokemon.
function names(list) {
  const known = new Map(), nums = new Map()
  for (const s of list) for (const k of [s.key, s.internal, s.name]) { const b = bare(k); if (b && !/^\d+$/.test(b) && !known.has(b)) known.set(b, s.key) }
  for (const s of list) if (!nums.has(s.num)) nums.set(s.num, s.key)
  return { known, nums }
}
const words = s => s.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}♀♂']+/u).filter(Boolean)

function look(rel, N) { // what a file is a picture of, as far as its name and folders say
  const at = rel.lastIndexOf('/'), dir = rel.slice(0, at), base = rel.slice(at + 1).replace(/\.\w+$/, '')
  if (NOT.test(dir)) return null
  let kind = '', more = new Set()
  const mark = w => { const l = w.toLowerCase(); if (KIND[l]) { kind = KIND[l]; return true } if (MORE[l]) { more.add(MORE[l]); return true } return NOISE.has(l) }
  for (const part of dir.split('/')) for (const w of words(part)) { const l = w.toLowerCase(); if (l.length > 1) mark(w); if (/^(front|back)shiny$/.test(l)) kind = l[0] === 'f' ? 'Front' : 'Back' }
  const likely = LIKELY.test(dir), done = (key, rest) => {
    const extra = []
    for (const w of rest) if (!mark(w)) extra.push(/^\d+$/.test(w) ? `form ${w}` : w.toLowerCase())
    return { key, kind, extra: [...more, ...extra] }
  }
  const whole = N.known.get(bare(base))
  if (whole) return done(whole, [])
  const w = words(base.replace(/^icon(?=[A-Z0-9])/i, m => { kind = 'Icon'; return m && '' }))
  for (let a = 0; a < Math.min(3, w.length); a++) { // the longest run of words that names a Pokemon wins
    for (let b = w.length; b > a; b--) { const k = N.known.get(bare(w.slice(a, b).join(''))); if (k && w.slice(0, a).every(x => /^\d+$/.test(x) || mark(x))) return done(k, w.slice(b)) }
    if (likely && /^\d{1,4}$/.test(w[a]) && w.slice(0, a).every(mark)) { const k = N.nums.get(Number(w[a])); if (k && w.slice(a + 1).every(x => /^\d{1,2}$/.test(x) || mark(x) || /^(mega|alola\w*|galar\w*|hisui\w*|paldea\w*|gmax|form)$/i.test(x))) return done(k, w.slice(a + 1)) }
  }
  const m = likely && base.match(/^(\d{3,4})(f?)(s?)(b?)$/) // the oldest way: 001, 001s, 001b, 001sb
  const key = m && N.nums.get(Number(m[1]))
  if (!key) return null
  if (m[2]) more.add('female'); if (m[3]) more.add('shiny'); if (m[4]) kind = 'Back'
  return { key, kind, extra: [...more] }
}

async function sizeOf(p) {
  let f
  try {
    f = await fs.open(p.path); const b = Buffer.alloc(26); await f.read(b, 0, 26, 0); const t = imageExt(b)
    return t === '.png' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : t === '.gif' ? [b.readUInt16LE(6), b.readUInt16LE(8)] : null
  } catch { return null } finally { await f?.close() }
}
const small = s => !!s && s[1] <= 64 && s[0] <= 128 // the size of a menu icon, one frame or two

// files: { rel, path?, packed? } below Graphics. Returns the ones that belong to a Pokemon.
async function find(files, list) {
  const N = names(list), dirs = new Map(), out = []
  for (const f of files) { const d = f.rel.slice(0, Math.max(0, f.rel.lastIndexOf('/'))); if (!dirs.has(d)) dirs.set(d, []); dirs.get(d).push(f) }
  for (const [dir, all] of dirs) {
    if (!dir || NOT.test(dir)) continue
    const hits = all.map(f => [f, look(f.rel, N)]).filter(h => h[1]), likely = LIKELY.test(dir)
    if (hits.length < (likely ? 1 : 5) || hits.length < all.length * (likely ? 0.2 : 0.5)) continue
    const loose = hits.filter(h => !h[1].kind && h[0].path)
    let guess = 'Front'
    if (loose.length) { const s = await Promise.all(loose.slice(0, 5).map(h => sizeOf(h[0]))); if (s.filter(small).length > s.length / 2) guess = 'Icon' }
    const where = dir.split('/').at(-1)
    for (const [f, h] of hits) { const kind = h.kind || guess; out.push({ ...f, hit: { key: h.key, kind, label: [kind, ...h.extra].join(', '), where } }) }
  }
  return out
}
module.exports = { find, look, names, bare }
