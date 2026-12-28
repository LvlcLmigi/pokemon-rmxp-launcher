'use strict'
// Cartridge and disc games: what kind of file it is, what it is called, and
// what plays it. Saves are kept next to the library, one folder for each game.
const fs = require('fs/promises')
const fss = require('fs')
const path = require('path')

// core: played in the launcher. app: needs a separate emulator the person installs.
const SYSTEMS = {
  gb: { name: 'Game Boy', reads: true, short: 'GAME BOY', core: 'gambatte', cart: 'tall', shape: 'brick', ext: ['gb'] },
  gbc: { name: 'Game Boy Color', reads: true, short: 'GAME BOY COLOR', core: 'gambatte', cart: 'tall', shape: 'brick', ext: ['gbc', 'cgb'] },
  gba: { name: 'Game Boy Advance', reads: true, short: 'GAME BOY ADVANCE', core: 'mgba', cart: 'wide', shape: 'advance', ext: ['gba', 'agb'] },
  nds: { name: 'Nintendo DS', reads: true, short: 'NINTENDO DS', core: 'melonds', cart: 'card', shape: 'dual', ext: ['nds', 'srl'] },
  n64: { name: 'Nintendo 64', short: 'NINTENDO 64', core: 'mupen64plus_next', cores: ['mupen64plus_next', 'parallel_n64'], cart: 'round', shape: 'slab', ext: ['n64', 'z64', 'v64'] },
  '3ds': { name: 'Nintendo 3DS', reads: true, short: 'NINTENDO 3DS', app: 'azahar', cart: 'card', shape: 'dual', ext: ['3ds', 'cci', 'cxi', '3dsx'] },
  gc: { name: 'GameCube', short: 'GAMECUBE', app: 'dolphin', cart: 'disc', shape: 'slab', ext: ['gcm', 'gcz', 'ciso', 'rvz', 'iso'] },
  wii: { name: 'Wii', short: 'WII', app: 'dolphin', cart: 'disc', shape: 'slab', ext: ['wbfs'] }
}
const APPS = {
  azahar: { name: 'Azahar', site: 'https://azahar-emu.org/', args: f => [f] },
  dolphin: { name: 'Dolphin', site: 'https://dolphin-emu.org/download/', args: f => ['-b', '-e', f] }
}
const ALL = new Set(Object.values(SYSTEMS).flatMap(s => s.ext))
const extOf = f => path.extname(f).slice(1).toLowerCase()
const isRom = f => ALL.has(extOf(f))

async function head(file, n = 0x220) {
  const h = await fs.open(file)
  try { const b = Buffer.alloc(n), r = await h.read(b, 0, n, 0); return { b: b.subarray(0, r.bytesRead), size: (await h.stat()).size } } finally { await h.close() }
}
const words = b => { const s = b.toString('latin1').replace(/\0[\s\S]*$/, '').trim(); return /^[\x20-\x7e]*$/.test(s) ? s : '' }

// "Pokemon - Emerald Version (USA, Europe) [!].gba" becomes "Pokemon Emerald Version"
function cleanTitle(file) {
  const t = path.basename(file, path.extname(file)).replace(/_/g, ' ').replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/^\d{3,4}\s*-\s*/, '').replace(/^(pok[eé]mon)\s*-\s*/i, '$1 ').replace(/,\s*the\b/i, '').replace(/\s+/g, ' ').trim()
  return t || path.basename(file, path.extname(file))
}

async function inspect(file) {
  if (!isRom(file)) return null
  const ext = extOf(file), { b, size } = await head(file)
  let system = Object.keys(SYSTEMS).find(k => SYSTEMS[k].ext.includes(ext)), inner = '', code = ''
  if (size < 512) return null
  if (system === 'gb' || system === 'gbc') { if (size < 0x4000) return null; system = b[0x143] & 0x80 ? 'gbc' : 'gb'; inner = words(b.subarray(0x134, 0x143)) }
  if (system === 'gba') { if (b[0xb2] !== 0x96) return null; inner = words(b.subarray(0xa0, 0xac)); code = words(b.subarray(0xac, 0xb0)) }
  if (system === 'nds') { if (b.readUInt32LE(0x84) > size) return null; inner = words(b.subarray(0, 12)); code = words(b.subarray(12, 16)) }
  if (system === 'n64') {
    const m = b.readUInt32BE(0)
    if (![0x80371240, 0x37804012, 0x40123780].includes(m)) return null
    const t = Buffer.from(b.subarray(0x20, 0x40)); if (m === 0x37804012) t.swap16(); if (m === 0x40123780) t.swap32()
    inner = words(t.subarray(0, 20)); code = words(t.subarray(0x1b, 0x1f))
  }
  if (system === '3ds' && ext !== '3dsx') { const g = words(b.subarray(0x100, 0x104)); if (g !== 'NCSD' && g !== 'NCCH') return null }
  if (system === 'gc') {
    const magic = b.toString('latin1', 0, 4), rvz = /^(RVZ|WIA)\x01$/.test(magic)
    const disc = rvz ? b.subarray(0x58) : magic === 'WBFS' ? b.subarray(0x200) : b
    if (disc.length >= 32 && disc.readUInt32BE(0x18) === 0x5d1c9ea3) system = 'wii'
    else if (!(disc.length >= 32 && disc.readUInt32BE(0x1c) === 0xc2339f3d) && !['gcz', 'ciso'].includes(ext)) return null // some other disc image
    code = words(disc.subarray(0, 6))
  }
  return { system, dir: path.dirname(file), exe: file, title: cleanTitle(file), romTitle: inner, romCode: code, packed: false, essentials: true }
}

async function scan(root, depth = 4) {
  const st = await fs.stat(root).catch(() => null)
  if (!st) return []
  if (st.isFile()) return [await inspect(root).catch(() => null)].filter(Boolean)
  const out = []
  for (const e of await fs.readdir(root, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(root, e.name)
    if (e.isDirectory()) { if (depth && !/^(node_modules|\$recycle\.bin|system volume information|windows|\..*)$/i.test(e.name)) out.push(...await scan(p, depth - 1)) } else if (isRom(e.name)) out.push(...await scan(p))
  }
  return out
}

// Saves: "main" is the cartridge's own memory. Others (a clock, a memory card) keep their ending.
const EXT = /^[a-z0-9]{1,8}$/
const kept = ext => (ext === 'main' ? 'game.sav' : `game.${ext}`)
async function readSaves(dir) {
  const out = []
  for (const f of await fs.readdir(dir).catch(() => [])) { const m = f.match(/^game\.([a-z0-9]{1,8})$/); if (m && m[1] !== 'state') out.push({ ext: m[1] === 'sav' ? 'main' : m[1], data: await fs.readFile(path.join(dir, f)) }) }
  return out
}
async function writeSaves(dir, files) {
  await fs.mkdir(dir, { recursive: true })
  for (const f of files) {
    const b = Buffer.from(f.data)
    if (!EXT.test(f.ext) || !b.length || b.length > 8e6) throw new Error('That save could not be stored')
    const p = path.join(dir, kept(f.ext)); await fs.writeFile(p + '.tmp', b); await fs.rename(p + '.tmp', p)
  }
}

// A save brought from another emulator, in the form this one keeps it.
function foreign(system, ext, data) {
  if (ext === 'dsv') { const at = data.lastIndexOf('|<--Snip above here'); if (at > 0) data = data.subarray(0, at) } // DeSmuME adds a note of its own at the end
  if (!data.length || data.length > 8e6) throw new Error('That does not look like a save file')
  if (system !== 'n64' || data.length === 0x48800) return data
  // Nintendo 64 saves are one of several chips, and here all of them share one file.
  const at = { eep: 0, sra: 0x20800, fla: 0x28800 }[ext], most = { eep: 0x800, sra: 0x8000, fla: 0x20000 }[ext]
  if (at == null || data.length > most) throw new Error('That Nintendo 64 save is of a kind that can\'t be used here. Try its .eep, .sra or .fla file')
  const all = Buffer.alloc(0x48800); data.copy(all, at); return all
}

// Only the official games are laid out the way the save reader expects. ROM hacks
// keep the look of a normal save while meaning something else, so they stay untouched.
const GB = /^(POKEMON (RED|BLUE|YELLOW|GREEN)|POKEMON[_ ]?GLD|POKEMON[_ ]?SLV|PM_CRYSTAL)/
const CODES = { gba: /^(AXV|AXP|BPE|BPR|BPG)/, nds: /^(ADA|APA|CPU|IPK|IPG|IRB|IRA|IRE|IRD)/ }
const GAMES = { AXV: 'RS', AXP: 'RS', BPE: 'E', BPR: 'FRLG', BPG: 'FRLG', ADA: 'DP', APA: 'DP', CPU: 'Pt', IPK: 'HGSS', IPG: 'HGSS', IRB: 'BW', IRA: 'BW', IRE: 'B2W2', IRD: 'B2W2' }
function official(g) {
  const say = why => { throw new Error(why) }, what = 'Only the official Pokémon games can be read. This ROM looks like a changed one'
  if (!SYSTEMS[g.system]?.reads) say(`Pokémon in ${SYSTEMS[g.system]?.name || 'these'} games can't be read`)
  if (g.system === 'gb' || g.system === 'gbc') { if (!GB.test(g.romTitle || '')) say(what) }
  if (CODES[g.system] && !CODES[g.system].test(g.romCode || '')) say(what)
  if (g.system === 'gba' && fss.existsSync(g.exe) && fss.statSync(g.exe).size > 0x1000000) say(what) // expanded cartridges are always changed ones
  return GAMES[(g.romCode || '').slice(0, 3)] || null
}

// ---- the emulator's own files -------------------------------------------------------

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', data: 'application/octet-stream' }
const places = () => {
  const packed = path.join(process.resourcesPath || '', 'emulator')
  return fss.existsSync(packed) ? { data: path.join(packed, 'data'), core: n => path.join(packed, 'cores', n) }
    : { data: path.join(__dirname, '../../node_modules/@emulatorjs/emulatorjs/data'), core: n => { const c = n.replace(/-(thread-)?(legacy-)?wasm\.data$|\.json$/, ''); return path.join(__dirname, '../../node_modules/@emulatorjs', `core-${c}`, n.endsWith('.json') ? 'reports' : '', n) } }
}
// Which file an emu://play/ address stands for. `rom` finds a shelved game's file.
function serve(pathname, rom) {
  const p = decodeURIComponent(pathname).slice(1)
  if (p === 'index.html' || p === 'player.js') return path.join(__dirname, '../play', p)
  let m = p.match(/^rom\/([\w-]+)\/[^/\\]+$/)
  if (m) return rom(m[1])
  m = p.match(/^data\/cores\/(?:reports\/)?([a-z0-9_]+(?:-[a-z-]+)?\.(?:data|json))$/)
  if (m) return places().core(m[1])
  m = p.match(/^data\/((?:src|compression|localization)\/[\w.-]+|emulator\.css)$/)
  return m && !m[1].includes('..') ? path.join(places().data, m[1]) : null
}
const typeOf = f => TYPES[extOf(f)] || 'application/octet-stream'

module.exports = { SYSTEMS, APPS, isRom, inspect, scan, cleanTitle, readSaves, writeSaves, foreign, official, serve, typeOf }
